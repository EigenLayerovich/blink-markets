import Link from "next/link";
import { getStats } from "@/lib/server";
import { explorerAccount, explorerTx, TRACKER } from "@/lib/config";
import { short, usd } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Traction · Blink Markets" };

function ago(t: number | null) {
  if (!t) return "";
  const s = Math.floor(Date.now() / 1000) - t;
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export default async function Stats() {
  const s = await getStats().catch(() => null);
  if (!s) return <div className="card mt-10 p-8">Stats are unavailable right now (RPC busy). Refresh in a moment.</div>;

  const tiles = [
    ["Trades", s.trades.toLocaleString()],
    ["Unique traders", s.traders.toLocaleString()],
    ["Volume", `${usd(s.volume, 0)} mUSDC`],
    ["Fees to pm-AMM", `${usd(s.fees)} mUSDC`],
    ["Markets created", s.marketsCreated.toLocaleString()],
    ["Trades via Blink", `${s.blinkTrades} (${s.trades ? Math.round((s.blinkTrades / s.trades) * 100) : 0}%)`],
  ];

  return (
    <div className="space-y-8 pt-10">
      <div>
        <h1 className="text-3xl font-bold">Traction</h1>
        <p className="mt-2 max-w-2xl text-sm text-white/60">
          Read live from the chain, not a database. Every transaction the app builds carries a memo
          and touches the public tracking address{" "}
          <a className="font-mono underline" target="_blank" href={explorerAccount(TRACKER.toBase58())}>
            {short(TRACKER.toBase58())}
          </a>
          , so anyone can check these numbers on Solscan.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        {tiles.map(([k, v]) => (
          <div key={k} className="card p-5">
            <div className="text-sm text-white/50">{k}</div>
            <div className="mt-1 text-2xl font-bold">{v}</div>
          </div>
        ))}
      </div>
      <div className="card overflow-hidden">
        <div className="border-b border-line px-5 py-3 font-semibold">Latest activity</div>
        {s.recent.length === 0 && <div className="p-5 text-sm text-white/50">Nothing yet.</div>}
        <ul className="divide-y divide-line text-sm">
          {s.recent.map((a) => (
            <li key={a.signature} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
              <span>
                <span className="font-mono text-white/50">{a.wallet ? short(a.wallet) : "—"}</span>{" "}
                {a.kind === "buy" || a.kind === "sell" ? (
                  <>
                    {a.kind === "buy" ? "bought" : "sold"}{" "}
                    <span className={a.side === "yes" ? "text-yes" : "text-no"}>{a.side.toUpperCase()}</span> ·{" "}
                    {a.amount} {a.kind === "buy" ? "mUSDC" : "shares"}
                  </>
                ) : a.kind === "resolve" ? (
                  <>resolved {a.side.toUpperCase()}</>
                ) : (
                  a.kind === "create" ? "created a market" : "claimed winnings"
                )}{" "}
                <span className="rounded border border-line px-1.5 text-[10px] uppercase text-white/50">{a.source}</span>
              </span>
              <span className="flex items-center gap-3 text-white/45">
                <Link className="underline" href={`/m/${a.market}`}>market</Link>
                <a className="underline" target="_blank" href={explorerTx(a.signature)}>{ago(a.blockTime)}</a>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
