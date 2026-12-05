/**
 * Live market card: the Blink icon (square) and the link-preview image
 * (?format=wide, 1200x630). Re-rendered with the current odds on every fetch.
 */
import { ImageResponse } from "next/og";
import { getMarketView, parsePubkey } from "@/lib/server";
import { timeLeft } from "@/lib/actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ pda: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const { pda } = await params;
  const wide = new URL(req.url).searchParams.get("format") === "wide";
  const key = parsePubkey(pda);
  const v = key ? await getMarketView(key).catch(() => null) : null;

  const width = wide ? 1200 : 1000;
  const height = wide ? 630 : 1000;
  const yes = v ? Math.round(v.yesPrice * 100) : 50;
  const name = v?.name ?? "Market not found";
  const status = !v
    ? ""
    : v.status === "resolved"
      ? `RESOLVED ${v.winner === "yes" ? "YES" : "NO"}`
      : v.status === "awaiting"
        ? "TRADING CLOSED"
        : timeLeft(v.secondsLeft).toUpperCase();
  const titleSize = name.length > 48 ? (wide ? 54 : 64) : wide ? 64 : 76;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: wide ? 56 : 72,
          background: "linear-gradient(145deg, #0b0b14 0%, #151530 55%, #1d0f2e 100%)",
          color: "white",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 30, fontWeight: 700 }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                background: "linear-gradient(135deg, #14f195, #9945ff)",
                display: "flex",
              }}
            />
            Blink Markets
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 24,
              padding: "8px 18px",
              borderRadius: 999,
              border: "2px solid rgba(255,255,255,0.25)",
              color: "rgba(255,255,255,0.85)",
            }}
          >
            {status}
          </div>
        </div>

        <div style={{ display: "flex", fontSize: titleSize, fontWeight: 800, lineHeight: 1.12 }}>
          {name}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: wide ? 52 : 64, fontWeight: 800 }}>
            <div style={{ display: "flex", color: "#14f195" }}>YES {yes}%</div>
            <div style={{ display: "flex", color: "#ff5c8a" }}>NO {100 - yes}%</div>
          </div>
          <div style={{ display: "flex", width: "100%", height: 28, borderRadius: 999, overflow: "hidden", background: "#ff5c8a" }}>
            <div style={{ display: "flex", width: `${yes}%`, height: "100%", background: "#14f195" }} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24, color: "rgba(255,255,255,0.6)" }}>
            <div style={{ display: "flex" }}>pm-AMM · Solana devnet</div>
            <div style={{ display: "flex" }}>{v ? `$${Math.round(v.liquidity)} liquidity` : ""}</div>
          </div>
        </div>
      </div>
    ),
    {
      width,
      height,
      headers: { "Cache-Control": "public, max-age=30, s-maxage=30" },
    },
  );
}
