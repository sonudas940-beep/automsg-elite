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

### Confluence filters (cut low-probability sweeps)

Two more filters run on top of a raw sweep signal, both on by default
(`src/strategy/confluence.js`):

- **Trend alignment** — only take a BUY if price is above its EMA(200), only
  take a SELL if below it. Trading with the higher-timeframe trend is one of
  the most common ways real traders raise win rate on a reversal-style
  pattern.
- **Kill-zone timing** — only take signals during the London (07:00-10:00
  UTC) or New York (12:00-15:00 UTC) sessions, when liquidity and volatility
  are historically highest for FX/crypto.

Toggle with `REQUIRE_TREND_ALIGNMENT=false` / `KILL_ZONE_ONLY=false` in
`.env`, or `--no-trend-filter` / `--no-killzone` on the backtest CLI below.
Fewer signals, hopefully higher quality — verify that trade-off yourself
with the backtester rather than assuming it.

## Backtesting - measure the real win/loss ratio

There is no universal "best trader" win/loss ratio — it depends on the
market, timeframe, and period tested, and what actually decides
profitability is **expectancy**: `(win% × avg win) − (loss% × avg loss)`.
A 35%-win-rate strategy can be profitable if wins are big enough; a
70%-win-rate strategy can lose money if losses are bigger. Don't trust a
claimed ratio — measure it:

```bash
npm run backtest -- --symbol BTCUSDT --bars 1000 --timeframe 15m
npm run backtest -- --symbol XAUUSD  --bars 1000        # uses the PAXG proxy
npm run backtest -- --symbol BTCUSDT --no-trend-filter --no-killzone
```

This replays the exact live strategy bar-by-bar (no lookahead) against
historical Binance candles and prints total trades, win rate, loss rate,
profit factor, expectancy per trade, total return, and max drawdown.

Binance caps one request at 1000 candles; for longer history, fetch and
concatenate pages yourself and pass them in with `--file your-data.json`
(an array of `{openTime, open, high, low, close, volume, closeTime}`).

**This sandbox's network blocks api.binance.com**, so live backtests could
not be run here - only on your own server/VPS with normal internet access.
To still prove the backtest engine itself is correct:

```bash
node scripts/generateSyntheticCandles.js   # writes data/sample-btc-15m.json (gitignored, regenerate locally)
npm run backtest -- --file data/sample-btc-15m.json --symbol BTCUSDT
```

This makes a synthetic random-walk price series (clearly not real market
data) and backtests against it. A close-to-breakeven result there is
actually a good sign — a pattern detector shouldn't find a real edge in
pure noise. Real edge (or lack of one) only shows up against real
historical data.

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
    config.js              symbols, timeframe, risk + filter settings
    dataFeed/binanceFeed.js keyless candle fetch from Binance
    strategy/liquiditySweep.js  signal detection
    strategy/atr.js         ATR helper
    strategy/indicators.js  EMA helper
    strategy/confluence.js  trend + kill-zone filters
    risk/riskManager.js     position sizing + daily loss halt
    engine/paperBroker.js   simulated order execution
    engine/tradeEngine.js   ties feed -> strategy -> risk -> broker together
    backtest/runBacktest.js bar-by-bar historical replay + stats
    storage/store.js        JSON-file persisted state
    server.js               Express API + dashboard
  public/index.html         dashboard UI
  scripts/backtest.js               CLI: npm run backtest
  scripts/generateSyntheticCandles.js  offline demo data for the backtester
  test/liquiditySweep.test.js
```
