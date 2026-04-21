/**
 * Database.js
 * SQLite database using better-sqlite3 (synchronous, fast, no setup needed)
 * Stores: opportunities, trades, price history, alerts
 */

const Database = require('better-sqlite3');
const path     = require('path');
const chalk    = require('chalk');

const DB_PATH  = path.join(__dirname, '../data/arbiscan.db');

let db;

function init() {
  // Ensure data directory exists
  const fs = require('fs');
  const dataDir = path.join(__dirname, '../data');
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

  db = new Database(DB_PATH);

  // Enable WAL mode for better performance
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');

  createTables();
  console.log(chalk.green(`[DB] Database ready: ${DB_PATH}`));
}

function createTables() {
  db.exec(`
    -- All detected arbitrage opportunities
    CREATE TABLE IF NOT EXISTS opportunities (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      ts          INTEGER NOT NULL,
      coin        TEXT NOT NULL,
      buy_ex      TEXT NOT NULL,
      sell_ex     TEXT NOT NULL,
      buy_px      REAL NOT NULL,
      sell_px     REAL NOT NULL,
      gross       REAL NOT NULL,
      net         REAL NOT NULL,
      ai_score    INTEGER,
      min_vol     REAL,
      mc_cat      TEXT
    );

    -- All executed or logged trades
    CREATE TABLE IF NOT EXISTS trades (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      ts              TEXT NOT NULL,
      coin            TEXT NOT NULL,
      buy_exchange    TEXT NOT NULL,
      sell_exchange   TEXT NOT NULL,
      buy_px          REAL NOT NULL,
      sell_px         REAL NOT NULL,
      gross           REAL NOT NULL,
      net             REAL NOT NULL,
      capital         REAL NOT NULL,
      estimated_profit REAL NOT NULL,
      actual_profit   REAL,
      ai_score        INTEGER,
      mode            TEXT NOT NULL,
      status          TEXT NOT NULL,
      buy_order_id    TEXT,
      sell_order_id   TEXT,
      error           TEXT,
      note            TEXT
    );

    -- Price snapshots for spread history
    CREATE TABLE IF NOT EXISTS price_snapshots (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      ts        INTEGER NOT NULL,
      coin      TEXT NOT NULL,
      exchange  TEXT NOT NULL,
      price     REAL NOT NULL,
      vol       REAL
    );

    -- Alert log
    CREATE TABLE IF NOT EXISTS alerts (
      id      INTEGER PRIMARY KEY AUTOINCREMENT,
      ts      INTEGER NOT NULL,
      coin    TEXT NOT NULL,
      net     REAL NOT NULL,
      channel TEXT NOT NULL,
      sent    INTEGER DEFAULT 0
    );

    -- Indexes for fast queries
    CREATE INDEX IF NOT EXISTS idx_opps_ts   ON opportunities(ts DESC);
    CREATE INDEX IF NOT EXISTS idx_opps_coin ON opportunities(coin);
    CREATE INDEX IF NOT EXISTS idx_trades_ts ON trades(id DESC);
    CREATE INDEX IF NOT EXISTS idx_snaps_coin ON price_snapshots(coin, ts DESC);
  `);
}

// ── OPPORTUNITIES ─────────────────────────────────────────────

const insertOpp = () => db.prepare(`
  INSERT INTO opportunities (ts, coin, buy_ex, sell_ex, buy_px, sell_px, gross, net, ai_score, min_vol, mc_cat)
  VALUES (@ts, @coin, @buyEx, @sellEx, @buyPx, @sellPx, @gross, @net, @ai, @minVol, @mcCat)
`);

function saveOpportunity(opp) {
  try {
    insertOpp().run({
      ts: Date.now(), coin: opp.coin,
      buyEx: opp.buyEx, sellEx: opp.sellEx,
      buyPx: opp.buyPx, sellPx: opp.sellPx,
      gross: opp.gross, net: opp.net,
      ai: opp.ai || 0, minVol: opp.minVol || 0, mcCat: opp.mcCat || ''
    });
  } catch(e) {}
}

