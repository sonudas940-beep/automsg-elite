#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const cfg = require('../src/config');
const feed = require('../src/dataFeed/binanceFeed');
const { runBacktest } = require('../src/backtest/runBacktest');

function parseArgs(argv) {
  const args = { symbol: 'BTCUSDT', timeframe: cfg.timeframe, bars: 1000 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--symbol') args.symbol = argv[++i];
    else if (a === '--timeframe') args.timeframe = argv[++i];
    else if (a === '--bars') args.bars = Number(argv[++i]);
    else if (a === '--file') args.file = argv[++i];
    else if (a === '--no-trend-filter') args.noTrendFilter = true;
    else if (a === '--no-killzone') args.noKillZone = true;
  }
  return args;
}

async function loadCandles(args) {
  if (args.file) {
    const raw = JSON.parse(fs.readFileSync(path.resolve(args.file), 'utf8'));
    return raw;
  }
  const symCfg = cfg.symbols.find((s) => s.symbol === args.symbol) || { feedSymbol: args.symbol };
  const limit = Math.min(args.bars, 1000);
  if (args.bars > 1000) {
    console.warn(`Binance caps a single request at 1000 candles; fetching ${limit} instead of ${args.bars}.`);
  }
  return feed.getCandles(symCfg.feedSymbol, args.timeframe, limit);
}

function printReport(result) {
  const line = (label, value) => console.log(`${label.padEnd(24)} ${value}`);
  console.log(`\n=== Backtest report: ${result.symbol} ===`);
  line('Total trades', result.totalTrades);
  line('Wins / Losses', `${result.wins} / ${result.losses}`);
  line('Win rate', `${result.winRatePct.toFixed(1)}%`);
  line('Loss rate', `${result.lossRatePct.toFixed(1)}%`);
  line('Avg win / Avg loss', `${result.avgWin.toFixed(2)} / ${result.avgLoss.toFixed(2)}`);
  line('Profit factor', Number.isFinite(result.profitFactor) ? result.profitFactor.toFixed(2) : '∞');
  line('Expectancy / trade', result.expectancyPerTrade.toFixed(4));
  line('Start -> Final balance', `${result.startingBalance.toFixed(2)} -> ${result.finalBalance.toFixed(2)}`);
  line('Total return', `${result.totalReturnPct.toFixed(2)}%`);
  line('Max drawdown', `${result.maxDrawdownPct.toFixed(2)}%`);
  console.log('');
}

(async () => {
  const args = parseArgs(process.argv.slice(2));
  const runCfg = {
    ...cfg,
    requireTrendAlignment: args.noTrendFilter ? false : cfg.requireTrendAlignment,
    killZoneOnly: args.noKillZone ? false : cfg.killZoneOnly,
  };

  console.log(`Loading candles ${args.file ? `from ${args.file}` : `for ${args.symbol} (${args.timeframe})`}...`);
  const candles = await loadCandles(args);
  console.log(`Loaded ${candles.length} candles. Trend filter: ${runCfg.requireTrendAlignment}. Kill-zone filter: ${runCfg.killZoneOnly}.`);

  const result = runBacktest(args.symbol, candles, runCfg);
  printReport(result);
})().catch((err) => {
  console.error('Backtest failed:', err.message);
  process.exit(1);
});
