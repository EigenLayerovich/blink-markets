/**
 * Real end-to-end Blink trade, exactly as a wallet in an X post does it:
 * a brand-new (empty) wallet POSTs to the Action, the server tops it up and
 * returns a transaction, we sign it and SEND it on devnet (test money only).
 *
 *   npx tsx scripts/live-blink-trade.ts <market> [side] [amount] [base]
 */
import { Connection, Keypair, Transaction } from "@solana/web3.js";
import { RPC_URL } from "../src/lib/config";

async function main() {
  const [market, side = "yes", amount = "5", base = "https://blink-markets-rho.vercel.app"] =
    process.argv.slice(2);
  const conn = new Connection(RPC_URL, "confirmed");
  const kp = Keypair.generate();
  console.log("new wallet", kp.publicKey.toBase58());

  const t0 = Date.now();
  const get = await fetch(`${base}/api/actions/m/${market}`);
  const meta = await get.json();
  console.log("GET", get.status, meta.title, "|", meta.description);

  const res = await fetch(`${base}/api/actions/m/${market}?side=${side}&amount=${amount}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ account: kp.publicKey.toBase58() }),
  });
  const body = await res.json();
  console.log(`POST ${res.status} in ${((Date.now() - t0) / 1000).toFixed(1)}s:`, body.message);
  if (!body.transaction) process.exit(1);

  const tx = Transaction.from(Buffer.from(body.transaction, "base64"));
  tx.partialSign(kp);
  const sig = await conn.sendRawTransaction(tx.serialize());
  // A deserialized tx has no lastValidBlockHeight, so poll the signature status instead.
  let status = null;
  for (let i = 0; i < 30 && !status?.confirmationStatus; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    status = (await conn.getSignatureStatuses([sig])).value[0];
  }
  console.log("sent", sig, status?.err ? `ERR ${JSON.stringify(status.err)}` : (status?.confirmationStatus ?? "unconfirmed"));
  console.log(`https://solscan.io/tx/${sig}?cluster=devnet`);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
