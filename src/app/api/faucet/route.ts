import { NextResponse } from "next/server";
import { canDrip, fundWallet, parsePubkey } from "@/lib/server";

export const runtime = "nodejs";

/** Free devnet test funds: pm-AMM faucet first, app treasury as fallback. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { wallet?: string };
  const wallet = parsePubkey(body.wallet);
  if (!wallet) return NextResponse.json({ ok: false, reason: "invalid wallet" }, { status: 400 });
  if (!canDrip(wallet)) {
    return NextResponse.json(
      { ok: false, reason: "One top-up per wallet every 10 minutes." },
      { status: 429 },
    );
  }
  const result = await fundWallet(wallet);
  return NextResponse.json(result, { status: result.ok ? 200 : 503 });
}
