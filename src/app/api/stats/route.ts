import { NextResponse } from "next/server";
import { getStats } from "@/lib/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await getStats(), {
    headers: { "Cache-Control": "public, s-maxage=20, stale-while-revalidate=120" },
  });
}
