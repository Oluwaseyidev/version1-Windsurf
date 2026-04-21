/**
 * routes.js
 * REST API endpoints — frontend fetches these for initial data load
 * and historical queries.
 */

const express  = require('express');
const router   = express.Router();
const Database = require('./db/database');
const BotEngine= require('./bot/engine');

// ── STATUS ────────────────────────────────────────────────────
router.get('/status', (req, res) => {
  const { state } = require('./server');
  res.json({
    ok: true,
    uptime: Math.floor((Date.now() - state.startTime) / 1000),
    exchanges: Object.keys(state.prices).length > 0 ? 'connected' : 'connecting',
    botStatus: state.botStatus,
    pairsTracked: Object.keys(state.prices).length,
    opportunitiesFound: state.opportunities.length,
    ts: Date.now()
  });
});

// ── PRICES ────────────────────────────────────────────────────
router.get('/prices', (req, res) => {
  const { state } = require('./server');
  res.json({ ok: true, data: state.prices });
});

router.get('/prices/:coin', (req, res) => {
  const { state } = require('./server');
  const coin = req.params.coin.toUpperCase();
  res.json({ ok: true, coin, data: state.prices[coin] || {} });
});

// ── OPPORTUNITIES ─────────────────────────────────────────────
router.get('/opportunities', (req, res) => {
  const { state } = require('./server');
  const { minNet = 0, limit = 50 } = req.query;
  const data = state.opportunities
    .filter(o => o.net >= parseFloat(minNet))
    .slice(0, parseInt(limit));
  res.json({ ok: true, count: data.length, data });
});

// Historical opportunities from DB
router.get('/opportunities/history', (req, res) => {
  const { coin, limit = 100, minNet = 0 } = req.query;
  const data = Database.getOpportunities({ coin, limit: parseInt(limit), minNet: parseFloat(minNet) });
  res.json({ ok: true, count: data.length, data });
});

// Spread history for chart
router.get('/opportunities/spread/:coin', (req, res) => {
  const coin  = req.params.coin.toUpperCase();
  const limit = parseInt(req.query.limit) || 50;
  const data  = Database.getSpreadHistory(coin, limit);
  res.json({ ok: true, coin, data });
});

// ── FUNDING RATES ─────────────────────────────────────────────
router.get('/funding', (req, res) => {
  const { state } = require('./server');
  const { minRate = 0, limit = 100 } = req.query;
  const data = state.fundingRates
    .filter(f => Math.abs(f.rate) >= parseFloat(minRate))
    .slice(0, parseInt(limit));
  res.json({ ok: true, count: data.length, data });
});

// ── TRADES ────────────────────────────────────────────────────
router.get('/trades', (req, res) => {
  const { limit = 100 } = req.query;
  const data = Database.getTrades({ limit: parseInt(limit) });
  res.json({ ok: true, count: data.length, data });
});

router.get('/trades/stats', (req, res) => {
  const stats = Database.getTradeStats();
  res.json({ ok: true, data: stats });
});

// ── BOT CONTROL ───────────────────────────────────────────────
router.post('/bot/start', (req, res) => {
  const { state } = require('./server');
  BotEngine.start(state);
  res.json({ ok: true, status: state.botStatus });
});

router.post('/bot/stop', (req, res) => {
  const { state } = require('./server');
  BotEngine.stop(state);
  res.json({ ok: true, status: state.botStatus });
});

router.post('/bot/config', (req, res) => {
  BotEngine.updateConfig(req.body);
  res.json({ ok: true, config: BotEngine.config });
});

router.get('/bot/status', (req, res) => {
  const { state } = require('./server');
  res.json({ ok: true, status: state.botStatus });
});

// ── PRICE HISTORY ─────────────────────────────────────────────
router.get('/price-history/:coin/:exchange', (req, res) => {
  const coin     = req.params.coin.toUpperCase();
  const exchange = req.params.exchange.toLowerCase();
  const limit    = parseInt(req.query.limit) || 100;
  const data     = Database.getPriceHistory(coin, exchange, limit);
  res.json({ ok: true, coin, exchange, data });
});

module.exports = router;
