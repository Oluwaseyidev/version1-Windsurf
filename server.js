/**
 * ArbiScan Pro v4 — Main Server
 * Express REST API + WebSocket server
 * Connects to all exchange WebSockets simultaneously
 * Pushes real-time prices to frontend
 */

require('dotenv').config();
const express    = require('express');
const cors       = require('cors');
const http       = require('http');
const WebSocket  = require('ws');
const chalk      = require('chalk');

const PriceEngine   = require('./priceEngine');
const ArbDetector   = require('./engine');
const BotEngine     = require('./bot/engine');
const Database      = require('./db/database');
const TelegramBot   = require('./notifications/telegram');
const routes        = require('./routes');

// ── INIT ────────────────────────────────────────────────────
const app    = express();
const server = http.createServer(app);
const wss    = new WebSocket.Server({ server });

const PORT   = process.env.PORT || 3001;

// ── MIDDLEWARE ───────────────────────────────────────────────
app.use(cors({ origin: process.env.FRONTEND_URL || '*' }));
app.use(express.json());
app.use('/api', routes);

// ── SHARED STATE ─────────────────────────────────────────────
const state = {
  prices:      {},   // { coin: { exchange: { price, vol, ts } } }
  opportunities: [], // sorted arb opportunities
  fundingRates: [],  // funding rate data
  botStatus:   { running: false, mode: process.env.BOT_MODE || 'semi', trades: 0, profit: 0 },
  clients:     new Set(),
  startTime:   Date.now()
};

// ── WEBSOCKET CLIENTS ────────────────────────────────────────
wss.on('connection', (ws, req) => {
  state.clients.add(ws);
  log('green', `WS client connected. Total: ${state.clients.size}`);

  // Send current state immediately on connect
  ws.send(JSON.stringify({
    type: 'init',
    prices: state.prices,
    opportunities: state.opportunities,
    botStatus: state.botStatus
  }));

  ws.on('message', (msg) => {
    try {
      const data = JSON.parse(msg);
      handleClientMessage(ws, data);
    } catch (e) {}
  });

  ws.on('close', () => {
    state.clients.delete(ws);
    log('yellow', `WS client disconnected. Total: ${state.clients.size}`);
  });

  ws.on('error', () => state.clients.delete(ws));
});

// Handle messages from frontend
function handleClientMessage(ws, data) {
  switch (data.type) {
    case 'bot:start':
      BotEngine.start(state);
      broadcast({ type: 'bot:status', status: state.botStatus });
      break;
    case 'bot:stop':
      BotEngine.stop(state);
      broadcast({ type: 'bot:status', status: state.botStatus });
      break;
    case 'bot:mode':
      state.botStatus.mode = data.mode;
      BotEngine.setMode(data.mode);
      broadcast({ type: 'bot:status', status: state.botStatus });
      break;
    case 'config:update':
      BotEngine.updateConfig(data.config);
      break;
    case 'ping':
      ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
      break;
  }
}

// Broadcast to all connected frontend clients
function broadcast(data) {
  const msg = JSON.stringify(data);
  state.clients.forEach(ws => {
    if (ws.readyState === WebSocket.OPEN) ws.send(msg);
  });
}

// ── PRICE ENGINE ─────────────────────────────────────────────
// Starts WebSocket connections to all exchanges
const priceEngine = new PriceEngine(state);

priceEngine.on('priceUpdate', ({ coin, exchange, price, vol }) => {
  if (!state.prices[coin]) state.prices[coin] = {};
  state.prices[coin][exchange] = { price, vol, ts: Date.now() };

  // Push price update to all clients
  broadcast({ type: 'price', coin, exchange, price, vol, ts: Date.now() });
});

priceEngine.on('exchangeStatus', ({ exchange, status }) => {
  broadcast({ type: 'exchangeStatus', exchange, status });
  log(status === 'ok' ? 'green' : 'red', `${exchange}: ${status}`);
});

// ── ARB DETECTOR ─────────────────────────────────────────────
// Runs every 2 seconds, finds opportunities from current prices
const arbDetector = new ArbDetector(state);

