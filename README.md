# Tradeboard ($BOARD)

A buy/sell router for any coin launched on Montra on **Elysium mainnet** (chain 99901) that keeps an on-chain record of
every trade made through it: HYPE in and out, tokens bought and sold, and profit or loss at average cost. Every coin
gets a leaderboard of its traders built from those records, and the coin's creator earns half of each trade fee.

| Folder | What's in it |
|---|---|
| `contracts/` | Foundry: `Tradeboard`, `BoardFeeVault`, tests (incl. a fuzz test on the record and a fork test on $ROOM), deploy and verify scripts |
| `web/` | Next.js site: trade box with live quotes, each coin's leaderboard (realized plus open at the pool price), your record across coins, coins traded here, creator fee claims, docs |
| `brand/` | Token image, X profile picture and banner |

## The contract

- **Trading.** `buy(coin, minOut, deadline)` (payable) and `sell(coin, amount, minOut, deadline)` (approve first) swap in
  the coin's own Montra pool (Uniswap v4, HYPE as currency0) with a slippage floor and a deadline. Tokens and HYPE go
  straight to the trader. `quoteBuy` / `quoteSell` always revert with `QuoteResult(amountOut)`; call them with eth_call.
- **The record.** `positionOf(coin, trader)` holds `spent`, `received`, `bought`, `sold`, `held`, `cost`, `realized`,
  `trades`, `lastTrade`. A buy adds the HYPE paid (fee included) to `cost` and the tokens to `held`. A sell books
  `realized += proceeds − cost × sold / held` (average cost) on the part covered by `held`.
- **Tokens from elsewhere don't count.** If a wallet sells more than it bought here, only the part bought here is scored,
  and only that share of the HYPE out counts. A wallet that never bought here books nothing, so outside tokens can't
  fake a result.
- **Reading.** `board(coin, start, limit)`, `traderCount`, `portfolio(trader)`, `coins(start, limit)` (with volume and
  trader counts), `coinCount`, `volume`, `totalVolume`, `tradeCount`; event `Traded(trader, coin, buy, hype, tokens, fee, realized)`.
- **Fees.** `feeBps` (0.3%, capped at 1%) of each trade's HYPE: `creatorShareBps` (50%, never below 50%) is credited to
  the coin's `creator()` and the rest goes to the fee vault. Creators collect with `claim(creator)`, which anyone can
  trigger and which always pays the creator.
- **Owner:** can change only the fee and the creator's share, within those limits.

The site ranks each coin's traders by result: realized profit plus open tokens valued at the pool's spot price (read
from the PoolManager with `extsload`), minus their cost. The spot value is not what a large sell would get, and the site
says so.

## Tests

```bash
cd contracts && npm install && forge test        # 6 tests incl. a fuzz test: realized, held and cost always add up
ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract TradeboardFork -vv   # real $ROOM
cd ../web && npm install && npm run typecheck && npm run build
```

On the fork, an early wallet bought $ROOM for 0.5 HYPE, a later one bought 3 HYPE, and the early wallet sold everything:
its booked profit matched the HYPE out minus the 0.5 HYPE cost exactly, and the creator was credited its fee share.

The site was also tested end to end on a fork with $ROOM, using browser wallets:
- one wallet bought 1 HYPE, a second bought 5 HYPE, and the first sold everything for 1.153 HYPE: the leaderboard showed
  +0.1533 HYPE realized, closed, ranked first, with the second wallet's open tokens valued at the pool price;
- the second wallet sold half and its result went negative, as the price had fallen back;
- $ROOM's creator received 1M $ROOM from elsewhere and sold it through Tradeboard: it appeared with 0 HYPE booked, not a
  profit;
- the creator collected 0.0143 HYPE, exactly half of 0.3% of the 9.55 HYPE traded; the vault held the other half and the
  contract was left empty;
- no page errors, and no horizontal overflow on a phone.

## Launch runbook

1. **Deploy** from a fresh wallet: `forge script script/Deploy.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz --broadcast --account <keystore>`.
   Optional env: `OWNER`, `TREASURY`, `FEE_BPS`, `CREATOR_SHARE_BPS`, `POOL_MANAGER`, `MONTRA_HOOK`, `POOL_FEE`, `TICK_SPACING`.
2. **Verify**: `OWNER=0x… ./script/verify.sh <vault> <tradeboard>`.
3. **Fill in `web/src/config/site.ts`** (`tradeboard`, `feeVault`, `deployBlock`) and put the site on Vercel (root `web`).
4. **Before launching $BOARD**: `python3 tools/launch-check.py bots` from the Flip repo; afterwards its `report` command.
5. **After $BOARD launches**: set `addresses.token`.
