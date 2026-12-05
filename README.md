# Blink Markets

**Prediction markets you trade inside a post.** Ask any yes/no question, get a link, post it on X.
The link becomes a live trading card (a [Solana Blink](https://solana.com/docs/advanced/actions)):
followers buy YES or NO right in their feed. There's no app to open and no sign-up. Prices come from the
[pm-AMM](https://predict-pm-amm.dev), and the market's creator earns half of every trading fee.

> Built for the Solana **Perps & Prediction Markets** hackathon (Dec 2026). Runs on **Solana devnet** with test mUSDC.

- **Live app:** `https://<your-deployment>` <!-- TODO: fill in after deploy -->
- **Demo video:** `<link>` <!-- TODO -->
- **Live traction (read from chain):** `https://<your-deployment>/stats`

## The problem

Prediction markets are where the best forecasts come from, but they live on separate sites. The
conversations that create demand for a market ("will they ship by Friday?", "will this hit 1k likes?")
happen on X, in Discord and in group chats. By the time someone has opened a separate site, connected a wallet and
found the market, the moment is over. Long-tail questions also never get a market at all, because
no market maker will quote a question that was invented two minutes ago.

## The product

1. **Ask.** Type a question, choose when it closes and the starting odds, and seed 50–250 mUSDC of liquidity. That's one transaction.
2. **Share.** You get a link. Posted on X, it unfurls as a Blink with live odds and `YES $10` / `NO $10` / custom-amount buttons.
   Anyone else gets a one-click trading page.
3. **Trade from the feed.** A click builds the trade transaction server-side and the viewer's wallet signs it.
   **First-time devnet wallets are topped up with free test funds automatically**, so one click is enough.
4. **Settle.** After close, the creator resolves YES/NO. Winners claim 1 mUSDC per share, from the market page or from the Blink itself.

There's also a full web app: create a market, buy and sell with live quotes (shares, average price, payout, fee),
see your position, resolve, and claim. People without a wallet get an auto-funded **guest wallet**, so they can try
everything in under 10 seconds.

## Why the pm-AMM (and not an order book, LMSR, CPMM or parimutuel)

Blink markets are created by anyone, about anything, and shared immediately. That rules out most designs:

| Design | Why it fails for user-created social markets |
|---|---|
| Order book | A market created two minutes ago has no makers. The empty book means no trade, and the Blink is dead on arrival. |
| Parimutuel | No price until close, so you can't sell or show live odds in the post, and the "card shows the crowd's probability" idea disappears. |
| Constant-product AMM | Not built for outcome tokens. Liquidity is spread across prices that matter less and less as resolution nears, and LPs get destroyed when the price jumps to 0 or 1. |
| LMSR | Needs a subsidised market maker with bounded but real worst-case loss per market. That's fine for a few curated markets, not thousands of user-generated ones. |
| **pm-AMM** | Always quotes a price from block one. Its invariant is built for Gaussian score dynamics, so LP loss-versus-rebalancing is **uniform across prices and constant in expectation over time**: liquidity decays as `L_eff = L₀·√(T−t)`. A creator seeding 100 mUSDC takes a predictable, bounded cost instead of being wiped out near expiry, and the 1% creator fee gives them a reason to share. |

The pm-AMM is the whole engine here, not a side feature. Every market is a pm-AMM market, every trade
(web or Blink) is a pm-AMM `swap`, quotes reproduce the program's curve exactly (`src/lib/pmHelpers.ts`), and
settlement uses `resolve_market` / `claim_winnings`. Blink Markets also works as a **distribution layer for the
whole pm-AMM**: open any existing pm-AMM mUSDC market at `/m/<market address>` and share it as a Blink.

## Why Solana

Blinks (Solana Actions) are the only mainstream way to put a signable transaction inside an ordinary link
that X, wallets (Phantom, Solflare, Backpack) and dial.to render natively. A $5 bet in your feed only works if
the trade confirms in under a second and costs a fraction of a cent.

## Traction you can verify

Every transaction the app builds, from the web or a Blink, includes a memo
`blinkmarkets|<kind>|<side>|<amount>|<source>|<market>|<wallet>` and a 0-lamport transfer to a public tracking
address, `BhUUK3rV7dBo1fJrAxeuAUxzHbC6tsVSqB3J976PmfJD`. The [`/stats`](./src/app/stats/page.tsx) page
rebuilds trades, unique traders, volume, fees paid into the pm-AMM, and Blink vs web share purely from
`getSignaturesForAddress` on that address. There's no database, and anyone can check the numbers on Solscan.

## Architecture

```
X post / dial.to / wallet ──GET──▶ /api/actions/m/[market]   live odds, buttons, icon
                          ──POST─▶ /api/actions/m/[market]   top up wallet if empty → build swap tx
                                                             (ATAs idempotent, CU budget, memo)
/actions.json  maps /m/* → /api/actions/m/*  (so plain market URLs unfurl as Blinks)
/api/og/[market]  live card image (Blink icon + link preview), re-rendered with current odds
/m/[market]       web trading page (wallet adapter or auto-funded guest wallet)
/stats            on-chain traction dashboard
```

- `src/lib/pm.ts`: shared server/browser transaction builders (create, buy, sell, claim, resolve) on top of `@pm-amm/sdk`
- `src/lib/pmHelpers.ts`: exact pm-AMM quoting (from the pm-AMM hackathon kit, MIT)
- `src/lib/server.ts`: cached reads (in-flight dedupe and stale-on-error for the rate-limited devnet RPC), faucet with treasury fallback, stats from memos
- `src/app/api/actions/m/[pda]/route.ts`: the Solana Action (spec v2.4, devnet `X-Blockchain-Ids`)
- `src/components/wallet.tsx`: one wallet abstraction: Wallet Standard wallets, or a localStorage guest wallet

## Run it

```bash
npm install
npm run dev            # http://localhost:3000
```

Optional environment variables (see `.env.example`):

| Var | Purpose |
|---|---|
| `RPC_URL` / `NEXT_PUBLIC_RPC_URL` | A devnet RPC (e.g. Helius). The public endpoint rate-limits hard. |
| `NEXT_PUBLIC_APP_URL` | Public origin used in Blink URLs (auto-detected otherwise). |
| `TREASURY_SECRET_KEY` | Base58 **devnet** key holding mUSDC + SOL. Tops up new users when the pm-AMM faucet is capped. `npx tsx scripts/treasury.ts --env` creates one. |

Scripts (devnet, never send to mainnet):

```bash
npx tsx scripts/simulate.ts                                # simulate trades on a live market with the app's builders
npx tsx scripts/check-action.ts <market> <wallet> yes 10   # POST the Action like a Blink client and simulate the tx
npx tsx scripts/e2e-devnet.ts                              # fund a wallet, create a market, buy/sell for real
```

## What was built during the hackathon

Everything in this repo. It uses the open-source `@pm-amm/sdk` (MIT) and the pm-AMM program deployed on devnet,
and `src/lib/pmHelpers.ts` is copied from the pm-AMM hackathon kit.

## Limitations and what's next

- **Resolution is by the creator** (a property of the pm-AMM's `resolve_market`). The market page shows who the
  resolver is. Next: oracle-resolved templates (Pyth/Switchboard for "SOL > $X by date"), a dispute window, and resolver reputation.
- Devnet only. The same program runs on mainnet with real USDC; going live means swapping the mint and RPC, and adding proper embedded wallets.
- Next: multi-outcome Blinks (pm-AMM groups), a Telegram/Discord bot that posts markets into chats, and creator profiles with fee earnings.
