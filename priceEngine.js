/**
 * PriceEngine.js
 * Maintains persistent WebSocket connections to 9 exchanges simultaneously.
 * Emits 'priceUpdate' events on every price tick.
 * Falls back to REST polling if WebSocket fails.
 */

const EventEmitter = require('events');
const WebSocket    = require('ws');
const axios        = require('axios');

// Coins we care about (expand this list freely)
const COINS = [
  'BTC','ETH','BNB','XRP','SOL','ADA','DOGE','AVAX','MATIC','DOT',
  'LINK','UNI','LTC','ATOM','NEAR','ARB','OP','FTM','ALGO','FIL',
  'HBAR','VET','XLM','APT','SUI','INJ','PEPE','WIF','BONK','SAND'
];

class PriceEngine extends EventEmitter {
  constructor(state) {
    super();
    this.state   = state;
    this.sockets = {};       // { exchangeName: WebSocket }
    this.timers  = {};       // REST fallback timers
    this.running = false;
  }

  async start() {
    this.running = true;
    // Start all WebSocket connections in parallel
    await Promise.all([
      this._connectBinance(),
      this._connectBybit(),
      this._connectKuCoin(),
      this._connectGateio(),
      this._connectOKX(),
      this._connectMEXC(),
      this._connectBitget(),
      this._connectHTX(),
      this._restFallback('kraken'),  // Kraken WS is complex, use REST
    ]);
  }

  stop() {
    this.running = false;
    Object.values(this.sockets).forEach(ws => ws.close());
    Object.values(this.timers).forEach(t => clearInterval(t));
  }

  // ── BINANCE ─────────────────────────────────────────────────
  _connectBinance() {
    return new Promise(resolve => {
      // Subscribe to all USDT pairs mini-ticker stream
      const url = 'wss://stream.binance.com:9443/ws/!miniTicker@arr';
      const ws  = new WebSocket(url);
      this.sockets.binance = ws;

      ws.on('open', () => {
        this._emitStatus('binance', 'ok');
        resolve();
      });

      ws.on('message', (data) => {
        try {
          const tickers = JSON.parse(data);
          tickers.forEach(t => {
            if (t.s && t.s.endsWith('USDT')) {
              const coin = t.s.slice(0, -4);
              if (COINS.includes(coin)) {
                this.emit('priceUpdate', {
                  coin, exchange: 'binance',
                  price: parseFloat(t.c),
                  vol:   parseFloat(t.q)
                });
              }
            }
          });
        } catch(e) {}
      });

      ws.on('error', () => {
        this._emitStatus('binance', 'err');
        this._restFallback('binance');
      });

      ws.on('close', () => {
        if (this.running) {
          setTimeout(() => this._connectBinance(), 5000);
        }
      });
    });
  }

