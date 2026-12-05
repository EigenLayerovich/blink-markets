"use client";
import Link from "next/link";
import { useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { useActiveWallet } from "./wallet";

function short(s: string) {
  return `${s.slice(0, 4)}…${s.slice(-4)}`;
}

export function Header() {
  const w = useActiveWallet();
  const adapter = useWallet();
  const modal = useWalletModal();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function topUp() {
    setBusy(true);
    setNote(null);
    const err = await w.fund({ usdc: 100, sol: 0.04 });
    setNote(err ?? "Sent free test funds");
    setBusy(false);
    setTimeout(() => setNote(null), 5000);
  }

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-bold tracking-tight">
          <span className="inline-block h-7 w-7 rounded-lg bg-gradient-to-br from-[#14f195] to-[#9945ff]" />
          <span className="text-lg">Blink Markets</span>
          <span className="rounded-full border border-line px-2 py-0.5 text-[10px] uppercase text-white/60">
            devnet
          </span>
        </Link>
        <nav className="flex items-center gap-2 text-sm">
          <Link href="/#create" className="hidden px-2 text-white/70 hover:text-white sm:inline">
            Create
          </Link>
          <Link href="/stats" className="hidden px-2 text-white/70 hover:text-white sm:inline">
            Stats
          </Link>
          {w.publicKey && (
            <div className="hidden items-center gap-2 rounded-xl border border-line px-3 py-2 md:flex">
              <span className="text-white/50">{w.kind === "guest" ? "Guest" : "Wallet"}</span>
              <span className="font-mono">{short(w.publicKey.toBase58())}</span>
              <span className="text-yes">{w.balances ? `${w.balances.usdc.toFixed(0)} mUSDC` : "…"}</span>
              <button
                onClick={topUp}
                disabled={busy}
                className="text-xs text-white/60 underline hover:text-white"
                title="Free devnet test funds"
              >
                {busy ? "…" : "+ free funds"}
              </button>
            </div>
          )}
          {adapter.connected ? (
            <button className="btn btn-ghost h-10 text-sm" onClick={() => adapter.disconnect()}>
              Use guest
            </button>
          ) : (
            <button className="btn btn-ghost h-10 text-sm" onClick={() => modal.setVisible(true)}>
              Connect wallet
            </button>
          )}
        </nav>
      </div>
      {note && (
        <div className="border-t border-line bg-panel py-1.5 text-center text-xs text-white/70">{note}</div>
      )}
    </header>
  );
}
