/**
 * Telegram.js
 * Sends real alerts to your phone even when browser is closed.
 * Uses node-telegram-bot-api for message formatting.
 */

const TelegramBot = require('node-telegram-bot-api');
const chalk = require('chalk');

const DEEP_LINKS = {
  binance: (c) => `https://www.binance.com/en/trade/${c}_USDT`,
  bybit:   (c) => `https://www.bybit.com/en/trade/spot/${c}/USDT`,
  kucoin:  (c) => `https://www.kucoin.com/trade/${c}-USDT`,
  gateio:  (c) => `https://www.gate.io/trade/${c}_USDT`,
  okx:     (c) => `https://www.okx.com/trade-spot/${c.toLowerCase()}-usdt`,
  mexc:    (c) => `https://www.mexc.com/exchange/${c}_USDT`,
  bitget:  (c) => `https://www.bitget.com/spot/${c}USDT`,
  htx:     (c) => `https://www.htx.com/trade/${c.toLowerCase()}_usdt`,
};

let bot = null;
let chatId = null;
const alertCooldown = new Map();
const COOLDOWN_MS   = 120000; // 2 min between same-coin alerts

function init() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  chatId      = process.env.TELEGRAM_CHAT_ID;

  if (!token || token.includes('your_')) {
    console.log(chalk.yellow('[TG] No Telegram token configured — alerts disabled'));
    return;
  }

  try {
    bot = new TelegramBot(token, { polling: false });
    console.log(chalk.green('[TG] Telegram bot initialised'));
  } catch(e) {
    console.log(chalk.red('[TG] Failed to init Telegram: ' + e.message));
  }
}

async function send(text, options = {}) {
  if (!bot || !chatId) return;
  try {
    await bot.sendMessage(chatId, text, {
      parse_mode: 'Markdown', ...options
    });
  } catch(e) {
    console.log(chalk.red('[TG] Send failed: ' + e.message));
  }
}

async function sendAlert(opp) {
  // Cooldown per coin
  const now = Date.now();
  const last = alertCooldown.get(opp.coin) || 0;
  if (now - last < COOLDOWN_MS) return;
  alertCooldown.set(opp.coin, now);

  const buyLink  = DEEP_LINKS[opp.buyEx]  ? DEEP_LINKS[opp.buyEx](opp.coin)  : '';
  const sellLink = DEEP_LINKS[opp.sellEx] ? DEEP_LINKS[opp.sellEx](opp.coin) : '';

  const msg = [
    `🔥 *ArbiScan Pro v4 — HOT OPPORTUNITY*`,
    ``,
    `*${opp.coin}/USDT* · AI Score: ${opp.ai}/100`,
    ``,
    `📥 *BUY:* ${opp.buyEx} @ $${fmtP(opp.buyPx)}${buyLink ? `\n[→ Open trade](${buyLink})` : ''}`,
    `📤 *SELL:* ${opp.sellEx} @ $${fmtP(opp.sellPx)}${sellLink ? `\n[→ Open trade](${sellLink})` : ''}`,
    ``,
    `📊 Gross: +${opp.gross.toFixed(3)}%`,
    `✅ *Net: +${opp.net.toFixed(3)}%*`,
    `💰 *Est. Profit (on $500): +$${opp.est.toFixed(2)}*`,
    ``,
    `📦 Market Cap: ${opp.mcCat?.toUpperCase() || 'N/A'} ($${opp.mc || '?'}B)`,
    `💧 Min Liquidity: $${fmtVol(opp.minVol)}`,
    ``,
    `⏰ ${new Date().toLocaleTimeString()}`
  ].join('\n');

  await send(msg);
}

async function sendTradeConfirmation(trade) {
  const status = trade.status === 'executed' ? '✅ EXECUTED' : '📋 LOGGED';
  const profitLabel = trade.actualProfit != null
    ? `Actual: +$${trade.actualProfit.toFixed(2)}`
    : `Estimated: +$${trade.estimatedProfit.toFixed(2)}`;

  const msg = [
    `${status} *Trade ${trade.mode === 'full' ? '(Full-Auto)' : '(Semi-Auto)'}*`,
    ``,
    `*${trade.coin}/USDT*`,
    `Buy: ${trade.buyExchange} → Sell: ${trade.sellExchange}`,
    `Net: +${trade.net.toFixed(3)}% | ${profitLabel}`,
    trade.error ? `❌ Error: ${trade.error}` : '',
    `AI Score: ${trade.aiScore}/100`,
    `⏰ ${trade.ts}`
  ].filter(Boolean).join('\n');

  await send(msg);
}

async function sendDailyReport(stats) {
  const msg = [
    `📊 *ArbiScan Daily Report*`,
    ``,
    `Total Opportunities: ${stats.total}`,
    `Executed: ${stats.executed}`,
    `Total Profit: ${stats.total_profit >= 0 ? '+' : ''}$${(stats.total_profit||0).toFixed(2)}`,
    `Avg Net: ${(stats.avg_net||0).toFixed(3)}%`,
    `Best Trade: +${(stats.best_net||0).toFixed(3)}%`,
    ``,
    `📅 ${new Date().toLocaleDateString()}`
  ].join('\n');

  await send(msg);
}

async function sendStartupMessage() {
  const msg = [
    `🚀 *ArbiScan Pro v4 Backend Started*`,
    ``,
    `Mode: ${(process.env.BOT_MODE || 'semi').toUpperCase()}`,
    `Min Profit: ${process.env.BOT_MIN_PROFIT || 0.8}%`,
    `Alert Threshold: ${process.env.ALERT_THRESHOLD || 1.0}%`,
    ``,
    `Monitoring 9 exchanges via WebSocket.`,
    `⏰ ${new Date().toLocaleTimeString()}`
  ].join('\n');

  await send(msg);
}

function fmtP(p) {
  if (!p) return '0';
  if (p >= 10000) return p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (p >= 1)     return p.toFixed(4);
  return p.toFixed(6);
}

function fmtVol(v) {
  if (!v) return '?';
  if (v >= 1e9) return '$' + (v/1e9).toFixed(1) + 'B';
  if (v >= 1e6) return '$' + (v/1e6).toFixed(0) + 'M';
  if (v >= 1e3) return '$' + (v/1e3).toFixed(0) + 'K';
  return '$' + v.toFixed(0);
}

init();

module.exports = { send, sendAlert, sendTradeConfirmation, sendDailyReport, sendStartupMessage };