  // ── BYBIT ────────────────────────────────────────────────────
  _connectBybit() {
    return new Promise(resolve => {
      const url = 'wss://stream.bybit.com/v5/public/spot';
      const ws  = new WebSocket(url);
      this.sockets.bybit = ws;

      ws.on('open', () => {
        // Subscribe to tickers for all our coins
        const args = COINS.map(c => `tickers.${c}USDT`);
        ws.send(JSON.stringify({ op: 'subscribe', args }));
        this._emitStatus('bybit', 'ok');
        resolve();
      });

      ws.on('message', (data) => {
        try {
          const d = JSON.parse(data);
          if (d.topic && d.topic.startsWith('tickers.') && d.data) {
            const coin = d.topic.replace('tickers.', '').replace('USDT', '');
            if (COINS.includes(coin)) {
              this.emit('priceUpdate', {
                coin, exchange: 'bybit',
                price: parseFloat(d.data.lastPrice || 0),
                vol:   parseFloat(d.data.turnover24h || 0)
              });
            }
          }
        } catch(e) {}
      });

      ws.on('error', () => { this._emitStatus('bybit','err'); this._restFallback('bybit'); });
      ws.on('close', () => { if(this.running) setTimeout(()=>this._connectBybit(),5000); });

      // Bybit requires ping every 20s
      setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ op: 'ping' }));
      }, 20000);
    });
  }

  // ── KUCOIN ───────────────────────────────────────────────────
  _connectKuCoin() {
    return new Promise(async resolve => {
      try {
        // KuCoin requires a token before connecting
        const r = await axios.post('https://api.kucoin.com/api/v1/bullet-public');
        const { token, instanceServers } = r.data.data;
        const endpoint = instanceServers[0].endpoint;
        const url = `${endpoint}?token=${token}&connectId=arbiscan`;
        const ws  = new WebSocket(url);
        this.sockets.kucoin = ws;

        ws.on('open', () => {
          // Subscribe to ticker for each coin
          const ids = COINS.map(c => `${c}-USDT`).join(',');
          ws.send(JSON.stringify({
            id: Date.now(), type: 'subscribe',
            topic: `/market/ticker:${ids}`,
            privateChannel: false, response: true
          }));
          this._emitStatus('kucoin', 'ok');
          resolve();
        });

        ws.on('message', (data) => {
          try {
            const d = JSON.parse(data);
            if (d.type === 'message' && d.subject === 'trade.ticker') {
              const coin = d.topic.split(':')[1].replace('-USDT', '');
              if (COINS.includes(coin)) {
                this.emit('priceUpdate', {
                  coin, exchange: 'kucoin',
                  price: parseFloat(d.data.price || 0),
                  vol:   parseFloat(d.data.volValue || 0)
                });
              }
            }
            // Handle ping
            if (d.type === 'ping') ws.send(JSON.stringify({ id: d.id, type: 'pong' }));
          } catch(e) {}
        });

        ws.on('error', () => { this._emitStatus('kucoin','err'); this._restFallback('kucoin'); });
        ws.on('close', () => { if(this.running) setTimeout(()=>this._connectKuCoin(),5000); });
      } catch(e) {
        this._emitStatus('kucoin', 'err');
        this._restFallback('kucoin');
        resolve();
      }
    });
  }

  // ── GATE.IO ──────────────────────────────────────────────────
  _connectGateio() {
    return new Promise(resolve => {
      const url = 'wss://api.gateio.ws/ws/v4/';
      const ws  = new WebSocket(url);
      this.sockets.gateio = ws;

      ws.on('open', () => {
        const pairs = COINS.map(c => `${c}_USDT`);
        ws.send(JSON.stringify({
          time: Math.floor(Date.now()/1000),
          channel: 'spot.tickers',
          event: 'subscribe',
          payload: pairs
        }));
        this._emitStatus('gateio', 'ok');
        resolve();
      });

      ws.on('message', (data) => {
        try {
          const d = JSON.parse(data);
          if (d.channel === 'spot.tickers' && d.result) {
            const coin = d.result.currency_pair?.replace('_USDT', '');
            if (coin && COINS.includes(coin)) {
              this.emit('priceUpdate', {
                coin, exchange: 'gateio',
                price: parseFloat(d.result.last || 0),
                vol:   parseFloat(d.result.quote_volume || 0)
              });
            }
          }
        } catch(e) {}
      });

      ws.on('error', () => { this._emitStatus('gateio','err'); this._restFallback('gateio'); });
      ws.on('close', () => { if(this.running) setTimeout(()=>this._connectGateio(),5000); });
    });
  }

  // ── OKX ─────────────────────────────────────────────────────
  _connectOKX() {
    return new Promise(resolve => {
      const url = 'wss://ws.okx.com:8443/ws/v5/public';
      const ws  = new WebSocket(url);
      this.sockets.okx = ws;

      ws.on('open', () => {
        const args = COINS.map(c => ({ channel: 'tickers', instId: `${c}-USDT` }));
        ws.send(JSON.stringify({ op: 'subscribe', args }));
        this._emitStatus('okx', 'ok');
        resolve();
        // OKX ping every 25s
        setInterval(() => { if(ws.readyState===WebSocket.OPEN) ws.send('ping'); }, 25000);
      });

      ws.on('message', (data) => {
        try {
          const d = JSON.parse(data);
          if (d.arg?.channel === 'tickers' && d.data?.[0]) {
            const coin = d.arg.instId.replace('-USDT', '');
            if (COINS.includes(coin)) {
              this.emit('priceUpdate', {
                coin, exchange: 'okx',
                price: parseFloat(d.data[0].last || 0),
                vol:   parseFloat(d.data[0].volCcy24h || 0) * parseFloat(d.data[0].last || 1)
              });
            }
          }
        } catch(e) {}
      });

      ws.on('error', () => { this._emitStatus('okx','err'); this._restFallback('okx'); });
      ws.on('close', () => { if(this.running) setTimeout(()=>this._connectOKX(),5000); });
    });
  }

  // ── MEXC ─────────────────────────────────────────────────────
  _connectMEXC() {
    return new Promise(resolve => {
      const url = 'wss://wbs.mexc.com/ws';
      const ws  = new WebSocket(url);
      this.sockets.mexc = ws;

      ws.on('open', () => {
        COINS.forEach(c => {
          ws.send(JSON.stringify({ method: 'SUBSCRIPTION', params: [`spot@public.miniTicker.v3.api@${c}USDT`] }));
        });
        this._emitStatus('mexc', 'ok');
        resolve();
        setInterval(() => { if(ws.readyState===WebSocket.OPEN) ws.send(JSON.stringify({method:'PING'})); }, 20000);
      });

      ws.on('message', (data) => {
        try {
          const d = JSON.parse(data);
          if (d.d && d.s && d.s.endsWith('USDT')) {
            const coin = d.s.slice(0,-4);
            if (COINS.includes(coin)) {
              this.emit('priceUpdate', {
                coin, exchange: 'mexc',
                price: parseFloat(d.d.c || 0),
                vol:   parseFloat(d.d.qv || 0)
              });
            }
          }
        } catch(e) {}
      });

      ws.on('error', () => { this._emitStatus('mexc','err'); this._restFallback('mexc'); });
      ws.on('close', () => { if(this.running) setTimeout(()=>this._connectMEXC(),5000); });
    });
  }

  // ── BITGET ───────────────────────────────────────────────────
  _connectBitget() {
    return new Promise(resolve => {
      const url = 'wss://ws.bitget.com/v2/ws/public';
      const ws  = new WebSocket(url);
      this.sockets.bitget = ws;

      ws.on('open', () => {
        const args = COINS.map(c => ({ instType:'SPOT', channel:'ticker', instId:`${c}USDT` }));
        ws.send(JSON.stringify({ op:'subscribe', args }));
        this._emitStatus('bitget', 'ok');
        resolve();
        setInterval(() => { if(ws.readyState===WebSocket.OPEN) ws.send('ping'); }, 25000);
      });

      ws.on('message', (data) => {
        try {
          if (data==='pong') return;
          const d = JSON.parse(data);
          if (d.action==='snapshot' && d.arg?.channel==='ticker' && d.data?.[0]) {
            const coin = d.arg.instId.replace('USDT','');
            if (COINS.includes(coin)) {
              this.emit('priceUpdate', {
                coin, exchange:'bitget',
                price: parseFloat(d.data[0].lastPr||0),
                vol:   parseFloat(d.data[0].usdtVol||0)
              });
            }
          }
        } catch(e) {}
      });

      ws.on('error', () => { this._emitStatus('bitget','err'); this._restFallback('bitget'); });
      ws.on('close', () => { if(this.running) setTimeout(()=>this._connectBitget(),5000); });
    });
  }

  // ── HTX (Huobi) ──────────────────────────────────────────────
  _connectHTX() {
    return new Promise(resolve => {
      const url = 'wss://api.huobi.pro/ws';
      const ws  = new WebSocket(url);
      this.sockets.htx = ws;

      ws.on('open', () => {
        // Subscribe to tickers for each coin
        COINS.forEach(c => {
          ws.send(JSON.stringify({ sub: `market.${c.toLowerCase()}usdt.ticker`, id: c }));
        });
        this._emitStatus('htx', 'ok');
        resolve();
      });

      ws.on('message', async (rawData) => {
        try {
          // HTX uses gzip compression
          const zlib = require('zlib');
          const decompressed = await new Promise((res, rej) => {
            zlib.gunzip(rawData, (err, buf) => err ? rej(err) : res(buf.toString()));
          });
          const d = JSON.parse(decompressed);
          if (d.ping) { ws.send(JSON.stringify({ pong: d.ping })); return; }
          if (d.ch && d.tick) {
            const parts = d.ch.split('.');
            const coin  = parts[1].replace('usdt','').toUpperCase();
            if (COINS.includes(coin)) {
              this.emit('priceUpdate', {
                coin, exchange: 'htx',
                price: parseFloat(d.tick.close || 0),
                vol:   parseFloat(d.tick.vol || 0) * parseFloat(d.tick.close || 1)
              });
            }
          }
        } catch(e) {}
      });

      ws.on('error', () => { this._emitStatus('htx','err'); this._restFallback('htx'); });
      ws.on('close', () => { if(this.running) setTimeout(()=>this._connectHTX(),5000); });
    });
  }

  // ── REST FALLBACK ────────────────────────────────────────────
  // Used for Kraken and as backup for any WS that fails
  _restFallback(exchange) {
    if (this.timers[exchange]) return; // already running

    const endpoints = {
      binance: async () => {
        const r = await axios.get('https://api.binance.com/api/v3/ticker/24hr', { timeout: 8000 });
        return r.data.filter(t=>t.symbol.endsWith('USDT')).map(t=>({
          coin: t.symbol.slice(0,-4), price:+t.lastPrice, vol:+t.quoteVolume
        }));
      },
      bybit: async () => {
        const r = await axios.get('https://api.bybit.com/v5/market/tickers?category=spot', { timeout: 8000 });
        return (r.data.result?.list||[]).filter(t=>t.symbol.endsWith('USDT')).map(t=>({
          coin: t.symbol.slice(0,-4), price:+t.lastPrice, vol:+t.turnover24h||0
        }));
      },
      kucoin: async () => {
        const r = await axios.get('https://api.kucoin.com/api/v1/market/allTickers', { timeout: 8000 });
        return (r.data.data?.ticker||[]).filter(t=>t.symbol.endsWith('-USDT')).map(t=>({
          coin: t.symbol.replace('-USDT',''), price:+t.last, vol:+t.volValue||0
        }));
      },
      gateio: async () => {
        const r = await axios.get('https://api.gateio.ws/api/v4/spot/tickers', { timeout: 8000 });
        return r.data.filter(t=>t.currency_pair.endsWith('_USDT')).map(t=>({
          coin: t.currency_pair.replace('_USDT',''), price:+t.last, vol:+t.quote_volume||0
        }));
      },
      okx: async () => {
        const r = await axios.get('https://www.okx.com/api/v5/market/tickers?instType=SPOT', { timeout: 8000 });
        return (r.data.data||[]).filter(t=>t.instId.endsWith('-USDT')).map(t=>({
          coin: t.instId.replace('-USDT',''), price:+t.last, vol:(+t.volCcy24h||0)*(+t.last||1)
        }));
      },
      mexc: async () => {
        const r = await axios.get('https://api.mexc.com/api/v3/ticker/24hr', { timeout: 8000 });
        return r.data.filter(t=>t.symbol.endsWith('USDT')).map(t=>({
          coin: t.symbol.slice(0,-4), price:+t.lastPrice, vol:+t.quoteVolume||0
        }));
      },
      bitget: async () => {
        const r = await axios.get('https://api.bitget.com/api/v2/spot/market/tickers', { timeout: 8000 });
        return (r.data.data||[]).filter(t=>t.symbol.endsWith('USDT')).map(t=>({
          coin: t.symbol.slice(0,-4), price:+t.lastPr, vol:+t.usdtVol||0
        }));
      },
      htx: async () => {
        const r = await axios.get('https://api.huobi.pro/market/tickers', { timeout: 8000 });
        return (r.data.data||[]).filter(t=>t.symbol.endsWith('usdt')).map(t=>({
          coin: t.symbol.slice(0,-4).toUpperCase(), price:+t.close, vol:(+t.vol||0)*(+t.close||1)
        }));
      },
      kraken: async () => {
        const MAP = {'XBTUSDT':'BTC','ETHUSDT':'ETH','SOLUSDT':'SOL','XRPUSDT':'XRP','ADAUSDT':'ADA','DOTUSDT':'DOT','LINKUSDT':'LINK','LTCUSDT':'LTC'};
        const r = await axios.get(`https://api.kraken.com/0/public/Ticker?pair=${Object.keys(MAP).join(',')}`, { timeout: 8000 });
        return Object.entries(r.data.result||{}).map(([sym,v])=>({
          coin: MAP[sym]||sym.replace('USDT',''), price:+v.c[0], vol:(+v.v[1])*(+v.c[0])
        }));
      }
    };

    const fn = endpoints[exchange];
    if (!fn) return;

    const poll = async () => {
      try {
        const results = await fn();
        results.forEach(({ coin, price, vol }) => {
          if (COINS.includes(coin) && price > 0) {
            this.emit('priceUpdate', { coin, exchange, price, vol });
          }
        });
        this._emitStatus(exchange, 'ok');
      } catch(e) {
        this._emitStatus(exchange, 'err');
      }
    };

    poll(); // Run immediately
    this.timers[exchange] = setInterval(poll, 5000); // Then every 5s
  }

  _emitStatus(exchange, status) {
    this.emit('exchangeStatus', { exchange, status });
  }
}

module.exports = PriceEngine;
