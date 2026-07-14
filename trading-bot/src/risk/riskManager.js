function utcDayKey(ts = Date.now()) {
  return new Date(ts).toISOString().slice(0, 10); // YYYY-MM-DD
}

class RiskManager {
  constructor(cfg, state) {
    this.cfg = cfg;
    this.state = state; // shared persisted state: { dayKey, dayStartBalance, haltedForDay }
  }

  /** Call once per engine cycle before evaluating new signals. `ts` lets a backtest roll the window using candle time instead of wall-clock time. */
  rollDailyWindow(currentBalance, ts = Date.now()) {
    const today = utcDayKey(ts);
    if (this.state.dayKey !== today) {
      this.state.dayKey = today;
      this.state.dayStartBalance = currentBalance;
      this.state.haltedForDay = false;
    }
  }

  /** Returns true if trading is currently blocked by the daily loss circuit breaker. */
  isHalted(currentBalance) {
    if (this.state.haltedForDay) return true;
    const floor = this.state.dayStartBalance * (1 - this.cfg.maxDailyLossPct / 100);
    if (currentBalance <= floor) {
      this.state.haltedForDay = true;
      return true;
    }
    return false;
  }

  canOpenNewTrade(currentBalance, openPositionsCount) {
    if (this.isHalted(currentBalance)) {
      return { allowed: false, reason: `Daily loss limit (${this.cfg.maxDailyLossPct}%) reached - halted until next UTC day` };
    }
    if (openPositionsCount >= this.cfg.maxConcurrentTrades) {
      return { allowed: false, reason: `Max concurrent trades (${this.cfg.maxConcurrentTrades}) reached` };
    }
    return { allowed: true };
  }

  /** Position size (units of the asset) so that hitting the stop-loss loses riskPerTradePct of balance. */
  positionSize(balance, entry, stopLoss) {
    const riskAmount = balance * (this.cfg.riskPerTradePct / 100);
    const stopDistance = Math.abs(entry - stopLoss);
    if (stopDistance <= 0) return 0;
    return riskAmount / stopDistance;
  }
}

module.exports = { RiskManager, utcDayKey };
