/**
 * BookmakerManager.js
 * Manages all bookmaker adapters and coordinates data collection
 */

const EventEmitter = require('eventemitter3');
const PinnacleAdapter = require('./PinnacleAdapter');
const BetfairAdapter = require('./BetfairAdapter');

class BookmakerManager extends EventEmitter {
  constructor(config = {}) {
    super();
    
    this.config = {
      demoMode: config.demoMode || false,
      ...config
    };
    
    // Initialize adapters
    this.adapters = new Map();
    this.oddsCache = new Map();
    this.isRunning = false;
    
    // Statistics
    this.stats = {
      totalEvents: 0,
      totalMarkets: 0,
      lastUpdate: null,
      bookmakerStatus: {}
    };
  }
  
  /**
   * Initialize all bookmaker adapters
   */
  async init() {
    console.log('[BookmakerManager] Initializing adapters...');
    
    // Pinnacle
    const pinnacle = new PinnacleAdapter({
      apiKey: process.env.PINNACLE_API_KEY,
      apiSecret: process.env.PINNACLE_API_SECRET,
      demoMode: this.config.demoMode
    });
    
    pinnacle.on('odds', (events) => this.handleOddsUpdate('Pinnacle', events));
    pinnacle.on('error', (err) => this.handleAdapterError('Pinnacle', err));
    
    await pinnacle.init();
    this.adapters.set('Pinnacle', pinnacle);
    
    // Betfair Exchange
    const betfair = new BetfairAdapter({
      appKey: process.env.BETFAIR_APP_KEY,
      sessionKey: process.env.BETFAIR_SESSION_KEY,
      demoMode: this.config.demoMode
    });
    
    betfair.on('odds', (events) => this.handleOddsUpdate('Betfair Exchange', events));
    betfair.on('error', (err) => this.handleAdapterError('Betfair Exchange', err));
    
    await betfair.init();
    this.adapters.set('Betfair Exchange', betfair);
    
    // Other bookmakers - initialize in demo mode for now
    const otherBookmakers = [
      'SBOBET', 'Matchbook', 'Smarkets', 'Betdaq', 'IBCbet',
      '3et', 'SingBet', 'ISN', 'IPM', 'Longma', 
      'Marathonbet', '12Bet', 'Dafabet', '188Bet'
    ];
    
    for (const name of otherBookmakers) {
      this.stats.bookmakerStatus[name] = {
        connected: false,
        demoMode: true,
        lastUpdate: null,
        events: 0
      };
    }
    
    this.emit('initialized', { 
      adapters: Array.from(this.adapters.keys()),
      count: this.adapters.size 
    });
    
    console.log(`[BookmakerManager] Initialized ${this.adapters.size} adapters`);
  }
  
  /**
   * Start all adapters
   */
  async start() {
    if (this.isRunning) return;
    
    this.isRunning = true;
    console.log('[BookmakerManager] Starting all adapters...');
    
    for (const [name, adapter] of this.adapters) {
      try {
        await adapter.start();
        this.stats.bookmakerStatus[name] = {
          connected: true,
          demoMode: adapter.demoMode || false,
          lastUpdate: Date.now(),
          events: 0
        };
        console.log(`[BookmakerManager] Started ${name}`);
      } catch (error) {
        console.error(`[BookmakerManager] Failed to start ${name}:`, error.message);
        this.stats.bookmakerStatus[name] = {
          connected: false,
          error: error.message
        };
      }
    }
    
    // Start generating demo data for other bookmakers
    this.startDemoDataGeneration();
    
    this.emit('started');
  }
  
  /**
   * Stop all adapters
   */
  async stop() {
    this.isRunning = false;
    
    for (const [name, adapter] of this.adapters) {
      try {
        await adapter.stop();
        console.log(`[BookmakerManager] Stopped ${name}`);
      } catch (error) {
        console.error(`[BookmakerManager] Error stopping ${name}:`, error.message);
      }
    }
    
    this.adapters.clear();
    this.emit('stopped');
  }
  
  /**
   * Handle odds update from an adapter
   */
  handleOddsUpdate(bookmaker, events) {
    this.oddsCache.set(bookmaker, {
      events,
      timestamp: Date.now()
    });
    
    // Update stats
    if (this.stats.bookmakerStatus[bookmaker]) {
      this.stats.bookmakerStatus[bookmaker].events = events.length;
      this.stats.bookmakerStatus[bookmaker].lastUpdate = Date.now();
    }
    
    this.stats.lastUpdate = Date.now();
    
    // Emit for processing
    this.emit('odds', { bookmaker, events });
  }
  
