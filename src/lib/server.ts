import "server-only";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import bs58 from "bs58";
import type { MarketAccount } from "@pm-amm/sdk";
import { FAUCET_URL, MARKET_ACCOUNT_SIZE, RPC_URL, TRACKER, USDC_MINT } from "./config";
import { readClient, toRaw, toView, type MarketView } from "./pm";

const SERVER_RPC = process.env.RPC_URL || RPC_URL;
export const connection = new Connection(SERVER_RPC, "confirmed");
export const client = readClient(connection);

// ---------------------------------------------------------------------------
// Tiny in-memory TTL cache (per server instance) — the public devnet RPC
// rate-limits hard, and Blink unfurls can hit the same market many times.
// ---------------------------------------------------------------------------
// Concurrent callers share one in-flight request; on an RPC error the last
// good value is served (stale beats a broken Blink).
const cache = new Map<string, { at: number; value: unknown }>();
const inflight = new Map<string, Promise<unknown>>();
async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;
  const p = fn()
    .then((value) => {
      cache.set(key, { at: Date.now(), value });
      return value;
    })
    .catch((e) => {
      if (hit) return hit.value as T;
      throw e;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}
/** Force the next read to refetch (the stale value stays as an error fallback). */
export function invalidate(prefix: string) {
  for (const [k, v] of cache) if (k.startsWith(prefix)) cache.set(k, { ...v, at: 0 });
}

export function parsePubkey(s: string | null | undefined): PublicKey | null {
  if (!s) return null;
  try {
    return new PublicKey(s);
  } catch {
    return null;
  }
}

/** Raw market account (fresh enough for quoting: 3 s). */
export async function getMarketAccount(pda: PublicKey): Promise<MarketAccount | null> {
  return cached(`acct:${pda.toBase58()}`, 3_000, () => client.fetchMarket(pda));
}

export async function getMarketView(pda: PublicKey): Promise<MarketView | null> {
  const m = await getMarketAccount(pda);
  return m ? toView(pda, m) : null;
}

// ---------------------------------------------------------------------------
// App activity, indexed from the TRACKER address (memo on every app tx).
// Memo format: blinkmarkets|<kind>|<side>|<amount>|<source>|<marketPda>|<wallet>
// ---------------------------------------------------------------------------
export interface Activity {
  signature: string;
  blockTime: number | null;
  kind: "buy" | "sell" | "claim" | "create" | "resolve";
  side: string;
  amount: number;
  source: "blink" | "web";
  market: string;
  wallet: string;
}

function parseMemo(memo: string | null): Omit<Activity, "signature" | "blockTime"> | null {
  if (!memo) return null;
  const i = memo.indexOf("blinkmarkets|");
  if (i < 0) return null;
  const [, kind, side, amount, source, market, wallet = ""] = memo.slice(i).split("|");
  if (!market) return null;
  return {
    kind: kind as Activity["kind"],
    side,
    amount: Number(amount) || 0,
    source: source === "blink" ? "blink" : "web",
    market: market.trim(),
    wallet: wallet.trim(),
  };
}

export async function getActivity(): Promise<Activity[]> {
  return cached("activity", 15_000, async () => {
    const out: Activity[] = [];
    let before: string | undefined;
    for (let page = 0; page < 5; page++) {
      const sigs = await connection.getSignaturesForAddress(TRACKER, { before, limit: 1000 });
      for (const s of sigs) {
        if (s.err) continue;
        const p = parseMemo(s.memo);
        if (p) out.push({ signature: s.signature, blockTime: s.blockTime ?? null, ...p });
      }
      if (sigs.length < 1000) break;
      before = sigs[sigs.length - 1].signature;
    }
    return out;
  });
}

/** Markets created through this app, newest first. */
export async function getAppMarkets(): Promise<MarketView[]> {
  return cached("appMarkets", 15_000, async () => {
    const activity = await getActivity();
    const pdas = [...new Set(activity.filter((a) => a.kind === "create").map((a) => a.market))]
      .map((s) => parsePubkey(s))
      .filter((p): p is PublicKey => !!p);
    if (!pdas.length) return [];
    const accounts = await fetchMarketsBatched(pdas);
    return accounts
      .map((m, i) => (m ? toView(pdas[i], m) : null))
      .filter((v): v is MarketView => !!v && v.collateralMint === USDC_MINT.toBase58());
  });
}

async function fetchMarketsBatched(pdas: PublicKey[]) {
  const ns = client.program.account as unknown as {
    market: { fetchMultiple(a: PublicKey[]): Promise<(MarketAccount | null)[]> };
  };
  const out: (MarketAccount | null)[] = [];
  for (let i = 0; i < pdas.length; i += 100) {
    out.push(...(await ns.market.fetchMultiple(pdas.slice(i, i + 100))));
  }
  return out;
}

/** The deepest live mUSDC markets on the whole pm-AMM (any app). Cached 5 min. */
export async function getTrendingMarkets(limit = 12): Promise<MarketView[]> {
  const all = await cached("trending", 300_000, async () => {
    // collateral_mint sits after discriminator(8) + authority(32) + market_id(8).
    const all = await client.program.account.market.all([
      { dataSize: MARKET_ACCOUNT_SIZE },
      { memcmp: { offset: 48, bytes: USDC_MINT.toBase58() } },
    ]);
    return all
      .map((a) => toView(a.publicKey, a.account as unknown as MarketAccount))
      .filter((v) => v.status === "live")
      .sort((a, b) => b.liquidity - a.liquidity)
      .slice(0, 24);
  });
  return all.slice(0, limit);
}

export async function getStats() {
  const activity = await getActivity();
  const trades = activity.filter((a) => a.kind === "buy" || a.kind === "sell");
  const traders = new Set(trades.map((a) => a.wallet).filter(Boolean));
  const volume = trades.reduce((s, a) => s + a.amount, 0);
  const blinkTrades = trades.filter((a) => a.source === "blink");
  return {
    trades: trades.length,
    blinkTrades: blinkTrades.length,
    volume,
    blinkVolume: blinkTrades.reduce((s, a) => s + a.amount, 0),
    /** Fees paid into the pm-AMM (2% of the USDC leg). */
    fees: volume * 0.02,
    marketsCreated: activity.filter((a) => a.kind === "create").length,
    claims: activity.filter((a) => a.kind === "claim").length,
    tradedMarkets: new Set(trades.map((a) => a.market)).size,
    traders: traders.size,
    recent: activity.slice(0, 25),
  };
}

// ---------------------------------------------------------------------------
// Funding: the pm-AMM faucet first, then this app's own treasury (optional,
// TREASURY_SECRET_KEY = base58 devnet key holding mUSDC + SOL).
// ---------------------------------------------------------------------------
export type FundOutcome =
  | { ok: true; via: "faucet" | "treasury"; signature: string }
  | { ok: false; reason: string };

function treasury(): Keypair | null {
  const k = process.env.TREASURY_SECRET_KEY;
  if (!k) return null;
  try {
    return Keypair.fromSecretKey(bs58.decode(k));
  } catch {
    return null;
  }
}

export async function fundWallet(wallet: PublicKey): Promise<FundOutcome> {
  let faucetReason = "faucet unavailable";
  try {
    const res = await fetch(FAUCET_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ wallet: wallet.toBase58(), role: "player" }),
    });
    const body = (await res.json().catch(() => ({}))) as { signature?: string; error?: string };
    if (res.ok && body.signature) {
      await connection.confirmTransaction(body.signature, "confirmed");
      return { ok: true, via: "faucet", signature: body.signature };
    }
    faucetReason = body.error ?? `faucet ${res.status}`;
  } catch (e) {
    faucetReason = e instanceof Error ? e.message : String(e);
  }

  const kp = treasury();
  if (!kp) return { ok: false, reason: faucetReason };
  try {
    const usdcAmount = toRaw(Number(process.env.TREASURY_DRIP_USDC || 100));
    const lamports = Math.floor(Number(process.env.TREASURY_DRIP_SOL || 0.05) * LAMPORTS_PER_SOL);
    const from = getAssociatedTokenAddressSync(USDC_MINT, kp.publicKey);
    const to = getAssociatedTokenAddressSync(USDC_MINT, wallet);
    const tx = new Transaction().add(
      createAssociatedTokenAccountIdempotentInstruction(kp.publicKey, to, wallet, USDC_MINT),
      createTransferInstruction(from, to, kp.publicKey, usdcAmount),
    );
    const sol = await connection.getBalance(wallet);
    if (sol < 0.03 * LAMPORTS_PER_SOL) {
      tx.add(SystemProgram.transfer({ fromPubkey: kp.publicKey, toPubkey: wallet, lamports }));
    }
    const signature = await sendAndConfirmTransaction(connection, tx, [kp], {
      commitment: "confirmed",
    });
    return { ok: true, via: "treasury", signature };
  } catch (e) {
    return {
      ok: false,
      reason: `${faucetReason}; treasury: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
}

/** Server-side rate limit for treasury drips: one per wallet per 10 min. */
const lastDrip = new Map<string, number>();
export function canDrip(wallet: PublicKey) {
  const t = lastDrip.get(wallet.toBase58()) ?? 0;
  if (Date.now() - t < 600_000) return false;
  lastDrip.set(wallet.toBase58(), Date.now());
  return true;
}
