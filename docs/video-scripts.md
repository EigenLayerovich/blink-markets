# Video scripts

Record with Loom or OBS at 1080p, browser zoom 110–125%, and upload to YouTube as **Unlisted**.
Prepare beforehand: one market created from your wallet and shared, Phantom or Solflare set to **devnet** with the
Blink setting on, and a second browser profile (guest wallet) to show the zero-setup path.

---

## 1. Pitch video (about 2 min)

**[0:00–0:15] Hook. Screen: an X post with the live Blink card.**
> "This is a prediction market, and it lives inside a tweet. You can trade it right here, without leaving your feed.
> I'm [name], and this is Blink Markets."

**[0:15–0:35] Problem. Screen: the home page.**
> "The conversations that create demand for markets happen on X, Discord and in group chats: 'will they ship by Friday?',
> 'will this hit a thousand likes?'. The markets live on separate sites. By the time you've opened one, connected a wallet
> and found the market, the moment is gone. And nobody makes a market in a question invented two minutes ago."

**[0:35–1:15] Demo. Screen: create, then share, then trade.**
> "Here's the whole loop. I type a question, pick when it closes and the starting odds, seed 100 test dollars of liquidity,
> and that's one transaction." *(create)*
> "I get a link. Posted on X, it becomes a Blink: live odds and YES/NO buttons." *(Post on X, or Preview Blink)*
> "Someone sees it, taps 'YES ten dollars', signs once in their wallet, and they're in." *(trade from the Blink)*
> "First-time wallet with no funds? We top it up automatically, so one tap is enough."
> "No wallet at all? The web page gives you a guest wallet and you're trading in seconds." *(second profile)*

**[1:15–1:40] Why the pm-AMM, and why Solana. Screen: the market page and the "Why" section.**
> "This only works with the pm-AMM. An order book has no makers on a brand-new market, and a parimutuel pool has no live price.
> The pm-AMM quotes from block one and was built for outcome tokens, so a creator's liquidity
> loses value at a predictable rate instead of being wiped out at expiry. Creators earn half the trading fees, which
> gives them a reason to share.
> And it's Solana because Blinks put a signable transaction inside any link, and a five-dollar bet only makes sense
> with sub-second, sub-cent transactions."

**[1:40–2:00] Traction and close. Screen: /stats.**
> "Every number on this page is read from the chain, not a database: [N] trades from [M] wallets, [K]% of them straight
> from Blinks. Blink Markets: prediction markets for every conversation. Try it at [URL]."

---

## 2. Technical video (about 3 min)

**[0:00–0:20] Overview. Screen: the README architecture diagram.**
> "Next.js and TypeScript on top of the pm-AMM SDK. There are three pieces: a Solana Action, a web app, and an on-chain
> stats page. Everything runs on devnet against the deployed pm-AMM program."

**[0:20–1:10] The Action. Screen: `src/app/api/actions/m/[pda]/route.ts`, then `actions.json`.**
> "`actions.json` maps any `/m/<market>` URL to the Action API, so a plain market link unfurls as a Blink.
> GET reads the market account, computes the live price and returns the card: title, live odds, quick-buy buttons and a
> parameterised custom amount. The icon comes from `/api/og`, a next/og image redrawn with the current odds.
> POST takes the viewer's account. If they lack test mUSDC or SOL, we fund them: the pm-AMM faucet first, then our own
> treasury for whatever is still missing. Then we build the transaction: a compute budget, idempotent token accounts for
> the trader, the DAO and the creator fee recipient, the pm-AMM swap with a slippage-bounded minimum output, and a memo.
> It goes back unsigned for the wallet to sign."

**[1:10–1:50] Quoting and the builders. Screen: `src/lib/pm.ts`, `src/lib/pmHelpers.ts`.**
> "The same builders serve the Action and the web UI. Quotes reproduce the program's math exactly: reserves are
> rescaled to now, because liquidity decays as L-zero times the square root of time remaining, and the 2% fee is applied
> on the USDC leg. That's why minimum outputs don't fail with slippage errors on markets that haven't traded for a while.
> We validated every builder by simulating against live devnet markets before sending anything."

**[1:50–2:30] Wallets and resilience. Screen: `src/components/wallet.tsx`, `src/lib/server.ts`.**
> "One wallet abstraction: Wallet Standard wallets like Phantom, Solflare and Backpack, or a guest wallet in localStorage
> that's auto-funded and signs without popups. The public devnet RPC rate-limits hard, so server reads share in-flight
> requests and fall back to the last good value instead of breaking a Blink."

**[2:30–3:00] Verifiable traction. Screen: `/stats`, then the tracker address on Solscan.**
> "Every app transaction carries a memo with the kind, side, amount, source, market and wallet, plus a zero-lamport ping
> to a public tracking address. The stats page rebuilds trades, unique traders, volume, fees and the Blink share from
> getSignaturesForAddress alone. There's no database, so judges can verify it on Solscan.
> Next: oracle-resolved templates, multi-outcome Blinks, and mainnet."
