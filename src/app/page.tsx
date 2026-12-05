import { CreateMarket } from "@/components/CreateMarket";
import { MarketCard } from "@/components/MarketCard";
import { getAppMarkets, getTrendingMarkets } from "@/lib/server";
import type { MarketView } from "@/lib/pm";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function safe<T>(p: Promise<T>, fallback: T): Promise<T> {
  try {
    return await p;
  } catch {
    return fallback;
  }
}

export default async function Home() {
  const [appMarkets, trending] = await Promise.all([
    safe<MarketView[]>(getAppMarkets(), []),
    safe<MarketView[]>(getTrendingMarkets(6), []),
  ]);
  const live = appMarkets.filter((m) => m.status === "live");
  const closed = appMarkets.filter((m) => m.status !== "live").slice(0, 6);

  return (
    <div className="space-y-20 pt-10 sm:pt-16">
      <section className="grid items-start gap-10 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-6 lg:pt-6">
          <span className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-1 text-xs text-white/70">
            <span className="h-1.5 w-1.5 rounded-full bg-yes" /> Live on Solana devnet · powered by the pm-AMM
          </span>
          <h1 className="text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-6xl">
            Prediction markets you trade{" "}
            <span className="bg-gradient-to-r from-[#14f195] to-[#9945ff] bg-clip-text text-transparent">
              inside a post.
            </span>
          </h1>
          <p className="max-w-xl text-lg text-white/70">
            Ask any yes/no question, get a link, post it on X. Your followers buy YES or NO right in
            their feed. No app to download and no sign-up. You earn half of the trading fees.
          </p>
          <ol className="grid gap-3 text-sm text-white/75 sm:grid-cols-3">
            {[
              ["1", "Ask", "Type a question, pick when it closes. 30 seconds."],
              ["2", "Share", "Post the link. It turns into a live trading card (a Solana Blink)."],
              ["3", "Settle", "When it closes you resolve it, and winners claim 1 mUSDC per share."],
            ].map(([n, t, d]) => (
              <li key={n} className="card p-4">
                <div className="mb-1 text-xs text-white/40">Step {n}</div>
                <div className="font-semibold text-white">{t}</div>
                <div className="mt-1 text-white/60">{d}</div>
              </li>
            ))}
          </ol>
        </div>
        <div id="create" className="scroll-mt-24">
          <CreateMarket />
        </div>
      </section>

      <section className="space-y-5">
        <div className="flex items-end justify-between">
          <h2 className="text-2xl font-bold">Live on Blink Markets</h2>
          <span className="text-sm text-white/50">{live.length} open</span>
        </div>
        {live.length ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {live.map((m) => (
              <MarketCard key={m.pda} m={m} />
            ))}
          </div>
        ) : (
          <div className="card p-8 text-center text-white/60">
            No markets yet. Be the first: ask a question above.
          </div>
        )}
      </section>

      {trending.length > 0 && (
        <section className="space-y-5">
          <div>
            <h2 className="text-2xl font-bold">Deepest markets on the pm-AMM</h2>
            <p className="mt-1 text-sm text-white/55">
              Every pm-AMM market, from any app, gets a Blink here. Open one and share it.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {trending.map((m) => (
              <MarketCard key={m.pda} m={m} />
            ))}
          </div>
        </section>
      )}

      {closed.length > 0 && (
        <section className="space-y-5">
          <h2 className="text-2xl font-bold">Recently closed</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {closed.map((m) => (
              <MarketCard key={m.pda} m={m} />
            ))}
          </div>
        </section>
      )}

      <section className="card grid gap-6 p-8 md:grid-cols-3">
        <div>
          <h3 className="font-semibold">Why a pm-AMM, not an order book?</h3>
          <p className="mt-2 text-sm text-white/65">
            A market someone created two minutes ago has no market makers. The pm-AMM always quotes
            a price, and its liquidity is designed for outcome tokens that converge to 0 or 1, so
            LPs lose value at a steady, predictable rate instead of being wiped out near expiry.
          </p>
        </div>
        <div>
          <h3 className="font-semibold">Why Solana?</h3>
          <p className="mt-2 text-sm text-white/65">
            Blinks put a signable transaction inside any link: X, Discord, a group chat. Trades
            confirm in under a second for a fraction of a cent, which is what makes a $5 bet in your
            feed make sense.
          </p>
        </div>
        <div>
          <h3 className="font-semibold">Honest about trust</h3>
          <p className="mt-2 text-sm text-white/65">
            The person who creates a market resolves it, and every market page shows who that is
            and links the resolution on-chain. This is test money on devnet. Oracle-resolved markets are next.
          </p>
        </div>
      </section>
    </div>
  );
}