arbDetector.on('opportunity', (opp) => {
  state.opportunities = arbDetector.getTopOpportunities();
  broadcast({ type: 'opportunities', data: state.opportunities });

  // Save to DB
  Database.saveOpportunity(opp);

  // Trigger bot if running
  if (state.botStatus.running) {
    BotEngine.evaluate(opp, state);
  }

  // Telegram alert if above threshold
  const thresh = parseFloat(process.env.ALERT_THRESHOLD) || 1.0;
  if (opp.net >= thresh) {
    TelegramBot.sendAlert(opp);
  }
});

// ── BOT ENGINE EVENTS ────────────────────────────────────────
BotEngine.on('tradeExecuted', (trade) => {
  state.botStatus.trades++;
  state.botStatus.profit += trade.estimatedProfit;
  broadcast({ type: 'tradeExecuted', trade, botStatus: state.botStatus });
  Database.saveTrade(trade);
  TelegramBot.sendTradeConfirmation(trade);
  log('green', `TRADE: ${trade.coin} | ${trade.buyExchange}→${trade.sellExchange} | Net: +${trade.net.toFixed(3)}%`);
});

BotEngine.on('tradeError', (error) => {
  broadcast({ type: 'tradeError', error });
  log('red', `TRADE ERROR: ${error.message}`);
});

// ── FUNDING RATES (poll every 30s) ───────────────────────────
async function pollFunding() {
  try {
    const axios = require('axios');
    const [r1, r2] = await Promise.all([
      axios.get('https://fapi.binance.com/fapi/v1/premiumIndex'),
      axios.get('https://fapi.binance.com/fapi/v1/ticker/24hr')
    ]);
    const volMap = {};
    r2.data.forEach(v => { volMap[v.symbol] = parseFloat(v.quoteVolume); });
    state.fundingRates = r1.data
      .filter(x => x.symbol.endsWith('USDT'))
      .map(x => ({
        coin:    x.symbol.replace('USDT', ''),
        rate:    parseFloat(x.lastFundingRate) * 100,
        daily:   parseFloat(x.lastFundingRate) * 100 * 3,
        monthly: parseFloat(x.lastFundingRate) * 100 * 3 * 30,
        vol:     volMap[x.symbol] || 0
      }))
      .filter(x => x.vol > 100000)
      .sort((a, b) => b.rate - a.rate);
    broadcast({ type: 'fundingRates', data: state.fundingRates });
  } catch (e) {
    log('red', 'Funding rate poll failed: ' + e.message);
  }
}

// ── START EVERYTHING ─────────────────────────────────────────
async function start() {
  console.log(chalk.cyan('\n╔══════════════════════════════════════╗'));
  console.log(chalk.cyan('║     ArbiScan Pro v4 — Backend         ║'));
  console.log(chalk.cyan('╚══════════════════════════════════════╝\n'));

  // Init database
  Database.init();
  log('green', 'Database initialised');

  // Start price engine (WebSockets to all exchanges)
  await priceEngine.start();
  log('green', 'Price engine started — connecting to exchanges...');

  // Start arb detector loop
  arbDetector.start();
  log('green', 'Arbitrage detector started (2s interval)');

  // Start funding rate polling
  pollFunding();
  setInterval(pollFunding, 30000);
  log('green', 'Funding rate poller started (30s interval)');

  // Start HTTP + WS server
  server.listen(PORT, () => {
    log('green', `Server running on http://localhost:${PORT}`);
    log('cyan', `WebSocket server on ws://localhost:${PORT}`);
    log('cyan', `API docs: http://localhost:${PORT}/api/status`);
    console.log('');
    log('yellow', `Bot mode: ${state.botStatus.mode.toUpperCase()}`);
    log('yellow', `Min profit threshold: ${process.env.BOT_MIN_PROFIT || 0.8}%`);
    log('yellow', `Alert threshold: ${process.env.ALERT_THRESHOLD || 1.0}%`);
    console.log('');
    log('cyan', 'Waiting for price feeds to connect...\n');
  });
}

function log(color, msg) {
  const time = new Date().toLocaleTimeString();
  console.log(chalk[color](`[${time}] ${msg}`));
}

start().catch(err => {
  console.error(chalk.red('Fatal error:'), err);
  process.exit(1);
});

module.exports = { broadcast, state };