  /**
   * Handle adapter error
   */
  handleAdapterError(bookmaker, error) {
    console.error(`[BookmakerManager] Error from ${bookmaker}:`, error.message);
    
    if (this.stats.bookmakerStatus[bookmaker]) {
      this.stats.bookmakerStatus[bookmaker].error = error.message;
      this.stats.bookmakerStatus[bookmaker].connected = false;
    }
    
    this.emit('adapterError', { bookmaker, error });
  }
  
  /**
   * Generate demo data for other bookmakers
   */
  startDemoDataGeneration() {
    // Generate demo odds every 3 seconds for variety
    setInterval(() => {
      if (!this.isRunning) return;
      
      const demoBookmakers = [
        'SBOBET', 'Marathonbet', '12Bet', 'Smarkets', 'Matchbook'
      ];
      
      for (const bookmaker of demoBookmakers) {
        const demoEvents = this.generateDemoOddsForBookmaker(bookmaker);
        this.handleOddsUpdate(bookmaker, demoEvents);
      }
    }, 3000);
  }
  
  /**
   * Generate demo odds with slight variations for different bookmakers
   */
  generateDemoOddsForBookmaker(bookmaker) {
    const baseEvents = [
      {
        name: 'Manchester United vs Liverpool',
        sport: 'Football',
        league: 'Premier League',
        country: 'United Kingdom'
      },
      {
        name: 'Real Madrid vs Barcelona',
        sport: 'Football',
        league: 'La Liga',
        country: 'Spain'
      },
      {
        name: 'Lakers vs Warriors',
        sport: 'Basketball',
        league: 'NBA',
        country: 'United States'
      },
      {
        name: 'Alcaraz vs Djokovic',
        sport: 'Tennis',
        league: 'Wimbledon',
        country: 'United Kingdom'
      }
    ];
    
    const baseOdds = {
      'Pinnacle': { home: 2.85, draw: 3.40, away: 2.55 },
      'Betfair Exchange': { home: 2.92, draw: 3.35, away: 2.48 },
      'SBOBET': { home: 2.80, draw: 3.45, away: 2.60 },
      'Marathonbet': { home: 2.88, draw: 3.38, away: 2.52 },
      '12Bet': { home: 2.82, draw: 3.42, away: 2.58 },
      'Smarkets': { home: 2.90, draw: 3.36, away: 2.50 },
      'Matchbook': { home: 2.87, draw: 3.39, away: 2.53 },
      'Betdaq': { home: 2.89, draw: 3.37, away: 2.51 },
      'IBCbet': { home: 2.78, draw: 3.48, away: 2.62 },
      '3et': { home: 2.91, draw: 3.34, away: 2.49 },
      'SingBet': { home: 2.84, draw: 3.41, away: 2.56 },
      'ISN': { home: 2.86, draw: 3.43, away: 2.54 },
      'IPM': { home: 2.83, draw: 3.44, away: 2.57 },
      'Longma': { home: 2.79, draw: 3.46, away: 2.61 },
      'Dafabet': { home: 2.81, draw: 3.47, away: 2.59 },
      '188Bet': { home: 2.77, draw: 3.50, away: 2.63 }
    };
    
    const odds = baseOdds[bookmaker] || baseOdds['Pinnacle'];
    
    // Add some random variation
    const variance = () => 1 + (Math.random() * 0.04 - 0.02); // ±2%
    
    return baseEvents.map((base, idx) => ({
      id: `${bookmaker.toLowerCase().replace(/\s+/g, '-')}-demo-${idx}`,
      name: base.name,
      sport: base.sport,
      league: base.league,
      country: base.country,
      startTime: new Date(Date.now() + 3600000 + (idx * 1800000)).toISOString(),
      source: bookmaker,
      markets: [
        {
          type: '1X2',
          label: 'Match Result',
          line: null,
          outcomes: [
            { name: '1', label: 'Home', odds: [{ bookmaker, odds: +(odds.home * variance()).toFixed(3) }] },
            { name: 'X', label: 'Draw', odds: [{ bookmaker, odds: +(odds.draw * variance()).toFixed(3) }] },
            { name: '2', label: 'Away', odds: [{ bookmaker, odds: +(odds.away * variance()).toFixed(3) }] }
          ]
        }
      ]
    }));
  }
  
  /**
   * Get all current odds from cache
   */
  getAllOdds() {
    const allEvents = [];
    
    for (const [bookmaker, data] of this.oddsCache) {
      allEvents.push(...(data.events || []));
    }
    
    return allEvents;
  }
  
  /**
   * Get status of all bookmakers
   */
  getStatus() {
    return {
      isRunning: this.isRunning,
      adapters: Array.from(this.adapters.keys()),
      stats: this.stats
    };
  }
}

module.exports = BookmakerManager;
