const https = require('https');

const BASE_HOST = 'api.binance.com';

function get(path) {
  return new Promise((resolve, reject) => {
    const req = https.get({ host: BASE_HOST, path, timeout: 10000 }, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        if (res.statusCode !== 200) {
          return reject(new Error(`Binance HTTP ${res.statusCode}: ${body.slice(0, 200)}`));
        }
        try {
          resolve(JSON.parse(body));
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on('timeout', () => req.destroy(new Error('Binance request timed out')));
    req.on('error', reject);
  });
}

/**
 * Fetches recent candles for a symbol/timeframe.
 * Returns oldest -> newest, with the LAST candle being the most recently
 * fully-closed one (Binance's current, still-forming candle is dropped so
 * the strategy never reacts to an incomplete bar).
 */
async function getCandles(feedSymbol, timeframe, limit) {
  const path = `/api/v3/klines?symbol=${encodeURIComponent(feedSymbol)}&interval=${encodeURIComponent(timeframe)}&limit=${limit + 1}`;
  const raw = await get(path);
  const candles = raw.map((k) => ({
    openTime: k[0],
    open: Number(k[1]),
    high: Number(k[2]),
    low: Number(k[3]),
    close: Number(k[4]),
    volume: Number(k[5]),
    closeTime: k[6],
  }));
  // Drop the still-forming candle (its close time is in the future).
  const now = Date.now();
  return candles.filter((c) => c.closeTime <= now);
}

module.exports = { getCandles };
