"use client";
/**
 * One wallet abstraction for the whole app:
 *  - "wallet": a real browser wallet (Phantom, Solflare, Backpack… via Wallet Standard)
 *  - "guest":  a devnet burner kept in localStorage, auto-funded, signs without popups
 * A connected real wallet always wins; otherwise the guest wallet is used.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  ConnectionProvider,
  WalletProvider,
  useConnection,
  useWallet,
} from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { Connection, Keypair, PublicKey, type TransactionInstruction } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import bs58 from "bs58";
import { RPC_URL, USDC_MINT } from "@/lib/config";
import { readClient, toTransaction } from "@/lib/pm";
import "@solana/wallet-adapter-react-ui/styles.css";

const BURNER_KEY = "blinkmarkets-guest-wallet";

export function SolanaProviders({ children }: { children: ReactNode }) {
  return (
    <ConnectionProvider endpoint={RPC_URL} config={{ commitment: "confirmed" }}>
      <WalletProvider wallets={[]} autoConnect>
        <WalletModalProvider>
          <ActiveWalletProvider>{children}</ActiveWalletProvider>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

export interface Balances {
  sol: number;
  usdc: number;
}

interface ActiveWallet {
  kind: "wallet" | "guest";
  publicKey: PublicKey | null;
  balances: Balances | null;
  connection: Connection;
  client: ReturnType<typeof readClient>;
  refresh: () => Promise<Balances | null>;
  /** Ask for free devnet test funds. Returns an error message or null. */
  fund: (need?: { usdc?: number; sol?: number }) => Promise<string | null>;
  /** Make sure the wallet holds `usdc` mUSDC and `sol` SOL (default: enough to trade); tops up if not. */
  ensureFunds: (usdc: number, sol?: number) => Promise<string | null>;
  /** Sign + send + confirm. Returns the signature. */
  send: (ixs: TransactionInstruction[]) => Promise<string>;
  exportGuestKey: () => string | null;
}

const Ctx = createContext<ActiveWallet | null>(null);

export function useActiveWallet() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useActiveWallet outside SolanaProviders");
  return v;
}

function loadOrCreateBurner(): Keypair {
  const saved = localStorage.getItem(BURNER_KEY);
  if (saved) {
    try {
      return Keypair.fromSecretKey(bs58.decode(saved));
    } catch {
      /* replace a corrupted entry */
    }
  }
  const kp = Keypair.generate();
  localStorage.setItem(BURNER_KEY, bs58.encode(kp.secretKey));
  return kp;
}

async function readBalances(connection: Connection, owner: PublicKey): Promise<Balances> {
  const ata = getAssociatedTokenAddressSync(USDC_MINT, owner);
  const [lamports, usdc] = await Promise.all([
    connection.getBalance(owner),
    connection
      .getTokenAccountBalance(ata)
      .then((b) => Number(b.value.uiAmount ?? 0))
      .catch(() => 0),
  ]);
  return { sol: lamports / 1e9, usdc };
}

function ActiveWalletProvider({ children }: { children: ReactNode }) {
  const { connection } = useConnection();
  const adapter = useWallet();
  const [burner, setBurner] = useState<Keypair | null>(null);
  const [balances, setBalances] = useState<Balances | null>(null);
  const client = useMemo(() => readClient(connection), [connection]);

  useEffect(() => setBurner(loadOrCreateBurner()), []);

  const kind: ActiveWallet["kind"] = adapter.connected && adapter.publicKey ? "wallet" : "guest";
  const publicKey = kind === "wallet" ? adapter.publicKey : (burner?.publicKey ?? null);

  const refresh = useCallback(async () => {
    if (!publicKey) return null;
    const b = await readBalances(connection, publicKey).catch(() => null);
    if (b) setBalances(b);
    return b;
  }, [connection, publicKey]);

  useEffect(() => {
    setBalances(null);
    refresh();
  }, [refresh]);

  const fund = useCallback(
    async (need: { usdc?: number; sol?: number } = {}) => {
      if (!publicKey) return "No wallet yet";
      const res = await fetch("/api/faucet", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          wallet: publicKey.toBase58(),
          usdc: need.usdc ?? 100,
          sol: need.sol,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; reason?: string };
      await refresh();
      return body.ok ? null : (body.reason ?? "Faucet unavailable");
    },
    [publicKey, refresh],
  );

  const ensureFunds = useCallback(
    async (usdc: number, sol = 0.008) => {
      const b = (await refresh()) ?? { sol: 0, usdc: 0 };
      if (b.usdc >= usdc && b.sol >= sol) return null;
      const err = await fund({ usdc: Math.max(usdc, 10), sol: Math.max(sol, 0.012) });
      if (err) return err;
      const after = await refresh();
      if (!after || after.usdc < usdc) return `You have ${after?.usdc.toFixed(2) ?? 0} mUSDC`;
      if (after.sol < sol) return "Not enough devnet SOL for fees";
      return null;
    },
    [refresh, fund],
  );

  const send = useCallback(
    async (ixs: TransactionInstruction[]) => {
      if (!publicKey) throw new Error("No wallet");
      const tx = await toTransaction(connection, publicKey, ixs);
      let sig: string;
      if (kind === "wallet") {
        sig = await adapter.sendTransaction(tx, connection);
      } else {
        if (!burner) throw new Error("Guest wallet not ready");
        tx.sign(burner);
        sig = await connection.sendRawTransaction(tx.serialize());
      }
      const res = await connection.confirmTransaction(
        {
          signature: sig,
          blockhash: tx.recentBlockhash!,
          lastValidBlockHeight: tx.lastValidBlockHeight!,
        },
        "confirmed",
      );
      if (res.value.err) throw new Error(`Transaction failed: ${JSON.stringify(res.value.err)}`);
      refresh();
      return sig;
    },
    [publicKey, connection, kind, adapter, burner, refresh],
  );

  const value: ActiveWallet = {
    kind,
    publicKey,
    balances,
    connection,
    client,
    refresh,
    fund,
    ensureFunds,
    send,
    exportGuestKey: () => localStorage.getItem(BURNER_KEY),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Human-readable error from a failed send (wallet rejection, program error…). */
export function friendlyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/User rejected|rejected the request/i.test(msg)) return "You cancelled the transaction.";
  if (/0x1777|6007|SlippageExceeded/i.test(msg)) return "Price moved. Try again.";
  if (/insufficient (funds|lamports)|0x1\b/i.test(msg)) return "Not enough funds for this trade.";
  if (/blockhash|expired/i.test(msg)) return "Transaction expired. Try again.";
  return msg.length > 180 ? `${msg.slice(0, 180)}…` : msg;
}
