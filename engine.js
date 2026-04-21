/**
 * BotEngine.js
 * Handles trade execution for both semi-auto and full-auto modes.
 *
 * SEMI-AUTO: Sends Telegram message with trade details + deep link.
 *            Logs the opportunity. Does NOT execute on exchange.
 *
 * FULL-AUTO: Uses ccxt library to place actual orders on exchanges
 *            via signed API requests. Requires valid API keys in .env
 *
 * SAFETY: Multiple guards prevent runaway trading.
 */

const EventEmitter = require('events');
const ccxt         = require('ccxt');
const chalk        = require('chalk');

class BotEngine extends EventEmitter {
  constructor() {
    super();

    this.mode       = process.env.BOT_MODE || 'semi';
    this.running    = false;

    // Config (can be updated via WebSocket)
    this.config = {
      minProfit:       parseFloat(process.env.BOT_MIN_PROFIT)   || 0.8,
      maxCapital:      parseFloat(process.env.BOT_MAX_CAPITAL)  || 100,
      maxHourlyCapital:parseFloat(process.env.MAX_HOURLY_CAPITAL)|| 500,
      maxOpenPositions:parseInt(process.env.MAX_OPEN_POSITIONS) || 3,
      lossLimit:       parseFloat(process.env.LOSS_LIMIT)       || 50,
      minLiquidity:    parseFloat(process.env.MIN_LIQUIDITY)    || 500000
    };

    // Safety state
    this.hourlyCapitalUsed = 0;
    this.openPositions     = 0;
    this.totalProfit       = 0;
    this.recentOpps        = new Set(); // prevent duplicate execution
    this.hourlyResetTimer  = setInterval(() => { this.hourlyCapitalUsed = 0; }, 3600000);

    // Exchange instances (initialised lazily when full-auto is triggered)
    this._exchanges = {};
  }

  // ── PUBLIC API ────────────────────────────────────────────────

  start(state) {
    this.running = true;
    this._state  = state;
    state.botStatus.running = true;
    this._log('green', `Bot started in ${this.mode.toUpperCase()} mode`);
  }

  stop(state) {
    this.running = false;
    if (state) state.botStatus.running = false;
    this._log('yellow', 'Bot stopped');
  }

  setMode(mode) {
    this.mode = mode;
    this._log('cyan', `Mode changed to ${mode.toUpperCase()}`);
  }

  updateConfig(config) {
    this.config = { ...this.config, ...config };
    this._log('cyan', 'Config updated: ' + JSON.stringify(config));
  }

  async evaluate(opp, state) {
    if (!this.running) return;

    // ── SAFETY CHECKS ──────────────────────────────────────────
    const check = this._safetyCheck(opp);
    if (!check.ok) {
      this._log('yellow', `SKIP ${opp.coin}: ${check.reason}`);
      return;
    }

    this._log('green', `EVALUATING: ${opp.coin} | ${opp.buyEx}→${opp.sellEx} | Net: +${opp.net.toFixed(3)}% | AI: ${opp.ai}/100`);

    if (this.mode === 'monitor') {
      // Monitor only — no action beyond logging (alerts sent separately)
      return;
    }

    if (this.mode === 'semi') {
      await this._executeSemi(opp);
    } else if (this.mode === 'full') {
      await this._executeFull(opp, state);
    }
  }

  // ── SEMI-AUTO ─────────────────────────────────────────────────
  // Logs and fires event — Telegram handled by server.js
  async _executeSemi(opp) {
    const trade = this._buildTradeRecord(opp, 'semi', 'pending');
    this._log('cyan', `[SEMI] Opportunity logged: ${opp.coin} +${opp.net.toFixed(3)}%`);
    this.emit('tradeExecuted', { ...trade, note: 'Semi-auto: manual execution required' });
  }

  // ── FULL-AUTO ─────────────────────────────────────────────────
  async _executeFull(opp, state) {
    const { coin, buyEx, sellEx, buyPx, sellPx, net } = opp;
    const capital = this.config.maxCapital;

    // Check we have API keys
    const buyExchange  = await this._getExchange(buyEx);
    const sellExchange = await this._getExchange(sellEx);

    if (!buyExchange || !sellExchange) {
      this._log('red', `Full-auto: No API keys for ${buyEx} or ${sellEx}`);
      this.emit('tradeError', { message: `No API keys configured for ${buyEx} / ${sellEx}`, coin });
      return;
    }

    const symbol   = `${coin}/USDT`;
    const quantity = this._calcQuantity(capital, buyPx);

    this._log('cyan', `[FULL-AUTO] Executing ${coin}: Buy ${quantity} on ${buyEx} @ ~$${buyPx.toFixed(4)}`);

    const trade = this._buildTradeRecord(opp, 'full', 'executing');

    try {
      // Place BOTH orders as close to simultaneously as possible
      const [buyOrder, sellOrder] = await Promise.all([
        buyExchange.createMarketBuyOrder(symbol, quantity),
        sellExchange.createMarketSellOrder(symbol, quantity)
      ]);

      const actualBuyPx  = buyOrder.average  || buyPx;
      const actualSellPx = sellOrder.average || sellPx;
      const actualGross  = ((actualSellPx - actualBuyPx) / actualBuyPx) * 100;
      const buyFee       = (FEES[buyEx]  || 0.1);
      const sellFee      = (FEES[sellEx] || 0.1);
      const actualNet    = actualGross - buyFee - sellFee;
      const actualProfit = (actualNet / 100) * capital;

      trade.status          = 'executed';
      trade.actualBuyPx     = actualBuyPx;
      trade.actualSellPx    = actualSellPx;
      trade.actualNet       = actualNet;
      trade.estimatedProfit = actualProfit;
      trade.buyOrderId      = buyOrder.id;
      trade.sellOrderId     = sellOrder.id;

      // Update safety counters
      this.hourlyCapitalUsed += capital;
      this.openPositions++;
      this.totalProfit      += actualProfit;

      this._log('green', `[FULL-AUTO] ✅ EXECUTED: ${coin} | Actual net: +${actualNet.toFixed(3)}% | Profit: +$${actualProfit.toFixed(2)}`);
      this.emit('tradeExecuted', trade);

    } catch (err) {
      trade.status = 'error';
      trade.error  = err.message;
      this._log('red', `[FULL-AUTO] ❌ ORDER FAILED: ${err.message}`);
      this.emit('tradeError', { message: err.message, coin, trade });
    }
  }

