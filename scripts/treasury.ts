/**
 * App treasury: the fallback that tops up new users when the pm-AMM faucet is
 * capped. Creates (or loads) ./.devnet-treasury.json, shows balances, and
 * claims mUSDC from the faucet into it.
 *
 *   npx tsx scripts/treasury.ts          # show address + balances, try the faucet
 *   npx tsx scripts/treasury.ts --env    # also print TREASURY_SECRET_KEY for Vercel
 *
 * Devnet SOL: paste the address into https://faucet.solana.com (the RPC
 * airdrop is closed on devnet). ~0.05 SOL per new user who creates a market,
 * ~0.01 per trader.
 */
import fs from "fs";
import bs58 from "bs58";
import { Connection, Keypair } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { FAUCET_URL, RPC_URL, USDC_MINT } from "../src/lib/config";

const FILE = ".devnet-treasury.json";

async function main() {
  const kp = fs.existsSync(FILE)
    ? Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(FILE, "utf8"))))
    : (() => {
        const k = Keypair.generate();
        fs.writeFileSync(FILE, JSON.stringify(Array.from(k.secretKey)));
        console.log(`created ${FILE} (devnet only)`);
        return k;
      })();
  const conn = new Connection(RPC_URL, "confirmed");
  const show = async () => {
    const sol = (await conn.getBalance(kp.publicKey)) / 1e9;
    const usdc = await conn
      .getTokenAccountBalance(getAssociatedTokenAddressSync(USDC_MINT, kp.publicKey))
      .then((b) => b.value.uiAmount ?? 0)
      .catch(() => 0);
    console.log(`treasury ${kp.publicKey.toBase58()}  ${sol} SOL  ${usdc} mUSDC`);
  };
  await show();
  const res = await fetch(FAUCET_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wallet: kp.publicKey.toBase58() }),
  });
  console.log("faucet:", res.status, await res.text());
  if (res.ok) {
    await new Promise((r) => setTimeout(r, 3000));
    await show();
  }
  if (process.argv.includes("--env")) {
    console.log(`\nTREASURY_SECRET_KEY=${bs58.encode(kp.secretKey)}`);
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
