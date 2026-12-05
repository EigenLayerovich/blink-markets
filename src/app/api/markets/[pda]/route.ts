import { NextResponse } from "next/server";
import { getMarketView, invalidate, parsePubkey } from "@/lib/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ pda: string }> }) {
  const { pda } = await params;
  const key = parsePubkey(pda);
  if (!key) return NextResponse.json({ error: "invalid market" }, { status: 400 });
  if (new URL(req.url).searchParams.has("fresh")) invalidate(`acct:${pda}`);
  const market = await getMarketView(key).catch(() => null);
  if (!market) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ market });
}
