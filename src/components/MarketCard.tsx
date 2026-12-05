import Link from "next/link";
import type { MarketView } from "@/lib/pm";
import { timeLeft } from "@/lib/format";

export function OddsBar({ yes, height = 10 }: { yes: number; height?: number }) {
  const pctYes = Math.round(yes * 100);
  return (
    <div className="flex w-full overflow-hidden rounded-full bg-no" style={{ height }}>
      <div className="h-full bg-yes transition-all duration-500" style={{ width: `${pctYes}%` }} />
    </div>
  );
}

export function StatusPill({ m }: { m: MarketView }) {
  const label =
    m.status === "resolved"
      ? `Resolved ${m.winner === "yes" ? "YES" : "NO"}`
      : m.status === "awaiting"
        ? "Awaiting resolution"
        : timeLeft(m.secondsLeft);
  const color =
    m.status === "live" ? "text-white/70" : m.status === "resolved" ? "text-yes" : "text-amber-300";
  return (
    <span className={`shrink-0 rounded-full border border-line px-2.5 py-0.5 text-xs ${color}`}>
      {label}
    </span>
  );
}

export function MarketCard({ m }: { m: MarketView }) {
  const yes = Math.round(m.yesPrice * 100);
  return (
    <Link
      href={`/m/${m.pda}`}
      className="card group flex flex-col gap-4 p-5 transition hover:border-white/25 hover:bg-white/[0.03]"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-semibold leading-snug group-hover:text-white">{m.name}</h3>
        <StatusPill m={m} />
      </div>
      <div className="mt-auto space-y-2">
        <div className="flex justify-between text-sm font-bold">
          <span className="text-yes">YES {yes}%</span>
          <span className="text-no">NO {100 - yes}%</span>
        </div>
        <OddsBar yes={m.yesPrice} />
        <div className="flex justify-between text-xs text-white/45">
          <span>{m.status === "live" ? `$${Math.round(m.liquidity)} liquidity` : " "}</span>
          <span>Trade in a post →</span>
        </div>
      </div>
    </Link>
  );
}
