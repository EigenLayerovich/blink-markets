/**
 * Solana Action for one pm-AMM market: GET renders the Blink (price, buttons),
 * POST returns an unsigned transaction for the visitor's wallet to sign.
 *
 * First-time traders on devnet usually hold no mUSDC: POST tops them up from
 * the faucet (or the app treasury) before building the trade, so a single
 * click in an X post is enough.
 */
import { PublicKey } from "@solana/web3.js";
import { actionError, actionJson, originOf, pct, preflight, timeLeft } from "@/lib/actions";
import { USDC_MINT } from "@/lib/config";
import {
  buildClaimIxs,
  buildTradeIxs,
  fromRaw,
  positionOf,
  toRaw,
  toTransaction,
  type Side,
} from "@/lib/pm";
import {
  canDrip,
  client,
  connection,
  fundWallet,
  getMarketAccount,
  getMarketView,
  invalidate,
  parsePubkey,
} from "@/lib/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ pda: string }> };

const MAX_TRADE = 500;

export const OPTIONS = preflight;

export async function GET(req: Request, { params }: Ctx) {
  const { pda } = await params;
  const market = parsePubkey(pda);
  if (!market) return actionError("Invalid market address", 404);
  const v = await getMarketView(market).catch(() => null);
  if (!v) return actionError("Market not found", 404);

  const origin = originOf(req);
  const base = `${origin}/api/actions/m/${v.pda}`;
  const icon = `${origin}/api/og/${v.pda}?v=${Math.round(v.yesPrice * 100)}`;
  const wrongMint = v.collateralMint !== USDC_MINT.toBase58();

  if (wrongMint) {
    return actionJson(
      {
        type: "action",
        icon,
        title: v.name,
        description: "This market is not denominated in devnet mUSDC.",
        label: "Unsupported",
        disabled: true,
      },
      200,
      10,
    );
  }

  if (v.status === "resolved") {
    return actionJson(
      {
        type: "action",
        icon,
        title: v.name,
        description: `Resolved ${v.winner === "yes" ? "YES" : "NO"}. Holders of ${
          v.winner === "yes" ? "YES" : "NO"
        } tokens can claim 1 mUSDC each.`,
        label: "Claim winnings",
        links: {
          actions: [{ type: "transaction", label: "Claim winnings", href: `${base}?op=claim` }],
        },
      },
      200,
      10,
    );
  }

  if (v.status === "awaiting") {
    return actionJson(
      {
        type: "action",
        icon,
        title: v.name,
        description: `Trading closed. Final odds: YES ${pct(v.yesPrice)}. Waiting for the creator to resolve.`,
        label: "Awaiting resolution",
        disabled: true,
      },
      200,
      10,
    );
  }

  return actionJson(
    {
      type: "action",
      icon,
      title: v.name,
      description: `YES ${pct(v.yesPrice)} · NO ${pct(1 - v.yesPrice)} · ${timeLeft(
        v.secondsLeft,
      )} · $${Math.round(v.liquidity)} liquidity. Prediction market on the pm-AMM (Solana devnet, test mUSDC — new wallets get free test funds).`,
      label: "Trade",
      links: {
        actions: [
          {
            type: "transaction",
            label: `YES ${pct(v.yesPrice)} · $10`,
            href: `${base}?side=yes&amount=10`,
          },
          {
            type: "transaction",
            label: `NO ${pct(1 - v.yesPrice)} · $10`,
            href: `${base}?side=no&amount=10`,
          },
          {
            type: "transaction",
            label: "Buy",
            href: `${base}?side={side}&amount={amount}`,
            parameters: [
              {
                type: "radio",
                name: "side",
                label: "Outcome",
                required: true,
                options: [
                  { label: `YES (${pct(v.yesPrice)})`, value: "yes", selected: true },
                  { label: `NO (${pct(1 - v.yesPrice)})`, value: "no" },
                ],
              },
              {
                type: "number",
                name: "amount",
                label: "Amount in mUSDC",
                required: true,
                min: 1,
                max: MAX_TRADE,
              },
            ],
          },
        ],
      },
    },
    200,
    10,
  );
}

