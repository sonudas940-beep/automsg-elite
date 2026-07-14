const { addLog } = require('../storage/store');

/**
 * Simulated ("paper") broker. No real money or exchange orders involved -
 * it just tracks a virtual balance and virtual positions in `state`, using
 * candle highs/lows to decide when a stop-loss or take-profit would have
 * been hit. This is the only executor wired up right now; see README for
 * what it takes to plug in a real broker later.
 */
class PaperBroker {
  constructor(state) {
    this.state = state;
  }

  openPositionsFor(symbol) {
    return this.state.openPositions.filter((p) => p.symbol === symbol);
  }

  open({ symbol, side, qty, entry, stopLoss, takeProfit, reason }) {
    const position = {
      id: `${symbol}-${Date.now()}`,
      symbol,
      side,
      qty,
      entry,
      stopLoss,
      takeProfit,
      reason,
      openedAt: new Date().toISOString(),
    };
    this.state.openPositions.push(position);
    addLog(
      this.state,
      `OPEN ${side} ${symbol} qty=${qty.toFixed(6)} entry=${entry.toFixed(2)} SL=${stopLoss.toFixed(2)} TP=${takeProfit.toFixed(2)} (${reason})`
    );
    return position;
  }

  closePosition(position, exitPrice, exitReason) {
    const pnl =
      position.side === 'BUY'
        ? (exitPrice - position.entry) * position.qty
        : (position.entry - exitPrice) * position.qty;
    this.state.balance += pnl;
    this.state.openPositions = this.state.openPositions.filter((p) => p.id !== position.id);
    this.state.closedTrades.unshift({
      ...position,
      exit: exitPrice,
      pnl,
      closedAt: new Date().toISOString(),
      exitReason,
    });
    if (this.state.closedTrades.length > 500) this.state.closedTrades.length = 500;
    addLog(
      this.state,
      `CLOSE ${position.side} ${position.symbol} @ ${exitPrice.toFixed(2)} pnl=${pnl.toFixed(2)} (${exitReason}) balance=${this.state.balance.toFixed(2)}`
    );
    return pnl;
  }

  /**
   * Checks the latest closed candle against each open position for `symbol`.
   * If both the stop and target fall inside the candle's range, the stop
   * is assumed to hit first (conservative worst-case assumption).
   */
  manageExits(symbol, candle) {
    for (const position of this.openPositionsFor(symbol)) {
      const hitStop = position.side === 'BUY' ? candle.low <= position.stopLoss : candle.high >= position.stopLoss;
      const hitTarget = position.side === 'BUY' ? candle.high >= position.takeProfit : candle.low <= position.takeProfit;
      if (hitStop) {
        this.closePosition(position, position.stopLoss, 'stop-loss');
      } else if (hitTarget) {
        this.closePosition(position, position.takeProfit, 'take-profit');
      }
    }
  }

  equity(latestPrices) {
    let unrealized = 0;
    for (const p of this.state.openPositions) {
      const price = latestPrices[p.symbol];
      if (price == null) continue;
      unrealized += p.side === 'BUY' ? (price - p.entry) * p.qty : (p.entry - price) * p.qty;
    }
    return this.state.balance + unrealized;
  }
}

module.exports = { PaperBroker };
