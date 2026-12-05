import { NextResponse } from "next/server";
import { canDrip, fundWallet, parsePubkey } from "@/lib/server";

export const runtime = "nodejs";

/** Free devnet test funds: pm-AMM faucet first, app treasury as fallback. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { wallet?: string; usdc?: number; sol?: number };
  const wallet = parsePubkey(body.wallet);
  if (!wallet) return NextResponse.json({ ok: false, reason: "invalid wallet" }, { status: 400 });
  if (!canDrip(wallet)) {
    return NextResponse.json(
      { ok: false, reason: "One top-up per wallet every 10 minutes." },
      { status: 429 },
    );
  }
  // Creating a market needs ~0.03 SOL of rent; a trade ~0.01.
  const minUsdc = Math.min(Math.max(Number(body.usdc) || 10, 1), 250);
  const minSol = Math.min(Math.max(Number(body.sol) || 0.012, 0.005), 0.05);
  const result = await fundWallet(wallet, { minUsdc, minSol });
  return NextResponse.json(result, { status: result.ok ? 200 : 503 });
}
