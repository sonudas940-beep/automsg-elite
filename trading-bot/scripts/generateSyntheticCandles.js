#!/usr/bin/env node
/**
 * Generates a synthetic 15m OHLCV series purely so the backtester can be
 * exercised offline (this sandbox's network blocks api.binance.com).
 * This is NOT real market data and any win/loss ratio measured against it
 * says nothing about real trading performance - it only proves the
 * backtest pipeline computes correct stats. Run against real historical
 * data (`npm run backtest`, no --file) once you have network access.
 */
const fs = require('fs');
const path = require('path');

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rand) {
  const u1 = Math.max(rand(), 1e-9);
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function generate({ bars = 4000, startPrice = 65000, timeframeMs = 15 * 60 * 1000, seed = 42 }) {
  const rand = mulberry32(seed);
  const candles = [];
  let price = startPrice;
  let vol = 0.004; // baseline per-bar volatility (~0.4%)
  let time = Date.now() - bars * timeframeMs;

  for (let i = 0; i < bars; i++) {
    // Slowly mean-reverting volatility regime with occasional spikes -
    // gives the series calm stretches and volatile stretches like real
    // markets, instead of uniform noise.
    vol += (0.004 - vol) * 0.02 + gaussian(rand) * 0.0006;
    vol = Math.min(Math.max(vol, 0.0015), 0.02);

    const open = price;
    const move = gaussian(rand) * vol * open;
    const close = Math.max(0.01, open + move);
    const wickUp = Math.abs(gaussian(rand)) * vol * open * 0.6;
    const wickDown = Math.abs(gaussian(rand)) * vol * open * 0.6;
    const high = Math.max(open, close) + wickUp;
    const low = Math.max(0.01, Math.min(open, close) - wickDown);

    candles.push({
      openTime: time,
      open,
      high,
      low,
      close,
      volume: Math.abs(gaussian(rand)) * 10 + 1,
      closeTime: time + timeframeMs - 1,
    });

    price = close;
    time += timeframeMs;
  }
  return candles;
}

const outFile = path.join(__dirname, '..', 'data', 'sample-btc-15m.json');
const candles = generate({});
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(candles));
console.log(`Wrote ${candles.length} synthetic candles to ${outFile}`);
