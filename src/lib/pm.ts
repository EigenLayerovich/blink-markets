/**
 * Shared pm-AMM logic (server + browser): read-only client, market view model,
 * and transaction builders for create / buy / sell / claim / resolve.
 *
 * Every builder returns plain instructions so the same code serves the
 * Solana Action endpoints (server builds, user's wallet signs) and the web UI.
 */
import {
  ComputeBudgetProgram,
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { AnchorProvider } from "@anchor-lang/core";
import {
  PmAmmClient,
  PROTOCOL_DAO,
  decodeName,
  randomU48,
  type MarketAccount,
  type SwapDirection,
} from "@pm-amm/sdk";
import { poolValue } from "@pm-amm/sdk/math";
import { PROGRAM_ID, TRACKER, USDC_DECIMALS, USDC_MINT } from "./config";
import { marketState, minOutput, quoteSwap, type SwapQuote } from "./pmHelpers";

export type Side = "yes" | "no";
export type TradeAction = "buy" | "sell";
export type Source = "blink" | "web";

const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const CU_HEAVY = 1_400_000;
const CU_DEFAULT = 400_000;

export const toRaw = (human: number) => Math.floor(human * 10 ** USDC_DECIMALS);
export const fromRaw = (raw: number) => raw / 10 ** USDC_DECIMALS;

export function readClient(connection: Connection): PmAmmClient {
  return PmAmmClient.readOnly(connection, PROGRAM_ID, USDC_MINT);
}

/** A signing client from any wallet exposing publicKey + signTransaction. */
export function signingClient(
  connection: Connection,
  wallet: ConstructorParameters<typeof AnchorProvider>[1],
): PmAmmClient {
  const provider = new AnchorProvider(connection, wallet, { commitment: "confirmed" });
  return PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT);
}

// ---------------------------------------------------------------------------
// View model (JSON-serializable, safe to pass from server to client)
// ---------------------------------------------------------------------------

export interface MarketView {
  pda: string;
  marketId: string;
  name: string;
  authority: string;
  collateralMint: string;
  startTs: number;
  endTs: number;
  resolved: boolean;
  winner: Side | null;
  /** YES probability in [0, 1]. */
  yesPrice: number;
  secondsLeft: number;
  expired: boolean;
  /** Pool value in mUSDC (human units). */
  liquidity: number;
  status: "live" | "awaiting" | "resolved";
}

export function toView(pda: PublicKey | string, m: MarketAccount): MarketView {
  const s = marketState(m);
  const status = s.resolved ? "resolved" : s.expired ? "awaiting" : "live";
  let liquidity = 0;
  if (!s.resolved && !s.expired && s.lEff > 0) {
    const p = Math.min(Math.max(s.price, 0.0001), 0.9999);
    liquidity = fromRaw(poolValue(p, s.lEff));
  }
  return {
    pda: typeof pda === "string" ? pda : pda.toBase58(),
    marketId: m.marketId.toString(),
    name: decodeName(m.name),
    authority: (m.authority as PublicKey).toBase58(),
    collateralMint: (m.collateralMint as PublicKey).toBase58(),
    startTs: m.startTs.toNumber(),
    endTs: m.endTs.toNumber(),
    resolved: s.resolved,
    winner: s.winner,
    yesPrice: s.price,
    secondsLeft: s.secondsLeft,
    expired: s.expired,
    liquidity,
    status,
  };
}

// ---------------------------------------------------------------------------
// Instruction helpers
// ---------------------------------------------------------------------------

function cu(units: number) {
  return ComputeBudgetProgram.setComputeUnitLimit({ units });
}

/**
 * Memo + 0-lamport ping to TRACKER: lets the stats page index app activity.
 * Memo: blinkmarkets|<kind>|<side>|<amount>|<source>|<market>|<wallet>
 */
function attributionIxs(payer: PublicKey, memo: string): TransactionInstruction[] {
  return [
    new TransactionInstruction({
      programId: MEMO_PROGRAM_ID,
      keys: [],
      data: Buffer.from(`${memo}|${payer.toBase58()}`, "utf8"),
    }),
    SystemProgram.transfer({ fromPubkey: payer, toPubkey: TRACKER, lamports: 0 }),
  ];
}

function ataIx(payer: PublicKey, owner: PublicKey, mint: PublicKey, offCurve = false) {
  const ata = getAssociatedTokenAddressSync(mint, owner, offCurve);
  return createAssociatedTokenAccountIdempotentInstruction(payer, ata, owner, mint);
}

export function directionFor(action: TradeAction, side: Side): SwapDirection {
  if (action === "buy") return side === "yes" ? "usdcToYes" : "usdcToNo";
  return side === "yes" ? "yesToUsdc" : "noToUsdc";
}

export function quote(
  m: MarketAccount,
  action: TradeAction,
  side: Side,
  amountRaw: number,
): SwapQuote {
  return quoteSwap(m, directionFor(action, side), amountRaw);
}

