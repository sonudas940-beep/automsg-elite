require('dotenv').config();

// Symbols to trade. `feedSymbol` is the actual Binance ticker used for
// candle data. XAUUSD has no free keyless spot-forex feed, so we track
// PAXGUSDT (a token backed 1:1 by a troy ounce of gold) as a close proxy
// until a real broker/forex feed is wired in (see README "Going live").
const SYMBOLS = [
  { symbol: 'BTCUSDT', label: 'BTC/USDT', feedSymbol: 'BTCUSDT' },
  { symbol: 'XAUUSD', label: 'XAU/USD (Gold, via PAXG proxy)', feedSymbol: 'PAXGUSDT' },
  { symbol: 'ETHUSDT', label: 'ETH/USDT', feedSymbol: 'ETHUSDT' },
];

module.exports = {
  port: Number(process.env.PORT) || 4000,
  symbols: SYMBOLS,
  timeframe: process.env.TIMEFRAME || '15m',
  pollIntervalMs: Number(process.env.POLL_INTERVAL_MS) || 30000,
  candleHistory: 200,
  swingLookback: 3,
  atrPeriod: 14,
  startingBalance: Number(process.env.STARTING_BALANCE) || 10000,
  riskPerTradePct: Number(process.env.RISK_PER_TRADE_PCT) || 1,
  riskRewardRatio: Number(process.env.RISK_REWARD_RATIO) || 2,
  maxDailyLossPct: Number(process.env.MAX_DAILY_LOSS_PCT) || 5,
  maxConcurrentTrades: Number(process.env.MAX_CONCURRENT_TRADES) || 3,
};
