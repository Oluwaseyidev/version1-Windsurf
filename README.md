# ArbiScan Pro v4 — Backend

High-performance Node.js arbitrage backend with:
- WebSocket connections to 9 exchanges simultaneously (sub-second price updates)
- Arbitrage detector running every 2 seconds
- Semi-auto and Full-auto bot engine
- SQLite database for trade history
- Telegram alerts (works even when browser is closed)
- REST API for frontend
- Full rate-limit protection and safety guards

---

## FOLDER STRUCTURE

```
arbiscan-backend/
├── server.js               ← Main entry point (start here)
├── .env.example            ← Copy to .env and fill in your keys
├── package.json
├── routes.js               ← REST API endpoints
├── core/
│   ├── priceEngine.js      ← WebSocket connections to all exchanges
│   └── arbDetector.js      ← Finds arbitrage opportunities every 2s
├── bot/
│   └── engine.js           ← Trade execution (semi + full auto)
├── db/
│   └── database.js         ← SQLite database (auto-created)
├── notifications/
│   └── telegram.js         ← Telegram bot alerts
└── data/
    └── arbiscan.db         ← Created automatically on first run
```

---

## SETUP — LOCAL (Your Laptop)

### Step 1: Install Node.js
Download from https://nodejs.org — get version 18 or higher.
Check it works: open terminal and run:
```
node --version
```
Should print v18.x.x or higher.

### Step 2: Install dependencies
Open terminal in the arbiscan-backend folder and run:
```
npm install
```
This downloads all libraries. Takes 1-2 minutes.

### Step 3: Configure your .env file
```
cp .env.example .env
```
Open `.env` in any text editor and fill in:
- Your Telegram bot token + chat ID (for alerts)
- Exchange API keys (only needed for Full-Auto mode)
- Leave everything else as default to start

### Step 4: Start the server
```
npm start
```
Or for auto-restart on code changes:
```
npm run dev
```

You will see:
```
[time] Database initialised
[time] Price engine started
[time] Arbitrage detector started
[time] Server running on http://localhost:3001
[time] WebSocket server on ws://localhost:3001
```

### Step 5: Connect the frontend
Open your `arbiscan-v4-index.html` frontend file and add this to the top of the `<script>` section:

```javascript
// Connect to backend WebSocket
const backendWS = new WebSocket('ws://localhost:3001');
backendWS.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.type === 'opportunities') {
    spatialData = msg.data;
    renderSpatial();
    updateStats();
  }
  if (msg.type === 'price') {
    // Real-time price tick — update display
  }
  if (msg.type === 'fundingRates') {
    fundingData = msg.data;
    renderFunding();
  }
};
```

---

## SETUP — VPS (Server)

Recommended: DigitalOcean $6/month droplet, Ubuntu 22.04.
The closer your server is to exchange data centers, the faster you are.
Best locations: Singapore (for Asian exchanges), Frankfurt (for European), Tokyo.

### Step 1: SSH into your VPS
```
ssh root@your-vps-ip
```

### Step 2: Install Node.js
```
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs
```

### Step 3: Upload your files
On your laptop, from the arbiscan-backend folder:
```
scp -r . root@your-vps-ip:/root/arbiscan-backend/
```

### Step 4: Install + configure
```
cd /root/arbiscan-backend
npm install
cp .env.example .env
nano .env  # fill in your keys
```

### Step 5: Run with PM2 (keeps it alive forever)
```
npm install -g pm2
pm2 start server.js --name arbiscan
pm2 startup  # makes it restart on server reboot
pm2 save
```

Check logs:
```
pm2 logs arbiscan
```

### Step 6: Open port 3001 (firewall)
```
ufw allow 3001
```

Then in your frontend, change `localhost` to your VPS IP:
```javascript
const backendWS = new WebSocket('ws://YOUR_VPS_IP:3001');
```

---

## API ENDPOINTS

Once running, test these in your browser:

| Endpoint | What it returns |
|---|---|
| GET /api/status | Server health, uptime, bot status |
| GET /api/prices | All current prices from all exchanges |
| GET /api/opportunities | Top arb opportunities right now |
| GET /api/opportunities/spread/BTC | BTC spread history for chart |
| GET /api/funding | Live funding rates |
| GET /api/trades | Your trade history from DB |
| GET /api/trades/stats | Total profit, win rate stats |
| POST /api/bot/start | Start the bot |
| POST /api/bot/stop | Stop the bot |
| POST /api/bot/config | Update bot settings |

---

## BOT MODES

Set in `.env` as `BOT_MODE`:

**monitor** — Bot watches and alerts only. No trades placed. Safe to run always.

**semi** — Bot finds opportunities, logs them, sends Telegram alerts with deep links. You click the link and execute manually. Best mode to start with.

**full** — Bot executes real trades automatically via exchange API. Requires valid API keys. Use `BOT_MAX_CAPITAL=50` to start small.

---

## SAFETY RULES (built into bot engine)

- Max capital per trade: `BOT_MAX_CAPITAL` (default $100)
- Max capital per hour: `MAX_HOURLY_CAPITAL` (default $500)
- Max open positions at once: `MAX_OPEN_POSITIONS` (default 3)
- Auto-stop if losses exceed: `LOSS_LIMIT` (default $50)
- Rejects any spread above 10% (data error protection)
- Requires minimum liquidity: `MIN_LIQUIDITY` (default $500K)
- 2-minute cooldown per coin (prevents duplicate execution)
- NEVER enable withdrawal permissions on API keys

---

## EXCHANGE API KEY SETUP

### Binance
1. Login → Profile → API Management
2. Create API → Label: "ArbiScan"
3. Enable: Spot & Margin Trading ONLY
4. Set IP restriction to your server/laptop IP
5. DISABLE: Withdrawals, Futures, Options

### Bybit
1. Login → Account → API
2. Create New Key
3. Enable: Trade (Spot) ONLY
4. Set IP restriction

### KuCoin
1. Login → API Management
2. Create API → set passphrase (save this)
3. Enable: Trade ONLY

---

## TROUBLESHOOTING

**"Cannot find module 'ccxt'"**
Run: `npm install`

**WebSocket connections failing**
Some exchange WebSockets require a VPN from certain regions. The backend automatically falls back to REST polling if WS fails.

**"Rate limit exceeded"**
Reduce poll frequency or add more delays. Exchange rate limits are per IP.

**Telegram not working**
Make sure you messaged your bot at least once before testing. Check token has no spaces.

---

Built with: Node.js, ccxt, ws, express, better-sqlite3, node-telegram-bot-api
