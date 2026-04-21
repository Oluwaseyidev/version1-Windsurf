/**
 * server.js
 * Main server entry point
 * Express REST API + WebSocket server for real-time updates
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const http = require('http');
const WebSocket = require('ws');
const chalk = require('chalk');
const path = require('path');

// Core modules
const BookmakerManager = require('./bookmakers/BookmakerManager');
const DataPipeline = require('./core/DataPipeline');
const ArbitrageEngine = require('./core/ArbitrageEngine');
const Database = require('./database/Database');
const routes = require('./routes/api');
const setupWebSocket = require('./websocket/handler');

class ArbitrageServer {
  constructor() {
    this.app = express();
    this.server = http.createServer(this.app);
    this.wss = new WebSocket.Server({ server: this.server });
    
    this.port = process.env.PORT || 3001;
    
    // Initialize core components
    this.bookmakerManager = new BookmakerManager({ demoMode: true });
    this.dataPipeline = new DataPipeline();
    this.arbitrageEngine = new ArbitrageEngine({
      minProfitPercent: parseFloat(process.env.MIN_PROFIT) || 0.5,
      opportunityTTLSeconds: 300
    });
    
    this.db = new Database();
    
    // State
    this.state = {
      isRunning: false,
      startTime: null,
      clients: new Set(),
      stats: {
        connections: 0,
        opportunities: 0,
        events: 0
      }
    };
    
    this.setupMiddleware();
    this.setupRoutes();
    this.setupWebSocket();
    this.setupEventHandlers();
  }
  
  setupMiddleware() {
    this.app.use(cors({ 
      origin: process.env.FRONTEND_URL || '*',
      credentials: true
    }));
    this.app.use(express.json());
    this.app.use(express.urlencoded({ extended: true }));
    
    // Serve static files from client build in production
    if (process.env.NODE_ENV === 'production') {
      this.app.use(express.static(path.join(__dirname, '../client/build')));
    }
  }
  
  setupRoutes() {
    this.app.use('/api', routes);
    
    // Health check
    this.app.get('/health', (req, res) => {
      res.json({
        status: 'ok',
        uptime: process.uptime(),
        timestamp: new Date().toISOString()
      });
    });
    
    // Serve React app in production
    if (process.env.NODE_ENV === 'production') {
      this.app.get('*', (req, res) => {
        res.sendFile(path.join(__dirname, '../client/build/index.html'));
      });
    }
  }
  
  setupWebSocket() {
    this.wss.on('connection', (ws, req) => {
      this.handleWebSocketConnection(ws, req);
    });
  }
  
  handleWebSocketConnection(ws, req) {
    this.state.clients.add(ws);
    this.state.stats.connections = this.state.clients.size;
    
    console.log(chalk.green(`[WS] Client connected. Total: ${this.state.clients.size}`));
    
    // Send initial data
    ws.send(JSON.stringify({
      type: 'init',
      data: {
        opportunities: this.arbitrageEngine.getActiveOpportunities(),
        stats: this.getSystemStats(),
        filters: {
          sports: this.dataPipeline.getSports(),
          countries: this.dataPipeline.getCountries(),
          leagues: this.dataPipeline.getLeagues()
        }
      }
    }));
    
    // Handle messages
    ws.on('message', (message) => {
      try {
        const data = JSON.parse(message);
        this.handleClientMessage(ws, data);
      } catch (error) {
        ws.send(JSON.stringify({
          type: 'error',
          message: 'Invalid JSON'
        }));
      }
    });
    
    // Handle close
    ws.on('close', () => {
      this.state.clients.delete(ws);
      this.state.stats.connections = this.state.clients.size;
      console.log(chalk.yellow(`[WS] Client disconnected. Total: ${this.state.clients.size}`));
    });
    
    // Handle errors
    ws.on('error', (error) => {
      console.error(chalk.red('[WS] Error:'), error.message);
      this.state.clients.delete(ws);
    });
  }
  
  handleClientMessage(ws, data) {
    switch (data.type) {
      case 'ping':
        ws.send(JSON.stringify({ type: 'pong', timestamp: Date.now() }));
        break;
        
      case 'subscribe':
        // Client subscribing to specific filters
        ws.subscriptions = data.filters || {};
        ws.send(JSON.stringify({
          type: 'subscribed',
          filters: ws.subscriptions
        }));
        break;
        
      case 'getOpportunities':
        const opps = this.arbitrageEngine.getActiveOpportunities(data.filters || {});
        ws.send(JSON.stringify({
          type: 'opportunities',
          data: opps
        }));
        break;
        
      case 'calculate':
        // Handle calculator request
        const result = this.handleCalculation(data.params);
        ws.send(JSON.stringify({
          type: 'calculation',
          result
        }));
        break;
        
      case 'filter':
        // Update filters and send filtered opportunities
        const filtered = this.arbitrageEngine.getActiveOpportunities(data.filters);
        ws.send(JSON.stringify({
          type: 'opportunities',
          data: filtered
        }));
        break;
        
      default:
        ws.send(JSON.stringify({
          type: 'error',
          message: `Unknown message type: ${data.type}`
        }));
    }
  }
  
  handleCalculation(params) {
    const { type, odds, totalStake, bankroll } = params;
    
    if (type === '2-way') {
      return this.arbitrageEngine.calculateTwoWayStakes(odds.odds1, odds.odds2, totalStake || bankroll || 1000);
    } else if (type === '3-way') {
      return this.arbitrageEngine.calculateThreeWayStakes(odds.odds1, odds.odds2, odds.odds3, totalStake || bankroll || 1000);
    }
    
    return { error: 'Invalid calculation type' };
  }
  
  setupEventHandlers() {
    // Bookmaker odds -> Data Pipeline
    this.bookmakerManager.on('odds', ({ bookmaker, events }) => {
      this.dataPipeline.ingest(bookmaker, events);
    });
    
    // Data Pipeline -> Arbitrage Engine
    this.dataPipeline.on('processed', (events) => {
      this.arbitrageEngine.processEvents(events);
      this.state.stats.events = events.length;
    });
    
    // Arbitrage Engine -> WebSocket broadcast
    this.arbitrageEngine.on('newOpportunity', (opp) => {
      this.broadcast({ type: 'newOpportunity', data: opp });
      this.db.saveOpportunity(opp);
      this.state.stats.opportunities = this.arbitrageEngine.opportunities.size;
    });
    
    this.arbitrageEngine.on('updatedOpportunity', (opp) => {
      this.broadcast({ type: 'updatedOpportunity', data: opp });
    });
    
    this.arbitrageEngine.on('expiredOpportunity', (opp) => {
      this.broadcast({ type: 'expiredOpportunity', data: { id: opp.id } });
    });
    
    this.arbitrageEngine.on('scanComplete', (stats) => {
      this.broadcast({ type: 'stats', data: this.getSystemStats() });
    });
  }
  
  broadcast(message) {
    const data = JSON.stringify(message);
    
    for (const client of this.state.clients) {
      if (client.readyState === WebSocket.OPEN) {
        // Check if client has subscriptions
        if (client.subscriptions && message.type === 'newOpportunity') {
          if (this.matchesSubscriptions(message.data, client.subscriptions)) {
            client.send(data);
          }
        } else {
          client.send(data);
        }
      }
    }
  }
  
  matchesSubscriptions(opportunity, subscriptions) {
    if (!subscriptions) return true;
    
    if (subscriptions.country && opportunity.event.country !== subscriptions.country) {
      return false;
    }
    if (subscriptions.sport && opportunity.event.sport !== subscriptions.sport) {
      return false;
    }
    if (subscriptions.league && opportunity.event.league !== subscriptions.league) {
      return false;
    }
    if (subscriptions.minProfit && opportunity.profit < subscriptions.minProfit) {
      return false;
    }
    
    return true;
  }
  
  getSystemStats() {
    return {
      uptime: this.state.startTime ? Date.now() - this.state.startTime : 0,
      connections: this.state.stats.connections,
      activeOpportunities: this.arbitrageEngine.opportunities.size,
      totalEvents: this.dataPipeline.events.size,
      pipeline: this.dataPipeline.getStats(),
      arbitrage: this.arbitrageEngine.getStats(),
      bookmakers: this.bookmakerManager.getStatus()
    };
  }
  
  async start() {
    try {
      console.log(chalk.cyan('\n╔════════════════════════════════════════════╗'));
      console.log(chalk.cyan('║    MAD Arb Scanner Pro v5.0 — Backend       ║'));
      console.log(chalk.cyan('║    High-Performance Arbitrage System        ║'));
      console.log(chalk.cyan('╚════════════════════════════════════════════╝\n'));
      
      // Initialize database
      await this.db.init();
      console.log(chalk.green('[DB] Database initialized'));
      
      // Initialize bookmaker manager
      await this.bookmakerManager.init();
      console.log(chalk.green('[Bookmakers] Manager initialized'));
      
      // Start data pipeline
      this.dataPipeline.start();
      console.log(chalk.green('[Pipeline] Data pipeline started'));
      
      // Start arbitrage engine
      this.arbitrageEngine.start();
      console.log(chalk.green('[Engine] Arbitrage engine started'));
      
      // Start bookmakers
      await this.bookmakerManager.start();
      console.log(chalk.green('[Bookmakers] Feeds started'));
      
      // Start HTTP server
      this.server.listen(this.port, () => {
        this.state.isRunning = true;
        this.state.startTime = Date.now();
        
        console.log(chalk.green(`\n[Server] Running on http://localhost:${this.port}`));
        console.log(chalk.cyan(`[WebSocket] Available on ws://localhost:${this.port}`));
        console.log(chalk.cyan(`[API] REST API at http://localhost:${this.port}/api`));
        console.log(chalk.cyan(`[Health] Check at http://localhost:${this.port}/health`));
        
        console.log(chalk.yellow('\nSystem Status:'));
        console.log(chalk.yellow('  Min Profit Threshold: ' + (process.env.MIN_PROFIT || 0.5) + '%'));
        console.log(chalk.yellow('  Demo Mode: ' + (process.env.DEMO_MODE !== 'false')));
        console.log(chalk.yellow('  WebSocket Clients: 0'));
        console.log(chalk.yellow('\nWaiting for arbitrage opportunities...\n'));
      });
      
    } catch (error) {
      console.error(chalk.red('[Server] Fatal error:'), error);
      process.exit(1);
    }
  }
  
  async stop() {
    console.log(chalk.yellow('\n[Server] Shutting down...'));
    
    this.state.isRunning = false;
    
    // Stop all components
    await this.bookmakerManager.stop();
    this.dataPipeline.stop();
    this.arbitrageEngine.stop();
    
    // Close WebSocket connections
    for (const client of this.state.clients) {
      client.close();
    }
    
    // Close server
    this.server.close(() => {
      console.log(chalk.green('[Server] Shut down complete'));
      process.exit(0);
    });
  }
}

// Start server
const server = new ArbitrageServer();

// Handle graceful shutdown
process.on('SIGTERM', () => server.stop());
process.on('SIGINT', () => server.stop());

// Start if this file is run directly
if (require.main === module) {
  server.start();
}

module.exports = ArbitrageServer;
