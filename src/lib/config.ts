import { PublicKey } from "@solana/web3.js";

/** Devnet only. The same pm-AMM program also runs on mainnet with real USDC. */
export const CLUSTER = "devnet" as const;

export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL || "https://api.devnet.solana.com";

export const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
/** Devnet mock USDC (mUSDC), 6 decimals. */
export const USDC_MINT = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
export const USDC_DECIMALS = 6;

export const FAUCET_URL = "https://pm-amm-devnet.vercel.app/api/faucet";

/**
 * Every transaction built by this app sends 0 lamports to this address, so
 * `getSignaturesForAddress(TRACKER)` lists all of the app's activity (the
 * public traction dashboard reads it). Nobody holds its key; it never holds funds.
 */
export const TRACKER = new PublicKey("BhUUK3rV7dBo1fJrAxeuAUxzHbC6tsVSqB3J976PmfJD");

/** Market account size for the current layout (skips legacy accounts). */
export const MARKET_ACCOUNT_SIZE = 443;

/** CAIP-2 id of Solana devnet, sent in the X-Blockchain-Ids header of Actions. */
export const DEVNET_CAIP2 = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";

export const APP_NAME = "Blink Markets";

export function explorerTx(sig: string) {
  return `https://solscan.io/tx/${sig}?cluster=devnet`;
}
export function explorerAccount(addr: string) {
  return `https://solscan.io/account/${addr}?cluster=devnet`;
}
