"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PublicKey } from "@solana/web3.js";
import type { MarketAccount } from "@pm-amm/sdk";
import {
  buildClaimIxs,
  buildResolveIxs,
  buildTradeIxs,
  fromRaw,
  positionOf,
  quote,
  toRaw,
  type MarketView,
  type Side,
  type TradeAction,
} from "@/lib/pm";
import { explorerAccount, explorerTx } from "@/lib/config";
import { short, timeLeft, usd } from "@/lib/format";
import { OddsBar, StatusPill } from "./MarketCard";
import { friendlyError, useActiveWallet } from "./wallet";

type Position = { usdc: number; yes: number; no: number; sol: number };

export function MarketClient({ initial, origin }: { initial: MarketView; origin: string }) {
  const w = useActiveWallet();
  const search = useSearchParams();
  const createdSig = search.get("created");
  const market = useMemo(() => new PublicKey(initial.pda), [initial.pda]);

  const [view, setView] = useState(initial);
  const [account, setAccount] = useState<MarketAccount | null>(null);
  const [pos, setPos] = useState<Position | null>(null);

  const reload = useCallback(async () => {
    const [res, acct] = await Promise.all([
      fetch(`/api/markets/${initial.pda}?fresh=1`).then((r) => r.json()).catch(() => null),
      w.client.fetchMarket(market).catch(() => null),
    ]);
    if (res?.market) setView(res.market);
    if (acct) setAccount(acct);
    if (w.publicKey) {
      setPos(await positionOf(w.connection, w.client, w.publicKey, market).catch(() => null));
    }
  }, [initial.pda, market, w.client, w.connection, w.publicKey]);

  useEffect(() => {
    reload();
    const t = setInterval(reload, 12_000);
    return () => clearInterval(t);
  }, [reload]);

  // Tick the countdown locally between polls.
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const secondsLeft = Math.max(view.endTs - Math.floor(Date.now() / 1000), 0);

  const yes = Math.round(view.yesPrice * 100);
  const isCreator = w.publicKey?.toBase58() === view.authority;

  return (
    <div className="grid gap-6 pt-8 lg:grid-cols-[1.4fr_1fr]">
      <div className="space-y-6">
        {createdSig && (
          <div className="card border-yes/40 bg-yes/5 p-5">
            <div className="font-semibold text-yes">Your market is live 🎉</div>
            <p className="mt-1 text-sm text-white/70">
              Share it below. Anyone who sees the post can buy YES or NO without leaving their feed.{" "}
              <a className="underline" href={explorerTx(createdSig)} target="_blank">
                View transaction
              </a>
            </p>
          </div>
        )}

        <div className="card space-y-6 p-6 sm:p-8">
          <div className="flex items-start justify-between gap-4">
            <h1 className="text-2xl font-bold leading-tight sm:text-3xl">{view.name}</h1>
            <StatusPill m={{ ...view, secondsLeft }} />
          </div>
          <div className="space-y-3">
            <div className="flex items-end justify-between">
              <div>
                <div className="text-sm text-white/50">YES</div>
                <div className="text-5xl font-extrabold text-yes">{yes}%</div>
              </div>
              <div className="text-right">
                <div className="text-sm text-white/50">NO</div>
                <div className="text-5xl font-extrabold text-no">{100 - yes}%</div>
              </div>
            </div>
            <OddsBar yes={view.yesPrice} height={14} />
          </div>
          <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
            <Stat label="Closes" value={view.status === "live" ? timeLeft(secondsLeft) : "Closed"} />
            <Stat label="Liquidity" value={view.status === "live" ? `$${usd(view.liquidity, 0)}` : "—"} />
            <Stat label="Resolver" value={short(view.authority)} href={explorerAccount(view.authority)} />
            <Stat
              label="Ends"
              value={new Date(view.endTs * 1000).toLocaleString(undefined, {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            />
          </dl>
        </div>

        <SharePanel view={view} origin={origin} />

        <div className="card p-6 text-sm text-white/60">
          <h3 className="mb-2 font-semibold text-white">How this market works</h3>
          <ul className="list-disc space-y-1 pl-5">
            <li>Each YES or NO share pays 1 mUSDC if that outcome wins, 0 otherwise.</li>
            <li>The price is the crowd&apos;s probability. Prices come from the pm-AMM, so there&apos;s always someone to trade with.</li>
            <li>2% fee on buys and sells: half to the market creator, half to the pm-AMM DAO.</li>
            <li>
              The creator ({short(view.authority)}) resolves the market after it closes. Devnet test
              money only.
            </li>
          </ul>
        </div>
      </div>

      <div className="space-y-6">
        {view.status === "live" && (
          <TradePanel market={market} account={account} pos={pos} onDone={reload} />
        )}
        {view.status === "awaiting" && (
          <div className="card p-6">
            <h3 className="font-semibold">Trading closed</h3>
            <p className="mt-1 text-sm text-white/60">Waiting for the creator to resolve this market.</p>
            {isCreator && <ResolvePanel market={market} onDone={reload} />}
          </div>
        )}
        {view.status === "resolved" && (
          <ClaimPanel market={market} account={account} view={view} pos={pos} onDone={reload} />
        )}
        <PositionCard view={view} pos={pos} />
        {isCreator && view.status === "live" && (
          <div className="card p-5 text-sm text-white/60">
            You created this market. You can resolve it after{" "}
            {new Date(view.endTs * 1000).toLocaleString()}.
          </div>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, href }: { label: string; value: string; href?: string }) {
  return (
    <div>
      <dt className="text-white/45">{label}</dt>
      <dd className="mt-0.5 font-medium">
        {href ? (
          <a href={href} target="_blank" className="font-mono underline decoration-white/20">
            {value}
          </a>
        ) : (
          value
        )}
      </dd>
    </div>
  );
}

function TradePanel({
  market,
  account,
  pos,
  onDone,
}: {
  market: PublicKey;
  account: MarketAccount | null;
  pos: Position | null;
  onDone: () => Promise<void>;
}) {
  const w = useActiveWallet();
  const [action, setAction] = useState<TradeAction>("buy");
  const [side, setSide] = useState<Side>("yes");
  const [amount, setAmount] = useState("10");
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string; sig?: string } | null>(null);

  const amt = Number(amount);
  const held = side === "yes" ? (pos?.yes ?? 0) : (pos?.no ?? 0);
  const q = useMemo(() => {
    if (!account || !(amt > 0)) return null;
    try {
      return quote(account, action, side, toRaw(amt));
    } catch {
      return null;
    }
  }, [account, action, side, amt]);

  async function trade() {
    if (!account || !w.publicKey || !(amt > 0)) return;
    setResult(null);
    try {
      if (action === "buy") {
        setBusy("Checking test funds…");
        const err = await w.ensureFunds(amt);
        if (err) throw new Error(`Couldn't get test funds: ${err}`);
      } else if (amt > held + 1e-9) {
        throw new Error(`You hold ${held.toFixed(2)} ${side.toUpperCase()}`);
      }
      setBusy(w.kind === "wallet" ? "Approve in your wallet…" : "Sending…");
      const fresh = (await w.client.fetchMarket(market)) ?? account;
      const { ixs, quote: fq } = await buildTradeIxs(w.client, {
        signer: w.publicKey,
        market,
        account: fresh,
        action,
        side,
        amountRaw: toRaw(amt),
        slippageBps: 150,
        source: "web",
      });
      const sig = await w.send(ixs);
      const out = fromRaw(fq.out);
      setResult({
        ok: true,
        sig,
        text:
          action === "buy"
            ? `Bought ${out.toFixed(2)} ${side.toUpperCase()} for ${amt} mUSDC`
            : `Sold ${amt} ${side.toUpperCase()} for ${out.toFixed(2)} mUSDC`,
      });
      await onDone();
    } catch (e) {
      setResult({ ok: false, text: friendlyError(e) });
    } finally {
      setBusy(null);
    }
  }

  const out = q ? fromRaw(q.out) : 0;
  return (
    <div className="card space-y-4 p-6">
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-white/5 p-1 text-sm">
        {(["buy", "sell"] as const).map((a) => (
          <button
            key={a}
            onClick={() => setAction(a)}
            className={`rounded-lg py-2 font-semibold capitalize ${action === a ? "bg-white text-bg" : "text-white/60"}`}
          >
            {a}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={() => setSide("yes")}
          className={`btn py-3 ${side === "yes" ? "bg-yes text-bg" : "btn-ghost text-yes"}`}
        >
          YES
        </button>
        <button
          onClick={() => setSide("no")}
          className={`btn py-3 ${side === "no" ? "bg-no text-bg" : "btn-ghost text-no"}`}
        >
          NO
        </button>
      </div>
      <div>
        <label className="mb-1.5 flex justify-between text-xs text-white/50">
          <span>{action === "buy" ? "Spend (mUSDC)" : `Sell (${side.toUpperCase()} shares)`}</span>
          <span>
            {action === "buy"
              ? `Balance ${usd(w.balances?.usdc ?? 0)} mUSDC`
              : `You hold ${usd(held)}`}
          </span>
        </label>
        <input
          className="input text-lg"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
        />
        <div className="mt-2 flex gap-2">
          {(action === "buy" ? [5, 10, 25, 100] : [0.25, 0.5, 1]).map((v) => (
            <button
              key={v}
              className="btn btn-ghost flex-1 py-1.5 text-xs"
              onClick={() =>
                setAmount(action === "buy" ? String(v) : String(Math.floor(held * v * 100) / 100))
              }
            >
              {action === "buy" ? `$${v}` : v === 1 ? "Max" : `${v * 100}%`}
            </button>
          ))}
        </div>
      </div>

      {q && (
        <dl className="space-y-1.5 rounded-xl bg-white/[0.03] p-3 text-sm">
          {action === "buy" ? (
            <>
              <Row k="You get" v={`${usd(out)} ${side.toUpperCase()}`} />
              <Row k="Avg price" v={`${usd(out > 0 ? amt / out : 0, 3)} mUSDC`} />
              <Row k={`Payout if ${side.toUpperCase()} wins`} v={`${usd(out)} mUSDC`} strong />
              <Row k="Profit if right" v={`+${usd(Math.max(out - amt, 0))} mUSDC`} />
            </>
          ) : (
            <>
              <Row k="You receive" v={`${usd(out)} mUSDC`} strong />
              <Row k="Avg price" v={`${usd(amt > 0 ? out / amt : 0, 3)} mUSDC`} />
            </>
          )}
          <Row k="Fee (2%)" v={`${usd(fromRaw(q.fee))} mUSDC`} />
        </dl>
      )}

      <button
        className={`btn w-full py-3 text-base ${side === "yes" ? "bg-yes text-bg" : "bg-no text-bg"}`}
        disabled={!!busy || !account || !q || !w.publicKey}
        onClick={trade}
      >
        {busy ?? `${action === "buy" ? "Buy" : "Sell"} ${side.toUpperCase()}`}
      </button>
      {result && (
        <p className={`text-sm ${result.ok ? "text-yes" : "text-no"}`}>
          {result.text}
          {result.sig && (
            <>
              {" · "}
              <a className="underline" target="_blank" href={explorerTx(result.sig)}>
                tx
              </a>
            </>
          )}
        </p>
      )}
      {w.kind === "guest" && (
        <p className="text-xs text-white/40">
          Trading with a guest wallet that has free test funds. Connect Phantom or Solflare (on devnet) to use your own.
        </p>
      )}
    </div>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="flex justify-between">
      <dt className="text-white/50">{k}</dt>
      <dd className={strong ? "font-semibold text-white" : "text-white/85"}>{v}</dd>
    </div>
  );
}

function PositionCard({ view, pos }: { view: MarketView; pos: Position | null }) {
  if (!pos || (pos.yes < 0.0001 && pos.no < 0.0001)) return null;
  const value = pos.yes * view.yesPrice + pos.no * (1 - view.yesPrice);
  return (
    <div className="card space-y-2 p-6 text-sm">
      <h3 className="font-semibold">Your position</h3>
      {pos.yes > 0.0001 && <Row k="YES shares" v={usd(pos.yes)} />}
      {pos.no > 0.0001 && <Row k="NO shares" v={usd(pos.no)} />}
      <Row k={view.status === "resolved" ? "Worth" : "Worth at current odds"} v={`${usd(value)} mUSDC`} strong />
    </div>
  );
}

function ResolvePanel({ market, onDone }: { market: PublicKey; onDone: () => Promise<void> }) {
  const w = useActiveWallet();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function resolve(side: Side) {
    if (!w.publicKey) return;
    if (!confirm(`Resolve this market as ${side.toUpperCase()}? This can't be undone.`)) return;
    setBusy(true);
    setMsg(null);
    try {
      const ixs = await buildResolveIxs(w.client, { signer: w.publicKey, market, side });
      await w.send(ixs);
      await onDone();
    } catch (e) {
      setMsg(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-4 space-y-2">
      <p className="text-sm text-white/70">You&apos;re the resolver. What happened?</p>
      <div className="grid grid-cols-2 gap-2">
        <button className="btn bg-yes text-bg" disabled={busy} onClick={() => resolve("yes")}>
          Resolve YES
        </button>
        <button className="btn bg-no text-bg" disabled={busy} onClick={() => resolve("no")}>
          Resolve NO
        </button>
      </div>
      {msg && <p className="text-sm text-no">{msg}</p>}
    </div>
  );
}

function ClaimPanel({
  market,
  account,
  view,
  pos,
  onDone,
}: {
  market: PublicKey;
  account: MarketAccount | null;
  view: MarketView;
  pos: Position | null;
  onDone: () => Promise<void>;
}) {
  const w = useActiveWallet();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const winning = view.winner === "yes" ? (pos?.yes ?? 0) : (pos?.no ?? 0);
  async function claim() {
    if (!w.publicKey || !account) return;
    setBusy(true);
    setMsg(null);
    try {
      const ixs = await buildClaimIxs(w.client, { signer: w.publicKey, market, account, source: "web" });
      const sig = await w.send(ixs);
      setMsg({ ok: true, text: `Claimed ${usd(winning)} mUSDC · ${sig.slice(0, 8)}…` });
      await onDone();
    } catch (e) {
      setMsg({ ok: false, text: friendlyError(e) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="card space-y-3 p-6">
      <h3 className="text-lg font-semibold">
        Resolved <span className={view.winner === "yes" ? "text-yes" : "text-no"}>{view.winner?.toUpperCase()}</span>
      </h3>
      {winning > 0.0001 ? (
        <>
          <p className="text-sm text-white/70">You called it. Claim {usd(winning)} mUSDC.</p>
          <button className="btn btn-primary w-full" disabled={busy || !account} onClick={claim}>
            {busy ? "Claiming…" : "Claim winnings"}
          </button>
        </>
      ) : (
        <p className="text-sm text-white/60">No winning shares in this wallet.</p>
      )}
      {msg && <p className={`text-sm ${msg.ok ? "text-yes" : "text-no"}`}>{msg.text}</p>}
    </div>
  );
}

function SharePanel({ view, origin }: { view: MarketView; origin: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  const pageUrl = `${origin}/m/${view.pda}`;
  const actionUrl = `${origin}/api/actions/m/${view.pda}`;
  const blinkUrl = `https://dial.to/?action=${encodeURIComponent(`solana-action:${actionUrl}`)}&cluster=devnet`;
  const yes = Math.round(view.yesPrice * 100);
  const tweet = `${view.name}\n\nMarket says YES ${yes}%. Think it's wrong? Trade it right here 👇`;
  const xUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(tweet)}&url=${encodeURIComponent(blinkUrl)}`;

  function copy(text: string, key: string) {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  }

  return (
    <div className="card space-y-4 p-6">
      <div>
        <h3 className="font-semibold">Share this market as a Blink</h3>
        <p className="mt-1 text-sm text-white/55">
          In X (with a Blink-enabled wallet such as Phantom, Solflare or Backpack) the link becomes a
          live card people trade from directly. Everyone else gets a one-click trading page.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <a className="btn btn-primary" href={xUrl} target="_blank">
          Post on X
        </a>
        <button className="btn btn-ghost" onClick={() => copy(blinkUrl, "blink")}>
          {copied === "blink" ? "Copied!" : "Copy Blink link"}
        </button>
        <button className="btn btn-ghost" onClick={() => copy(pageUrl, "page")}>
          {copied === "page" ? "Copied!" : "Copy page link"}
        </button>
        <a className="btn btn-ghost" href={blinkUrl} target="_blank">
          Preview Blink ↗
        </a>
      </div>
    </div>
  );
}
