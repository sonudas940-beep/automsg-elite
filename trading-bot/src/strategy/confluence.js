const { ema } = require('./indicators');

/** 'bullish' if the last close is above its EMA(period), 'bearish' if below, null if not enough data. */
function trendBias(candles, period) {
  const value = ema(candles, period);
  if (value == null) return null;
  const last = candles[candles.length - 1].close;
  return last > value ? 'bullish' : 'bearish';
}

/** London (07-10 UTC) and New York (12-15 UTC) sessions - historically where FX/crypto liquidity and volatility concentrate. */
function isInKillZone(timestampMs, killZoneHoursUTC) {
  const hour = new Date(timestampMs).getUTCHours();
  return killZoneHoursUTC.some(([start, end]) => hour >= start && hour < end);
}

/**
 * Extra confluence checks applied on top of a raw liquidity-sweep signal
 * to cut lower-probability setups. `candlesExcludingSignal` should be the
 * window used to detect the signal, minus the signal candle itself, so
 * the trend read isn't biased by the very candle it's judging.
 */
function checkConfluence(signal, candlesExcludingSignal, cfg) {
  if (cfg.requireTrendAlignment) {
    const bias = trendBias(candlesExcludingSignal, cfg.trendEmaPeriod);
    if (bias) {
      if (signal.side === 'BUY' && bias !== 'bullish') {
        return { pass: false, reason: `against higher-timeframe trend (below EMA${cfg.trendEmaPeriod})` };
      }
      if (signal.side === 'SELL' && bias !== 'bearish') {
        return { pass: false, reason: `against higher-timeframe trend (above EMA${cfg.trendEmaPeriod})` };
      }
    }
  }
  if (cfg.killZoneOnly && !isInKillZone(signal.candleTime, cfg.killZoneHoursUTC)) {
    return { pass: false, reason: 'outside London/New York liquidity session' };
  }
  return { pass: true };
}

module.exports = { trendBias, isInKillZone, checkConfluence };
