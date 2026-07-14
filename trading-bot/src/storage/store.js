const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const STATE_FILE = path.join(DATA_DIR, 'state.json');

function defaultState(cfg) {
  return {
    balance: cfg.startingBalance,
    openPositions: [], // { symbol, side, qty, entry, stopLoss, takeProfit, openedAt }
    closedTrades: [], // { symbol, side, qty, entry, exit, pnl, openedAt, closedAt, reason }
    lastSignalCandleTime: {}, // symbol -> candleTime, avoids re-signalling the same closed candle
    risk: { dayKey: null, dayStartBalance: cfg.startingBalance, haltedForDay: false },
    running: true,
    log: [], // recent human-readable events, newest first, capped
  };
}

function load(cfg) {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(STATE_FILE)) {
    const initial = defaultState(cfg);
    fs.writeFileSync(STATE_FILE, JSON.stringify(initial, null, 2));
    return initial;
  }
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch (err) {
    const initial = defaultState(cfg);
    fs.writeFileSync(STATE_FILE, JSON.stringify(initial, null, 2));
    return initial;
  }
}

function save(state) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

function addLog(state, message) {
  state.log.unshift({ time: new Date().toISOString(), message });
  if (state.log.length > 200) state.log.length = 200;
}

module.exports = { load, save, addLog, defaultState, STATE_FILE };
