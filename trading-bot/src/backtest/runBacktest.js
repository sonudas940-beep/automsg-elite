const { detectSignal } = require('../strategy/liquiditySweep');
const { checkConfluence } = require('../strategy/confluence');
const { RiskManager } = require('../risk/riskManager');
const { PaperBroker } = require('../engine/paperBroker');

/**
 * Bar-by-bar replay of the exact live strategy (signal detection +
 * confluence filters + risk manager + paper broker) against a historical
 * candle array, oldest -> newest. No lookahead: at bar `i` only
 * `candles[0..i]` is visible, mirroring what the live engine would have
 * seen at that point in time.
 *
 * Returns real trade-by-trade results plus win rate / loss rate /
 * profit factor / expectancy / max drawdown - the actual numbers, not a
 * promised ratio.
 */
function runBacktest(symbol, candles, cfg) {
  const state = {
    balance: cfg.startingBalance,
    openPositions: [],
    closedTrades: [],
    log: [],
    risk: { dayKey: null, dayStartBalance: cfg.startingBalance, haltedForDay: false },
  };
  const risk = new RiskManager(cfg, state.risk);
  const broker = new PaperBroker(state);

  const minBars = cfg.trendEmaPeriod + cfg.swingLookback * 2 + cfg.atrPeriod + 5;

  for (let i = minBars; i < candles.length; i++) {
    const windowStart = Math.max(0, i + 1 - cfg.candleHistory);
    const window = candles.slice(windowStart, i + 1);
    const currentCandle = candles[i];

    risk.rollDailyWindow(state.balance, currentCandle.closeTime);
    broker.manageExits(symbol, currentCandle);

    if (broker.openPositionsFor(symbol).length > 0) continue;

    const signal = detectSignal(window, cfg);
    if (!signal) continue;

    const confluence = checkConfluence(signal, window.slice(0, -1), cfg);
    if (!confluence.pass) continue;

    const gate = risk.canOpenNewTrade(state.balance, state.openPositions.length);
    if (!gate.allowed) continue;

    const qty = risk.positionSize(state.balance, signal.entry, signal.stopLoss);
    if (qty <= 0) continue;

    broker.open({
      symbol,
      side: signal.side,
      qty,
      entry: signal.entry,
      stopLoss: signal.stopLoss,
      takeProfit: signal.takeProfit,
      reason: signal.reason,
    });
  }

  return summarize(symbol, state, cfg);
}

function summarize(symbol, state, cfg) {
  const trades = [...state.closedTrades].reverse(); // chronological
  const wins = trades.filter((t) => t.pnl > 0);
  const losses = trades.filter((t) => t.pnl <= 0);
  const grossProfit = wins.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));

  let peak = cfg.startingBalance;
  let running = cfg.startingBalance;
  let maxDrawdownPct = 0;
  for (const t of trades) {
    running += t.pnl;
    peak = Math.max(peak, running);
    if (peak > 0) maxDrawdownPct = Math.max(maxDrawdownPct, ((peak - running) / peak) * 100);
  }

  const totalTrades = trades.length;
  const winRatePct = totalTrades ? (wins.length / totalTrades) * 100 : 0;
  const lossRatePct = totalTrades ? (losses.length / totalTrades) * 100 : 0;
  const avgWin = wins.length ? grossProfit / wins.length : 0;
  const avgLoss = losses.length ? grossLoss / losses.length : 0;
  const expectancy = totalTrades
    ? (winRatePct / 100) * avgWin - (lossRatePct / 100) * avgLoss
    : 0;

  return {
    symbol,
    totalTrades,
    wins: wins.length,
    losses: losses.length,
    winRatePct,
    lossRatePct,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0,
    avgWin,
    avgLoss,
    expectancyPerTrade: expectancy,
    startingBalance: cfg.startingBalance,
    finalBalance: state.balance,
    totalReturnPct: ((state.balance - cfg.startingBalance) / cfg.startingBalance) * 100,
    maxDrawdownPct,
    trades,
  };
}

module.exports = { runBacktest };
