/**
 * POST the Action like a Blink client would, then simulate (never send) the
 * returned transaction as that account.
 *   npx tsx scripts/check-action.ts <market> <account> [side] [amount] [base]
 */
import { Connection, Transaction, VersionedTransaction, TransactionMessage } from "@solana/web3.js";
import { RPC_URL } from "../src/lib/config";

async function main() {
  const [market, account, side = "yes", amount = "10", base = "http://localhost:3000"] = process.argv.slice(2);
  const res = await fetch(`${base}/api/actions/m/${market}?side=${side}&amount=${amount}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ account }),
  });
  const body = await res.json();
  console.log("POST", res.status, body.message ?? "", body.links?.next?.action?.title ?? "");
  if (!body.transaction) return;
  const tx = Transaction.from(Buffer.from(body.transaction, "base64"));
  console.log("ixs", tx.instructions.length, "feePayer", tx.feePayer?.toBase58());
  const conn = new Connection(RPC_URL, "confirmed");
  const msg = new TransactionMessage({ payerKey: tx.feePayer!, recentBlockhash: tx.recentBlockhash!, instructions: tx.instructions }).compileToV0Message();
  const sim = await conn.simulateTransaction(new VersionedTransaction(msg), { sigVerify: false, replaceRecentBlockhash: true });
  console.log("simulation err", JSON.stringify(sim.value.err), "CU", sim.value.unitsConsumed);
  if (sim.value.err) console.log(sim.value.logs?.slice(-10).join("\n"));
}
main().catch((e) => { console.error(e); process.exit(1); });
