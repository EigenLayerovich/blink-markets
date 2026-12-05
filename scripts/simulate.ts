/**
 * Simulate (never send) a buy/sell on a live devnet market as an existing
 * mUSDC holder, to check the transaction builders without funding a wallet.
 *   npx tsx scripts/simulate.ts
 */
import { Connection, PublicKey, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import type { MarketAccount } from "@pm-amm/sdk";
import { MARKET_ACCOUNT_SIZE, RPC_URL, USDC_MINT } from "../src/lib/config";
import { buildTradeIxs, readClient, toRaw, toTransaction, toView } from "../src/lib/pm";

async function main() {
  const conn = new Connection(RPC_URL, "confirmed");
  const client = readClient(conn);
  const all = await client.fetchAllMarkets(MARKET_ACCOUNT_SIZE);
  const views = all.map((a) => toView(a.publicKey, a.account as unknown as MarketAccount));
  const live = views.filter((v) => v.status === "live" && v.collateralMint === USDC_MINT.toBase58()).sort((a, b) => b.liquidity - a.liquidity);
  console.log(`markets: ${views.length} total, ${live.length} live`);
  for (const v of live.slice(0, 8)) console.log(` ${v.pda} ${(v.yesPrice * 100).toFixed(1)}% liq=${v.liquidity.toFixed(0)} left=${v.secondsLeft}s "${v.name}"`);
  if (!live.length) return;
  // Simulate as the creator of another market (creators hold mUSDC), trading on live[0].
  const whale = new PublicKey(process.env.AS || (live.find((v) => v.authority !== live[0].authority) ?? live[1]).authority);
  const bal = await conn.getTokenAccountBalance(getAssociatedTokenAddressSync(USDC_MINT, whale)).catch(() => null);
  console.log("simulating as", whale.toBase58(), "holding", bal?.value.uiAmount, "creator of live[0]:", live[0].authority);
  const market = new PublicKey(live[0].pda);
  const m = (await client.fetchMarket(market))!;
  for (const [action, side, amt] of [["buy", "yes", 5], ["buy", "no", 5]] as const) {
    const t = await buildTradeIxs(client, { signer: whale, market, account: m, action, side, amountRaw: toRaw(amt), source: "blink" });
    const tx = await toTransaction(conn, whale, t.ixs);
    const msg = new TransactionMessage({ payerKey: whale, recentBlockhash: tx.recentBlockhash!, instructions: t.ixs }).compileToV0Message();
    const sim = await conn.simulateTransaction(new VersionedTransaction(msg), { sigVerify: false, replaceRecentBlockhash: true });
    console.log(action, side, amt, "quote", t.quote.out / 1e6, "err", JSON.stringify(sim.value.err), "CU", sim.value.unitsConsumed);
    if (sim.value.err) console.log(sim.value.logs?.slice(-8).join("\n"));
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
