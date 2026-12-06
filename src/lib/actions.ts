import { NextResponse } from "next/server";
import { DEVNET_CAIP2 } from "./config";

/** Headers every Solana Action response must carry (CORS + spec version + chain). */
export const ACTION_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": "2.4",
  "X-Blockchain-Ids": DEVNET_CAIP2,
};

/** `cacheSecs` > 0 lets Vercel's CDN serve repeat GETs (Blink unfurls) without a function call. */
export function actionJson(body: unknown, status = 200, cacheSecs = 0) {
  const headers = cacheSecs
    ? {
        ...ACTION_HEADERS,
        "Cache-Control": `public, s-maxage=${cacheSecs}, stale-while-revalidate=60`,
      }
    : ACTION_HEADERS;
  return NextResponse.json(body, { status, headers });
}

export function actionError(message: string, status = 400) {
  return actionJson({ message }, status);
}

export function preflight() {
  return new Response(null, { status: 204, headers: ACTION_HEADERS });
}

/** Public origin of this deployment (works behind Vercel / proxies). */
export function originOf(req: Request): string {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export function pct(p: number) {
  return `${Math.round(p * 100)}%`;
}

export function timeLeft(secs: number) {
  if (secs <= 0) return "ended";
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  if (d > 0) return `${d}d ${h}h left`;
  if (h > 0) return `${h}h ${m}m left`;
  return `${Math.max(m, 1)}m left`;
}
