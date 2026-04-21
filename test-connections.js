/**
 * test-connections.js
 * Run this BEFORE starting the main server to verify
 * all exchange connections are working.
 * Usage: node test/test-connections.js
 */

const axios = require('axios');
const chalk = require('chalk');

const TESTS = [
  { name: 'Binance',  url: 'https://api.binance.com/api/v3/ping' },
  { name: 'Bybit',    url: 'https://api.bybit.com/v5/market/time' },
  { name: 'KuCoin',   url: 'https://api.kucoin.com/api/v1/timestamp' },
  { name: 'Gate.io',  url: 'https://api.gateio.ws/api/v4/spot/currencies?limit=1' },
  { name: 'OKX',      url: 'https://www.okx.com/api/v5/public/time' },
  { name: 'MEXC',     url: 'https://api.mexc.com/api/v3/ping' },
  { name: 'Bitget',   url: 'https://api.bitget.com/api/v2/public/time' },
  { name: 'HTX',      url: 'https://api.huobi.pro/v1/common/timestamp' },
  { name: 'Kraken',   url: 'https://api.kraken.com/0/public/Time' },
  { name: 'Binance Futures', url: 'https://fapi.binance.com/fapi/v1/ping' },
];

async function testAll() {
  console.log(chalk.cyan('\n╔══════════════════════════════════╗'));
  console.log(chalk.cyan('║  ArbiScan — Connection Test       ║'));
  console.log(chalk.cyan('╚══════════════════════════════════╝\n'));

  let passed = 0, failed = 0;

  for (const test of TESTS) {
    try {
      const start = Date.now();
      await axios.get(test.url, { timeout: 8000 });
      const ms = Date.now() - start;
      console.log(chalk.green(`  ✅ ${test.name.padEnd(20)} ${ms}ms`));
      passed++;
    } catch(e) {
      console.log(chalk.red(`  ❌ ${test.name.padEnd(20)} FAILED: ${e.message}`));
      failed++;
    }
  }

  console.log('');
  console.log(chalk.cyan(`Results: ${passed}/${TESTS.length} passed`));
  if (failed > 0) {
    console.log(chalk.yellow(`⚠ ${failed} exchange(s) unreachable. Backend will use REST fallback for those.`));
  } else {
    console.log(chalk.green('✅ All exchanges reachable. Backend ready to start.'));
  }
  console.log('');
}

testAll();