function getOpportunities({ coin, limit = 100, minNet = 0 } = {}) {
  let sql = 'SELECT * FROM opportunities WHERE net >= ?';
  const params = [minNet];
  if (coin) { sql += ' AND coin = ?'; params.push(coin); }
  sql += ' ORDER BY ts DESC LIMIT ?';
  params.push(limit);
  return db.prepare(sql).all(...params);
}

// Spread history for a coin (last N entries)
function getSpreadHistory(coin, limit = 50) {
  return db.prepare(`
    SELECT ts, net FROM opportunities
    WHERE coin = ? ORDER BY ts DESC LIMIT ?
  `).all(coin, limit).reverse();
}

// ── TRADES ────────────────────────────────────────────────────

const insertTrade = () => db.prepare(`
  INSERT INTO trades
  (ts, coin, buy_exchange, sell_exchange, buy_px, sell_px, gross, net,
   capital, estimated_profit, actual_profit, ai_score, mode, status,
   buy_order_id, sell_order_id, error, note)
  VALUES
  (@ts, @coin, @buyExchange, @sellExchange, @buyPx, @sellPx, @gross, @net,
   @capital, @estimatedProfit, @actualProfit, @aiScore, @mode, @status,
   @buyOrderId, @sellOrderId, @error, @note)
`);

function saveTrade(trade) {
  try {
    insertTrade().run({
      ts: trade.ts || new Date().toISOString(),
      coin: trade.coin,
      buyExchange: trade.buyExchange, sellExchange: trade.sellExchange,
      buyPx: trade.buyPx, sellPx: trade.sellPx,
      gross: trade.gross, net: trade.net,
      capital: trade.capital || 0,
      estimatedProfit: trade.estimatedProfit || 0,
      actualProfit: trade.actualProfit || null,
      aiScore: trade.aiScore || 0,
      mode: trade.mode || 'monitor',
      status: trade.status || 'logged',
      buyOrderId: trade.buyOrderId || null,
      sellOrderId: trade.sellOrderId || null,
      error: trade.error || null,
      note: trade.note || null
    });
  } catch(e) {}
}

function getTrades({ limit = 100 } = {}) {
  return db.prepare('SELECT * FROM trades ORDER BY id DESC LIMIT ?').all(limit);
}

function getTradeStats() {
  return db.prepare(`
    SELECT
      COUNT(*) as total,
      COUNT(CASE WHEN status='executed' THEN 1 END) as executed,
      SUM(CASE WHEN actual_profit IS NOT NULL THEN actual_profit ELSE estimated_profit END) as total_profit,
      AVG(net) as avg_net,
      MAX(net) as best_net,
      MIN(net) as worst_net
    FROM trades
  `).get();
}

// ── PRICE SNAPSHOTS ───────────────────────────────────────────

const insertSnap = db ? db.prepare(`
  INSERT INTO price_snapshots (ts, coin, exchange, price, vol)
  VALUES (?, ?, ?, ?, ?)
`) : null;

function saveSnapshot(coin, exchange, price, vol) {
  try {
    db.prepare('INSERT INTO price_snapshots (ts,coin,exchange,price,vol) VALUES (?,?,?,?,?)')
      .run(Date.now(), coin, exchange, price, vol);
  } catch(e) {}
}

function getPriceHistory(coin, exchange, limit = 100) {
  return db.prepare(`
    SELECT ts, price, vol FROM price_snapshots
    WHERE coin = ? AND exchange = ?
    ORDER BY ts DESC LIMIT ?
  `).all(coin, exchange, limit).reverse();
}

// Clean old snapshots (keep last 24h only)
function cleanOldSnapshots() {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  db.prepare('DELETE FROM price_snapshots WHERE ts < ?').run(cutoff);
}

// ── EXPORTS ───────────────────────────────────────────────────
module.exports = {
  init, db: () => db,
  saveOpportunity, getOpportunities, getSpreadHistory,
  saveTrade, getTrades, getTradeStats,
  saveSnapshot, getPriceHistory, cleanOldSnapshots
};
