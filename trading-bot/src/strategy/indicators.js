/** Exponential moving average of closes, seeded with a simple average over the first `period` bars. */
function ema(candles, period) {
  if (candles.length < period) return null;
  const k = 2 / (period + 1);
  let value = candles.slice(0, period).reduce((sum, c) => sum + c.close, 0) / period;
  for (let i = period; i < candles.length; i++) {
    value = candles[i].close * k + value * (1 - k);
  }
  return value;
}

module.exports = { ema };