export interface TradeParams {
  signer: PublicKey;
  market: PublicKey;
  account: MarketAccount;
  action: TradeAction;
  side: Side;
  /** Raw 6-dp units: mUSDC when buying, outcome tokens when selling. */
  amountRaw: number;
  slippageBps?: number;
  source: Source;
}

export async function buildTradeIxs(client: PmAmmClient, p: TradeParams) {
  const q = quote(p.account, p.action, p.side, p.amountRaw);
  if (q.out <= 0) throw new Error("Amount too small for this market");
  const minOut = minOutput(q, p.slippageBps ?? 100);
  const authority = p.account.authority as PublicKey;
  const collateralMint = p.account.collateralMint as PublicKey;
  const yesMint = client.yesMint(p.market);
  const noMint = client.noMint(p.market);

  const ixs: TransactionInstruction[] = [
    cu(CU_HEAVY),
    ataIx(p.signer, p.signer, collateralMint),
    ataIx(p.signer, p.signer, yesMint),
    ataIx(p.signer, p.signer, noMint),
    ataIx(p.signer, PROTOCOL_DAO, collateralMint, true),
  ];
  if (!authority.equals(p.signer)) ixs.push(ataIx(p.signer, authority, collateralMint, true));
  ixs.push(
    await client.ix.swap({
      signer: p.signer,
      market: p.market,
      direction: directionFor(p.action, p.side),
      amountIn: p.amountRaw,
      minOutput: minOut,
      creatorAuthority: authority,
      collateralMint,
    }),
  );
  const amountHuman = fromRaw(p.amountRaw);
  ixs.push(
    ...attributionIxs(
      p.signer,
      `blinkmarkets|${p.action}|${p.side}|${amountHuman}|${p.source}|${p.market.toBase58()}`,
    ),
  );
  return { ixs, quote: q, minOut };
}

export async function buildClaimIxs(
  client: PmAmmClient,
  p: { signer: PublicKey; market: PublicKey; account: MarketAccount; source: Source },
) {
  const collateralMint = p.account.collateralMint as PublicKey;
  return [
    cu(CU_HEAVY),
    ataIx(p.signer, p.signer, collateralMint),
    ataIx(p.signer, p.signer, client.yesMint(p.market)),
    ataIx(p.signer, p.signer, client.noMint(p.market)),
    await client.ix.claimWinnings({ signer: p.signer, market: p.market, collateralMint }),
    ...attributionIxs(p.signer, `blinkmarkets|claim|-|0|${p.source}|${p.market.toBase58()}`),
  ];
}

export async function buildCreateIxs(
  client: PmAmmClient,
  p: {
    authority: PublicKey;
    name: string;
    endTs: number;
    initialPriceBps: number;
    liquidityUsdc: number;
  },
) {
  const marketId = randomU48();
  const market = client.marketPda(marketId);
  const ixs: TransactionInstruction[] = [
    cu(CU_HEAVY),
    await client.ix.initializeMarket({
      authority: p.authority,
      marketId,
      endTs: p.endTs,
      name: p.name,
      initialPriceBps: p.initialPriceBps,
      collateralMint: USDC_MINT,
    }),
    ataIx(p.authority, p.authority, USDC_MINT),
    await client.ix.depositLiquidity({
      signer: p.authority,
      market,
      amount: toRaw(p.liquidityUsdc),
      collateralMint: USDC_MINT,
    }),
    ...attributionIxs(
      p.authority,
      `blinkmarkets|create|-|${p.liquidityUsdc}|web|${market.toBase58()}`,
    ),
  ];
  return { ixs, marketId, market };
}

export async function buildResolveIxs(
  client: PmAmmClient,
  p: { signer: PublicKey; market: PublicKey; side: Side },
) {
  return [
    cu(CU_DEFAULT),
    await client.ix.resolveMarket({ signer: p.signer, market: p.market, side: p.side }),
    ...attributionIxs(p.signer, `blinkmarkets|resolve|${p.side}|0|web|${p.market.toBase58()}`),
  ];
}

export async function toTransaction(
  connection: Connection,
  payer: PublicKey,
  ixs: TransactionInstruction[],
) {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: payer, blockhash, lastValidBlockHeight });
  tx.add(...ixs);
  return tx;
}

/** Wallet balances relevant to one market (human units). */
export async function positionOf(
  connection: Connection,
  client: PmAmmClient,
  owner: PublicKey,
  market: PublicKey,
) {
  const atas = [
    getAssociatedTokenAddressSync(USDC_MINT, owner),
    getAssociatedTokenAddressSync(client.yesMint(market), owner),
    getAssociatedTokenAddressSync(client.noMint(market), owner),
  ];
  const [infos, lamports] = await Promise.all([
    connection.getMultipleParsedAccounts(atas),
    connection.getBalance(owner),
  ]);
  const amt = (i: number) => {
    const d = infos.value[i]?.data;
    if (d && "parsed" in d) return Number(d.parsed.info.tokenAmount.uiAmount ?? 0);
    return 0;
  };
  return { usdc: amt(0), yes: amt(1), no: amt(2), sol: lamports / 1e9 };
}
