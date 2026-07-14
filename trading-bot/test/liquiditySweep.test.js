const assert = require('assert');
const { detectSignal } = require('../src/strategy/liquiditySweep');

const cfg = { swingLookback: 3, atrPeriod: 14, riskRewardRatio: 2 };

function candle(o, h, l, c, i) {
  return { open: o, high: h, low: l, close: c, closeTime: 1000 + i, openTime: 900 + i };
}

/**
 * Builds a calm ranging series (for ATR context) with ONE forced swing
 * extreme placed near the end (index 36) - close enough to the signal
 * candle that `detectSignal` picks it as the *most recent* swing, which
 * is the one it actually checks for a sweep.
 */
function buildSeries(forcedExtreme, sweepCandle) {
  const candles = [];
  let toggle = true;
  const mid = 90;
  for (let i = 0; i < 40; i++) {
    const wobble = (i % 5) - 2; // small oscillation so ATR is nonzero
    const o = mid + wobble;
    const c = toggle ? o + 0.5 : o - 0.5;
    const h = Math.max(o, c) + 0.6;
    const l = Math.min(o, c) - 0.6;
    candles.push(candle(o, h, l, c, i));
    toggle = !toggle;
  }
  candles[36] = forcedExtreme(36);
  candles.push(sweepCandle(candles.length));
  return candles;
}

// Case 1: bearish sweep - wick pokes above the swing high, closes back below it and red.
{
  const series = buildSeries(
    (i) => candle(99, 100, 98, 98.5, i), // swing high = 100
    (i) => candle(97, 101.5, 96.5, 96, i) // wicks above 100, closes back below it, red
  );
  const signal = detectSignal(series, cfg);
  assert.ok(signal, 'expected a SELL signal on bearish liquidity sweep');
  assert.strictEqual(signal.side, 'SELL');
  assert.ok(signal.stopLoss > signal.entry, 'stop should sit above entry for a SELL');
  assert.ok(signal.takeProfit < signal.entry, 'target should sit below entry for a SELL');
  console.log('PASS: bearish liquidity sweep -> SELL signal', signal);
}

// Case 2: bullish sweep - wick pokes below the swing low, closes back above it and green.
{
  const series = buildSeries(
    (i) => candle(81, 82, 80, 81.5, i), // swing low = 80
    (i) => candle(83, 83.5, 78.5, 84, i) // wicks below 80, closes back above it, green
  );
  const signal = detectSignal(series, cfg);
  assert.ok(signal, 'expected a BUY signal on bullish liquidity sweep');
  assert.strictEqual(signal.side, 'BUY');
  assert.ok(signal.stopLoss < signal.entry, 'stop should sit below entry for a BUY');
  assert.ok(signal.takeProfit > signal.entry, 'target should sit above entry for a BUY');
  console.log('PASS: bullish liquidity sweep -> BUY signal', signal);
}

// Case 3: no sweep (candle stays inside the range) -> no signal.
{
  const series = buildSeries(
    (i) => candle(99, 100, 98, 98.5, i),
    (i) => candle(90, 91, 89, 90.5, i)
  );
  const signal = detectSignal(series, cfg);
  assert.strictEqual(signal, null, 'expected no signal when price stays inside the range');
  console.log('PASS: no sweep -> no signal');
}

console.log('\nAll liquiditySweep tests passed.');