export async function POST(req: Request, { params }: Ctx) {
  const { pda } = await params;
  const market = parsePubkey(pda);
  if (!market) return actionError("Invalid market address", 404);

  const body = (await req.json().catch(() => ({}))) as { account?: string };
  const account = parsePubkey(body.account);
  if (!account) return actionError("Invalid account");

  const url = new URL(req.url);
  const op = url.searchParams.get("op") ?? "buy";
  const origin = originOf(req);

  const m = await getMarketAccount(market).catch(() => null);
  if (!m) return actionError("Market not found", 404);
  if ((m.collateralMint as PublicKey).toBase58() !== USDC_MINT.toBase58()) {
    return actionError("Unsupported collateral");
  }

  try {
    if (op === "claim") {
      if (!m.resolved) return actionError("Market is not resolved yet");
      const ixs = await buildClaimIxs(client, {
        signer: account,
        market,
        account: m,
        source: "blink",
      });
      const tx = await toTransaction(connection, account, ixs);
      return actionJson({
        type: "transaction",
        transaction: tx
          .serialize({ requireAllSignatures: false, verifySignatures: false })
          .toString("base64"),
        message: "Winnings claimed to your wallet.",
      });
    }

    const side = url.searchParams.get("side") as Side | null;
    const amount = Number(url.searchParams.get("amount"));
    if (side !== "yes" && side !== "no") return actionError("Pick YES or NO");
    if (!Number.isFinite(amount) || amount < 1 || amount > MAX_TRADE) {
      return actionError(`Amount must be between 1 and ${MAX_TRADE} mUSDC`);
    }
    if (m.resolved || m.endTs.toNumber() <= Date.now() / 1000) {
      return actionError("Trading has closed on this market");
    }

    // Top up first-time devnet wallets so one click is enough.
    let funded = false;
    const pos = await positionOf(connection, client, account, market);
    if (pos.usdc < amount || pos.sol < 0.008) {
      if (!canDrip(account)) {
        return actionError(
          `You need ${amount} test mUSDC and a little devnet SOL. Free top-ups are limited to one per wallet every 10 minutes — try a smaller amount or come back shortly.`,
        );
      }
      const f = await fundWallet(account, { minUsdc: amount, minSol: 0.012 });
      if (!f.ok) return actionError(`Couldn't send you free test funds: ${f.reason}`);
      funded = true;
      const after = await positionOf(connection, client, account, market);
      if (after.usdc < amount) {
        return actionError(`You have ${after.usdc.toFixed(2)} mUSDC. Try a smaller amount.`);
      }
    }

    invalidate(`acct:${market.toBase58()}`);
    const fresh = (await getMarketAccount(market)) ?? m;
    const { ixs, quote } = await buildTradeIxs(client, {
      signer: account,
      market,
      account: fresh,
      action: "buy",
      side,
      amountRaw: toRaw(amount),
      slippageBps: 200,
      source: "blink",
    });
    const tx = await toTransaction(connection, account, ixs);
    const shares = fromRaw(quote.out);
    const label = side.toUpperCase();
    return actionJson({
      type: "transaction",
      transaction: tx
        .serialize({ requireAllSignatures: false, verifySignatures: false })
        .toString("base64"),
      message: `${funded ? "Sent you free test mUSDC. " : ""}Buying ~${shares.toFixed(2)} ${label} for ${amount} mUSDC. Each ${label} pays 1 mUSDC if ${label} wins.`,
      links: {
        next: {
          type: "inline",
          action: {
            type: "completed",
            icon: `${origin}/api/og/${market.toBase58()}?t=${Date.now()}`,
            title: `You hold ${label} on: ${(await getMarketView(market))?.name ?? "this market"}`,
            description: `~${shares.toFixed(2)} ${label} shares, max payout ${shares.toFixed(2)} mUSDC. Track or sell it at ${origin}/m/${market.toBase58()}`,
            label: "Done",
          },
        },
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return actionError(`Could not build the transaction: ${msg}`, 500);
  }
}
