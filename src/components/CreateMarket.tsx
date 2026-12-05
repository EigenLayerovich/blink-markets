"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { buildCreateIxs } from "@/lib/pm";
import { friendlyError, useActiveWallet } from "./wallet";

const DURATIONS = [
  { label: "1 hour", secs: 3600 },
  { label: "1 day", secs: 86400 },
  { label: "3 days", secs: 3 * 86400 },
  { label: "1 week", secs: 7 * 86400 },
  { label: "1 month", secs: 30 * 86400 },
];

const LIQUIDITY = [50, 100, 250];

const IDEAS = [
  "Will SOL close above $250 on Dec 31?",
  "Will our team ship v2 before Friday?",
  "Will this tweet hit 1,000 likes by tomorrow?",
  "Will it snow in NYC on Christmas Day?",
  "Will I finish my marathon under 4 hours?",
];

const MAX_BYTES = 64;
const bytes = (s: string) => new TextEncoder().encode(s).length;

export function CreateMarket() {
  const w = useActiveWallet();
  const router = useRouter();
  const [name, setName] = useState("");
  const [duration, setDuration] = useState(DURATIONS[1].secs);
  const [odds, setOdds] = useState(50);
  const [liquidity, setLiquidity] = useState(100);
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const len = bytes(name.trim());
  const valid = len > 0 && len <= MAX_BYTES;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || !w.publicKey) return;
    setError(null);
    try {
      setStep("Checking test funds…");
      const fundErr = await w.ensureFunds(liquidity, 0.04);
      if (fundErr) throw new Error(`Couldn't get test funds: ${fundErr}`);
      setStep(w.kind === "wallet" ? "Approve in your wallet…" : "Creating market…");
      const { ixs, market } = await buildCreateIxs(w.client, {
        authority: w.publicKey,
        name: name.trim(),
        endTs: Math.floor(Date.now() / 1000) + duration,
        initialPriceBps: odds * 100,
        liquidityUsdc: liquidity,
      });
      const sig = await w.send(ixs);
      setStep("Done! Opening your market…");
      router.push(`/m/${market.toBase58()}?created=${sig}`);
    } catch (err) {
      setError(friendlyError(err));
      setStep(null);
    }
  }

  return (
    <form onSubmit={submit} className="card space-y-5 p-6">
      <div>
        <label className="mb-2 block text-sm font-medium text-white/80">Your question</label>
        <input
          className="input text-lg"
          placeholder="Will … happen by …?"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {IDEAS.slice(0, 3).map((i) => (
              <button
                type="button"
                key={i}
                onClick={() => setName(i)}
                className="rounded-full border border-line px-2.5 py-1 text-xs text-white/60 hover:text-white"
              >
                {i}
              </button>
            ))}
          </div>
          <span className={`text-xs ${len > MAX_BYTES ? "text-no" : "text-white/40"}`}>
            {len}/{MAX_BYTES}
          </span>
        </div>
      </div>

      <div>
        <label className="mb-2 block text-sm font-medium text-white/80">Trading closes in</label>
        <div className="grid grid-cols-5 gap-2">
          {DURATIONS.map((d) => (
            <button
              type="button"
              key={d.secs}
              onClick={() => setDuration(d.secs)}
              className={`btn text-sm ${duration === d.secs ? "bg-white text-bg" : "btn-ghost"}`}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="mb-2 flex justify-between text-sm font-medium text-white/80">
          <span>Starting odds</span>
          <span>
            <span className="text-yes">YES {odds}%</span> · <span className="text-no">NO {100 - odds}%</span>
          </span>
        </label>
        <input
          type="range"
          min={5}
          max={95}
          value={odds}
          onChange={(e) => setOdds(Number(e.target.value))}
          className="w-full accent-[#14f195]"
        />
      </div>

      <div>
        <label className="mb-2 block text-sm font-medium text-white/80">
          Liquidity you seed <span className="text-white/40">(test mUSDC, comes back to you as LP)</span>
        </label>
        <div className="grid grid-cols-3 gap-2">
          {LIQUIDITY.map((l) => (
            <button
              type="button"
              key={l}
              onClick={() => setLiquidity(l)}
              className={`btn text-sm ${liquidity === l ? "bg-white text-bg" : "btn-ghost"}`}
            >
              {l} mUSDC
            </button>
          ))}
        </div>
      </div>

      <button type="submit" className="btn btn-primary w-full py-3 text-base" disabled={!valid || !!step}>
        {step ?? "Create market & get Blink"}
      </button>
      {error && <p className="text-sm text-no">{error}</p>}
      <p className="text-xs text-white/45">
        You earn half of the 2% trading fee and you resolve the market when it closes.{" "}
        {w.kind === "guest" && "No wallet? We made you a guest wallet with free test funds."}
      </p>
    </form>
  );
}
