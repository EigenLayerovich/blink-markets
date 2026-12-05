import type { Metadata } from "next";
import { Suspense } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { MarketClient } from "@/components/MarketClient";
import { getMarketView, parsePubkey } from "@/lib/server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ pda: string }> };

async function origin() {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { pda } = await params;
  const key = parsePubkey(pda);
  const v = key ? await getMarketView(key).catch(() => null) : null;
  if (!v) return { title: "Market not found · Blink Markets" };
  const o = await origin();
  const yes = Math.round(v.yesPrice * 100);
  const description = `YES ${yes}% · NO ${100 - yes}%. Trade it in one click on Blink Markets (Solana devnet).`;
  const image = `${o}/api/og/${v.pda}?format=wide&v=${yes}`;
  return {
    title: `${v.name} · Blink Markets`,
    description,
    openGraph: { title: v.name, description, images: [{ url: image, width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", title: v.name, description, images: [image] },
  };
}

export default async function MarketPage({ params }: Props) {
  const { pda } = await params;
  const key = parsePubkey(pda);
  if (!key) notFound();
  const v = await getMarketView(key).catch(() => null);
  if (!v) notFound();
  const o = await origin();
  return (
    <Suspense>
      <MarketClient initial={v} origin={o} />
    </Suspense>
  );
}
