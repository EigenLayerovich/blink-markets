/**
 * End-to-end check against devnet: fund a builder wallet, create a market,
 * buy YES, buy NO, sell YES, using the same builders the app and Actions use.
 *   npx tsx scripts/e2e-devnet.ts
 * Wallet: ./.devnet-builder.json (devnet only, git-ignored).
 */
import fs from "fs";
import { Connection, Keypair, PublicKey, TransactionInstruction, sendAndConfirmTransaction } from "@solana/web3.js";
import { FAUCET_URL, RPC_URL } from "../src/lib/config";
import {
  buildClaimIxs, buildCreateIxs, buildResolveIxs, buildTradeIxs, positionOf, readClient, toRaw, toTransaction, toView,
} from "../src/lib/pm";

const WALLET = process.env.WALLET || ".devnet-builder.json";

function loadWallet() {
  if (fs.existsSync(WALLET)) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(WALLET, "utf8"))));
  const kp = Keypair.generate();
  fs.writeFileSync(WALLET, JSON.stringify(Array.from(kp.secretKey)));
  return kp;
}

async function send(conn: Connection, kp: Keypair, ixs: TransactionInstruction[]) {
  const tx = await toTransaction(conn, kp.publicKey, ixs);
  return sendAndConfirmTransaction(conn, tx, [kp], { commitment: "confirmed" });
}

async function main() {
  const conn = new Connection(RPC_URL, "confirmed");
  const kp = loadWallet();
  const client = readClient(conn);
  console.log("wallet", kp.publicKey.toBase58());
  let bal = await positionOf(conn, client, kp.publicKey, PublicKey.default);
  console.log("balances", bal);
  if (bal.usdc < 200 || bal.sol < 0.05) {
    const r = await fetch(FAUCET_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: kp.publicKey.toBase58() }) });
    console.log("faucet", r.status, await r.text());
    await new Promise((r) => setTimeout(r, 4000));
    bal = await positionOf(conn, client, kp.publicKey, PublicKey.default);
    console.log("balances", bal);
  }
  const endTs = Math.floor(Date.now() / 1000) + Number(process.env.DURATION || 3600);
  const { ixs, market } = await buildCreateIxs(client, {
    authority: kp.publicKey, name: process.env.NAME || "E2E: Will this test pass?", endTs, initialPriceBps: 5000, liquidityUsdc: Number(process.env.LIQ || 100),
  });
  console.log("create", await send(conn, kp, ixs), market.toBase58());
  let m = (await client.fetchMarket(market))!;
  console.log("view", toView(market, m));

  for (const [action, side, amt] of [["buy", "yes", 10], ["buy", "no", 3], ["sell", "yes", 2]] as const) {
    m = (await client.fetchMarket(market))!;
    const t = await buildTradeIxs(client, { signer: kp.publicKey, market, account: m, action, side, amountRaw: toRaw(amt), source: "web" });
    const sig = await send(conn, kp, t.ixs);
    console.log(action, side, amt, "quote out", t.quote.out / 1e6, "sig", sig);
  }
  m = (await client.fetchMarket(market))!;
  console.log("after", toView(market, m));
  console.log("position", await positionOf(conn, client, kp.publicKey, market));

  // RESOLVE=yes|no: wait for close, resolve as the creator, then claim winnings.
  const side = process.env.RESOLVE as "yes" | "no" | undefined;
  if (side) {
    const wait = endTs * 1000 - Date.now() + 5000;
    console.log(`waiting ${Math.round(wait / 1000)}s for the market to close…`);
    await new Promise((r) => setTimeout(r, Math.max(wait, 0)));
    console.log("resolve", side, await send(conn, kp, await buildResolveIxs(client, { signer: kp.publicKey, market, side })));
    m = (await client.fetchMarket(market))!;
    console.log("claim", await send(conn, kp, await buildClaimIxs(client, { signer: kp.publicKey, market, account: m, source: "web" })));
    console.log("final view", toView(market, (await client.fetchMarket(market))!));
    console.log("final position", await positionOf(conn, client, kp.publicKey, market));
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
