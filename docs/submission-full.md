## Prediction markets you trade inside a post

**Live app:** https://blink-markets-rho.vercel.app · **Repo:** https://github.com/EigenLayerovich/blink-markets · **On-chain traction:** https://blink-markets-rho.vercel.app/stats

Ask any yes/no question, get a link, post it on X. The link unfurls as a **Solana Blink**: a live card showing the odds, with `YES $10` / `NO $10` / custom-amount buttons. Followers trade without leaving their feed. The person who created the market earns half of every trading fee.

### The problem
The conversations that create demand for a market ("will they ship by Friday?", "will this hit 1k likes?") happen on X, Discord and in group chats. Prediction markets live on separate sites. By the time someone has opened one, connected a wallet and found the market, the moment is over. Long-tail questions never get a market at all, because nobody makes a market in a question invented two minutes ago.

### How it works
1. **Ask:** question, close time, starting odds, 50–250 mUSDC of seed liquidity. One transaction.
2. **Share:** the market link unfurls as a Blink, with a card image redrawn at the current odds on every load.
3. **Trade from the feed:** a click builds the pm-AMM swap server-side and the viewer's wallet signs it. **First-time wallets are topped up with free test mUSDC and devnet SOL automatically**, so one click is enough.
4. **Settle:** the creator resolves YES/NO after close. Winners claim 1 mUSDC per share, from the web or from the Blink.

There's a full web app too: create a market, buy and sell with exact quotes (shares, average price, payout, fee), track your position, resolve and claim. Visitors without a wallet get an **auto-funded guest wallet**, so judges can try everything in seconds.

### Why the pm-AMM
User-created social markets rule out the usual designs:
- **Order book:** a fresh market has no makers, so the Blink is dead on arrival.
- **Parimutuel:** no live price, so no odds on the card and no selling.
- **Constant-product AMM:** not designed for tokens that converge to 0 or 1. LPs get wiped out near expiry.
- **LMSR:** needs a subsidized market maker per market. That doesn't scale to thousands of user markets.

The **pm-AMM** quotes from block one, and its liquidity decays as `L₀·√(T−t)` so LP loss-versus-rebalancing stays uniform across prices and predictable over time. A creator seeding 100 mUSDC takes a bounded, predictable cost, and the 1% creator fee gives them a reason to share. Every market, trade, resolution and claim here is a pm-AMM instruction, and quotes reproduce the program's curve exactly. **Any existing pm-AMM market** can also be opened and shared as a Blink, making the app a distribution layer for the whole pm-AMM.

### Why Solana
Blinks are the only mainstream way to put a signable transaction inside an ordinary link that X, Phantom, Solflare, Backpack and dial.to render. A $5 bet in your feed only makes sense with sub-second confirmation and sub-cent fees.

### Verifiable traction
Every transaction the app builds carries a memo (`blinkmarkets|kind|side|amount|source|market|wallet`) and a 0-lamport ping to a public tracking address. `/stats` rebuilds trades, unique traders, volume, fees paid into the pm-AMM, and the Blink-vs-web split **from chain data alone**. There's no database, so anyone can check the numbers on Solscan.

### Tech
Next.js 15 + TypeScript, `@pm-amm/sdk`, Solana Actions spec v2.4 (`actions.json`, CORS, devnet `X-Blockchain-Ids`), Wallet Standard adapters plus a localStorage guest wallet, `next/og` live card images. Reads are cached with in-flight dedupe and stale-on-error to survive devnet RPC rate limits. Funding falls back from the pm-AMM faucet to an app treasury.

### Built during the hackathon
Everything in the repo was built during the hackathon. It uses the open-source pm-AMM program and SDK (MIT); `pmHelpers.ts` comes from the pm-AMM hackathon kit.

### Limitations and next steps
Devnet test money only. Markets are resolved by their creator (a pm-AMM property), and the resolver is shown on every market. Next: oracle-resolved templates (Pyth/Switchboard), a dispute window and resolver reputation, multi-outcome Blinks, a Telegram/Discord bot, and mainnet with embedded wallets.