  // ── EXCHANGE FACTORY ──────────────────────────────────────────
  async _getExchange(name) {
    if (this._exchanges[name]) return this._exchanges[name];

    const configs = {
      binance: {
        apiKey: process.env.BINANCE_API_KEY,
        secret: process.env.BINANCE_SECRET
      },
      bybit: {
        apiKey: process.env.BYBIT_API_KEY,
        secret: process.env.BYBIT_SECRET
      },
      kucoin: {
        apiKey:      process.env.KUCOIN_API_KEY,
        secret:      process.env.KUCOIN_SECRET,
        password:    process.env.KUCOIN_PASSPHRASE
      }
    };

    const cfg = configs[name];
    if (!cfg || !cfg.apiKey || cfg.apiKey.includes('your_')) return null;

    try {
      const exchange = new ccxt[name]({
        ...cfg,
        enableRateLimit: true,   // respect exchange rate limits
        options: { defaultType: 'spot' }
      });
      await exchange.loadMarkets();
      this._exchanges[name] = exchange;
      this._log('green', `Exchange ${name} initialised`);
      return exchange;
    } catch (err) {
      this._log('red', `Failed to init ${name}: ${err.message}`);
      return null;
    }
  }

  // ── SAFETY CHECKS ─────────────────────────────────────────────
  _safetyCheck(opp) {
    // Prevent duplicate execution of same opportunity
    const key = `${opp.coin}-${opp.buyEx}-${opp.sellEx}-${Math.floor(opp.net * 10)}`;
    if (this.recentOpps.has(key)) return { ok: false, reason: 'duplicate' };
    this.recentOpps.add(key);
    setTimeout(() => this.recentOpps.delete(key), 30000);

    if (opp.net < this.config.minProfit)
      return { ok: false, reason: `net ${opp.net.toFixed(3)}% < min ${this.config.minProfit}%` };

    if (opp.minVol < this.config.minLiquidity)
      return { ok: false, reason: `liquidity $${opp.minVol} < min $${this.config.minLiquidity}` };

    if (this.hourlyCapitalUsed + this.config.maxCapital > this.config.maxHourlyCapital)
      return { ok: false, reason: `hourly capital limit reached ($${this.config.maxHourlyCapital})` };

    if (this.openPositions >= this.config.maxOpenPositions)
      return { ok: false, reason: `max open positions (${this.config.maxOpenPositions}) reached` };

    if (this.totalProfit < -this.config.lossLimit)
      return { ok: false, reason: `loss limit -$${this.config.lossLimit} hit — bot paused` };

    // Extra safety: reject if spread looks too good to be true (likely data error)
    if (opp.gross > 10)
      return { ok: false, reason: `gross spread ${opp.gross.toFixed(2)}% too high — possible data error` };

    return { ok: true };
  }

  // ── HELPERS ───────────────────────────────────────────────────
  _calcQuantity(capital, price) {
    // Round down to 6 decimal places to avoid precision errors
    return Math.floor((capital / price) * 1000000) / 1000000;
  }

  _buildTradeRecord(opp, mode, status) {
    return {
      id:               Date.now(),
      coin:             opp.coin,
      buyExchange:      opp.buyEx,
      sellExchange:     opp.sellEx,
      buyPx:            opp.buyPx,
      sellPx:           opp.sellPx,
      gross:            opp.gross,
      net:              opp.net,
      estimatedProfit:  opp.est,
      capital:          this.config.maxCapital,
      aiScore:          opp.ai,
      mode,
      status,
      ts:               new Date().toISOString()
    };
  }

  _log(color, msg) {
    const time = new Date().toLocaleTimeString();
    console.log(chalk[color](`[BOT ${time}] ${msg}`));
  }
}

const FEES = {
  binance:0.10, bybit:0.10, kucoin:0.10, gateio:0.20,
  okx:0.10, mexc:0.20, bitget:0.10, htx:0.20, kraken:0.26
};

module.exports = new BotEngine(); // Singleton
