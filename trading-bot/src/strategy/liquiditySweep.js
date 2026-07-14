const { atr } = require('./atr');

/**
 * Fractal swing points: a bar whose high (or low) is the most extreme
 * within `lookback` bars on either side. Classic ICT/Smart-Money-Concept
 * "liquidity pool" markers - stops tend to cluster just beyond these.
 */
function findSwings(candles, lookback) {
  const swingHighs = [];
  const swingLows = [];
  for (let i = lookback; i < candles.length - lookback; i++) {
    const c = candles[i];
    let isHigh = true;
    let isLow = true;
    for (let j = i - lookback; j <= i + lookback; j++) {
      if (j === i) continue;
      if (candles[j].high >= c.high) isHigh = false;
      if (candles[j].low <= c.low) isLow = false;
    }
    if (isHigh) swingHighs.push({ index: i, price: c.high });
    if (isLow) swingLows.push({ index: i, price: c.low });
  }
  return { swingHighs, swingLows };
}

/**
 * Detects a liquidity sweep on the most recently CLOSED candle:
 *  - Bearish: price wicks above the last swing high (buy-side stops swept)
 *    then closes back below it and below its own open (rejection) -> SELL.
 *  - Bullish: mirror image on a swing low -> BUY.
 *
 * Stop-loss sits just beyond the swept wick (buffered by a fraction of
 * ATR so normal noise doesn't clip it); take-profit is placed at a fixed
 * reward:risk multiple of the stop distance.
 *
 * `candles` must be oldest -> newest with the LAST entry being the fully
 * closed signal candle (the swing search excludes it to avoid using a bar
 * to confirm its own signal).
 */
function detectSignal(candles, cfg) {
  const { swingLookback, atrPeriod, riskRewardRatio } = cfg;
  if (candles.length < swingLookback * 2 + atrPeriod + 2) return null;

  const signalCandle = candles[candles.length - 1];
  const history = candles.slice(0, -1);
  const { swingHighs, swingLows } = findSwings(history, swingLookback);
  const lastSwingHigh = swingHighs[swingHighs.length - 1];
  const lastSwingLow = swingLows[swingLows.length - 1];

  const currentAtr = atr(history, atrPeriod);
  if (!currentAtr) return null;
  const buffer = currentAtr * 0.1;

  const isBearishCandle = signalCandle.close < signalCandle.open;
  const isBullishCandle = signalCandle.close > signalCandle.open;

  if (
    lastSwingHigh &&
    signalCandle.high > lastSwingHigh.price &&
    signalCandle.close < lastSwingHigh.price &&
    isBearishCandle
  ) {
    const entry = signalCandle.close;
    const stopLoss = signalCandle.high + buffer;
    const riskDistance = stopLoss - entry;
    if (riskDistance <= 0) return null;
    const takeProfit = entry - riskDistance * riskRewardRatio;
    return {
      side: 'SELL',
      entry,
      stopLoss,
      takeProfit,
      sweptLevel: lastSwingHigh.price,
      reason: 'Bearish liquidity sweep of prior swing high (buy-side stops raided)',
      candleTime: signalCandle.closeTime,
    };
  }

  if (
    lastSwingLow &&
    signalCandle.low < lastSwingLow.price &&
    signalCandle.close > lastSwingLow.price &&
    isBullishCandle
  ) {
    const entry = signalCandle.close;
    const stopLoss = signalCandle.low - buffer;
    const riskDistance = entry - stopLoss;
    if (riskDistance <= 0) return null;
    const takeProfit = entry + riskDistance * riskRewardRatio;
    return {
      side: 'BUY',
      entry,
      stopLoss,
      takeProfit,
      sweptLevel: lastSwingLow.price,
      reason: 'Bullish liquidity sweep of prior swing low (sell-side stops raided)',
      candleTime: signalCandle.closeTime,
    };
  }

  return null;
}

module.exports = { detectSignal, findSwings };
