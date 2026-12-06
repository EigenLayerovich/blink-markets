import { NextResponse } from "next/server";
import { getAppMarkets, getTrendingMarkets } from "@/lib/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const scope = new URL(req.url).searchParams.get("scope");
  try {
    const markets = scope === "trending" ? await getTrendingMarkets() : await getAppMarkets();
    return NextResponse.json(
      { markets },
      { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } },
    );
  } catch (e) {
    return NextResponse.json({ markets: [], error: String(e) }, { status: 502 });
  }
}
