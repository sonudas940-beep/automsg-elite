const express = require('express');
const path = require('path');
const cfg = require('./config');
const { TradeEngine } = require('./engine/tradeEngine');

const app = express();
const engine = new TradeEngine(cfg);

app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/api/status', (req, res) => res.json(engine.snapshot()));

app.post('/api/start', (req, res) => {
  engine.start();
  res.json({ ok: true });
});

app.post('/api/stop', (req, res) => {
  engine.stop();
  res.json({ ok: true });
});

app.post('/api/reset', (req, res) => {
  engine.reset();
  res.json({ ok: true });
});

app.listen(cfg.port, () => {
  console.log(`AI liquidity-sweep paper-trading bot running on port ${cfg.port}`);
  engine.start();
});
