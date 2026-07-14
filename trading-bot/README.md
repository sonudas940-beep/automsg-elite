# AI Liquidity-Sweep Bot (Paper Trading)

A 24/7 bot that watches BTC, gold (XAU/USD, via a proxy — see below) and ETH,
looks for an ICT/Smart-Money-Concept **liquidity sweep** pattern, and trades
it automatically against a **simulated** account with fixed risk rules. It
does not touch real money or place real exchange orders — see
[Going live](#going-live-real-money) for what that would take.

## Important — read this first

- **No strategy guarantees profit.** "Grow and protect the balance" is the
  goal of the risk rules below (position sizing + stop-losses + a daily loss
  circuit breaker), not something any algorithm can promise. Expect losing
  streaks; judge the strategy over weeks of paper trading, not a few trades.
- This ships in **paper trading mode only**. Balances, positions, and P/L
  are all simulated in `data/state.json`.
- It needs to run continuously (a VPS, a small cloud box, `pm2`, `systemd`,
  Docker, etc.) — it does not run 24/7 by itself if you only start it on
  your laptop and close the lid.

## Strategy: liquidity sweep (ICT-style)

1. Find recent **swing highs/lows** (fractals: a bar more extreme than the
   `N` bars on either side of it — these are where stop-losses cluster).
2. On the most recently **closed** candle, check for a sweep:
   - Price wicks *above* the last swing high but **closes back below it**
     and closes red → buy-side liquidity was raided → **SELL**.
   - Price wicks *below* the last swing low but **closes back above it**
     and closes green → sell-side liquidity was raided → **BUY**.
3. Stop-loss sits just beyond the sweep wick (buffered by 0.1×ATR so normal
   noise doesn't clip it). Take-profit is a configurable reward:risk
   multiple of the stop distance (default 2:1).

See `src/strategy/liquiditySweep.js`. `test/liquiditySweep.test.js` proves
the logic against constructed candle series (no network needed):
`npm test`.

## Risk management

Configured in `.env` (copy `.env.example`):

- `RISK_PER_TRADE_PCT` — % of current balance risked per trade (position
  size is derived from this and the stop distance).
- `RISK_REWARD_RATIO` — take-profit distance as a multiple of the stop.
- `MAX_DAILY_LOSS_PCT` — if the account drawdown from today's opening
  balance hits this, the bot stops opening new trades until the next UTC
  day (existing open positions still get managed to their stop/target).
- `MAX_CONCURRENT_TRADES` — caps how many positions can be open at once.
- Only one open position per symbol at a time.

## Data feed

Candles come from Binance's public REST API (no API key needed):
`BTCUSDT` and `ETHUSDT` directly. **`XAUUSD` has no free, keyless spot-forex
feed**, so it's tracked via `PAXGUSDT` — a token pegged 1:1 to a troy ounce
of gold — as a close proxy until a real forex/gold data source or broker is
wired in. Edit `src/config.js` to change the symbol list.

## Running it

```bash
cd trading-bot
npm install
cp .env.example .env    # adjust risk settings if you want
npm start                # dashboard at http://localhost:4000
npm test                 # strategy unit tests (no network)
```

The engine starts polling automatically on boot. Use the dashboard's
Start/Stop/Reset buttons, or `POST /api/start`, `/api/stop`, `/api/reset`.

## Going live (real money)

Not implemented here on purpose — you asked to start with paper trading,
and connecting real funds needs decisions only you can make (which broker,
API keys, leverage limits, withdrawal safety). When you're ready:

1. Pick a broker/exchange with an API (e.g. Binance/Bybit for BTC spot or
   futures; a broker like OANDA, Deriv, or an MT5-compatible broker for
   XAUUSD).
2. Implement a new class with the same interface as `PaperBroker`
   (`open()`, `manageExits()`, `equity()`) that calls the broker's real
   order endpoints instead of just mutating `state`.
3. Swap `PaperBroker` for it in `src/engine/tradeEngine.js`.
4. Store API keys in `.env` (never commit them), start with the broker's
   demo/testnet account before real funds, and keep the same risk-manager
   limits — they're what actually protects the balance.

## Files

```
trading-bot/
  src/
    config.js              symbols, timeframe, risk settings
    dataFeed/binanceFeed.js keyless candle fetch from Binance
    strategy/liquiditySweep.js  signal detection
    strategy/atr.js         ATR helper
    risk/riskManager.js     position sizing + daily loss halt
    engine/paperBroker.js   simulated order execution
    engine/tradeEngine.js   ties feed -> strategy -> risk -> broker together
    storage/store.js        JSON-file persisted state
    server.js               Express API + dashboard
  public/index.html         dashboard UI
  test/liquiditySweep.test.js
```
