const feed = require('../dataFeed/binanceFeed');
const { detectSignal } = require('../strategy/liquiditySweep');
const { checkConfluence } = require('../strategy/confluence');
const { RiskManager } = require('../risk/riskManager');
const { PaperBroker } = require('./paperBroker');
const store = require('../storage/store');

class TradeEngine {
  constructor(cfg) {
    this.cfg = cfg;
    this.state = store.load(cfg);
    this.risk = new RiskManager(cfg, this.state.risk);
    this.broker = new PaperBroker(this.state);
    this.latestPrices = {};
    this.timer = null;
  }

  start() {
    if (this.timer) return;
    this.state.running = true;
    store.save(this.state);
    this.timer = setInterval(() => this.cycle().catch((err) => this.logError(err)), this.cfg.pollIntervalMs);
    this.cycle().catch((err) => this.logError(err));
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.state.running = false;
    store.save(this.state);
  }

  logError(err) {
    store.addLog(this.state, `ERROR: ${err.message}`);
    store.save(this.state);
  }

  async cycle() {
    this.risk.rollDailyWindow(this.state.balance);

    for (const symCfg of this.cfg.symbols) {
      try {
        await this.processSymbol(symCfg);
      } catch (err) {
        store.addLog(this.state, `ERROR ${symCfg.symbol}: ${err.message}`);
      }
    }

    store.save(this.state);
  }

  async processSymbol(symCfg) {
    const candles = await feed.getCandles(symCfg.feedSymbol, this.cfg.timeframe, this.cfg.candleHistory);
    if (candles.length === 0) return;
    const latestCandle = candles[candles.length - 1];
    this.latestPrices[symCfg.symbol] = latestCandle.close;

    // Manage any open position on this symbol first (stop/target checks).
    this.broker.manageExits(symCfg.symbol, latestCandle);

    // Don't open a second position on a symbol that already has one open.
    if (this.broker.openPositionsFor(symCfg.symbol).length > 0) return;

    // Avoid re-signalling on a candle we've already acted on (or skipped).
    if (this.state.lastSignalCandleTime[symCfg.symbol] === latestCandle.closeTime) return;
    this.state.lastSignalCandleTime[symCfg.symbol] = latestCandle.closeTime;

    const signal = detectSignal(candles, this.cfg);
    if (!signal) return;

    const confluence = checkConfluence(signal, candles.slice(0, -1), this.cfg);
    if (!confluence.pass) {
      store.addLog(this.state, `SKIP ${symCfg.symbol} signal (${signal.side}): ${confluence.reason}`);
      return;
    }

    const gate = this.risk.canOpenNewTrade(this.state.balance, this.state.openPositions.length);
    if (!gate.allowed) {
      store.addLog(this.state, `SKIP ${symCfg.symbol} signal (${signal.side}): ${gate.reason}`);
      return;
    }

    const qty = this.risk.positionSize(this.state.balance, signal.entry, signal.stopLoss);
    if (qty <= 0) return;

    this.broker.open({
      symbol: symCfg.symbol,
      side: signal.side,
      qty,
      entry: signal.entry,
      stopLoss: signal.stopLoss,
      takeProfit: signal.takeProfit,
      reason: signal.reason,
    });
  }

  snapshot() {
    return {
      running: this.state.running,
      balance: this.state.balance,
      equity: this.broker.equity(this.latestPrices),
      openPositions: this.state.openPositions,
      closedTrades: this.state.closedTrades.slice(0, 100),
      log: this.state.log.slice(0, 100),
      risk: this.state.risk,
      symbols: this.cfg.symbols,
      config: {
        timeframe: this.cfg.timeframe,
        riskPerTradePct: this.cfg.riskPerTradePct,
        riskRewardRatio: this.cfg.riskRewardRatio,
        maxDailyLossPct: this.cfg.maxDailyLossPct,
        maxConcurrentTrades: this.cfg.maxConcurrentTrades,
      },
    };
  }

  reset() {
    this.stop();
    this.state = store.defaultState(this.cfg);
    store.save(this.state);
    this.risk = new RiskManager(this.cfg, this.state.risk);
    this.broker = new PaperBroker(this.state);
    this.latestPrices = {};
  }
}

module.exports = { TradeEngine };
