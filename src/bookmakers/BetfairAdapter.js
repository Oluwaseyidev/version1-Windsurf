/**
 * BetfairAdapter.js
 * Adapter for Betfair Exchange - Exchange with commission
 */

const BookmakerAdapter = require('./BookmakerAdapter');

class BetfairAdapter extends BookmakerAdapter {
  constructor(config = {}) {
    super('Betfair Exchange', {
      baseUrl: 'https://api.betfair.com/exchange/betting/rest/v1.0',
      rateLimitMs: 200,
      ...config
    });
    
    this.sessionToken = null;
    this.appKey = config.appKey || null;
    this.sessionKey = config.sessionKey || null;
    
    this.eventTypeIds = {
      'Soccer': 1,
      'Tennis': 2,
      'Golf': 3,
      'Cricket': 4,
      'Rugby': 5,
      'Basketball': 7522,
      'Baseball': 7511,
      'Ice Hockey': 7524,
      'American Football': 6423
    };
  }
  
  async init() {
    this.log('Initializing Betfair adapter...');
    
    if (!this.appKey || !this.sessionKey) {
      this.log('No API credentials - using demo mode', 'warn');
      this.demoMode = true;
      this.isConnected = true;
      return true;
    }
    
    try {
      // Test connection with listEventTypes
      const result = await this.request('POST', '/listEventTypes/', {
        filter: {}
      }, {
        'X-Application': this.appKey,
        'X-Authentication': this.sessionKey
      });
      
      this.isConnected = true;
      this.log('Betfair adapter initialized successfully');
      return true;
    } catch (error) {
      this.log(`Initialization failed: ${error.message}`, 'error');
      this.demoMode = true;
      this.isConnected = true;
      return true;
    }
  }
  
  async start() {
    if (!this.isConnected) {
      throw new Error('Adapter not initialized');
    }
    
    this.log('Starting Betfair feed...');
    this.pollOdds();
    this.rateLimiter = setInterval(() => this.pollOdds(), 1500);
    this.emit('started');
  }
  
  async stop() {
    this.log('Stopping Betfair feed...');
    await super.stop();
    this.emit('stopped');
  }
  
  async pollOdds() {
    try {
      const sports = ['Soccer', 'Basketball', 'Tennis', 'Ice Hockey'];
      const allEvents = [];
      
      for (const sport of sports) {
        const events = await this.fetchOddsBySport(sport);
        allEvents.push(...events);
      }
      
      if (allEvents.length > 0) {
        this.emit('odds', allEvents);
      }
    } catch (error) {
      this.log(`Poll error: ${error.message}`, 'error');
      this.emit('error', error);
    }
  }
  
  async fetchOdds() {
    if (this.demoMode) {
      return this.generateDemoOdds();
    }
    
    try {
      const filter = {
        filter: {
          inPlayOnly: false,
          marketTypeCodes: ['MATCH_ODDS', 'OVER_UNDER', 'ASIAN_HANDICAP']
        },
        maxResults: 100,
        marketProjection: ['RUNNER_DESCRIPTION', 'RUNNER_METADATA']
      };
      
      const data = await this.request('POST', '/listMarketCatalogue/', filter, {
        'X-Application': this.appKey,
        'X-Authentication': this.sessionKey
      });
      
      return this.transformBetfairData(data);
    } catch (error) {
      this.log(`Fetch odds error: ${error.message}`, 'error');
      return [];
    }
  }
  
  async fetchOddsBySport(sport) {
    if (this.demoMode) {
      return this.generateDemoOdds(sport);
    }
    
    try {
      const eventTypeId = this.eventTypeIds[sport];
      if (!eventTypeId) {
        this.log(`Unknown sport: ${sport}`, 'warn');
        return [];
      }
      
      // Get market catalogue
      const filter = {
        filter: {
          eventTypeIds: [eventTypeId],
          inPlayOnly: false,
          marketTypeCodes: ['MATCH_ODDS', 'OVER_UNDER', 'ASIAN_HANDICAP']
        },
        maxResults: 50,
        marketProjection: ['EVENT', 'RUNNER_DESCRIPTION', 'COMPETITION', 'MARKET_START_TIME']
      };
      
      const markets = await this.request('POST', '/listMarketCatalogue/', filter, {
        'X-Application': this.appKey,
        'X-Authentication': this.sessionKey
      });
      
      if (!markets || markets.length === 0) {
        return [];
      }
      
      // Get market books (prices)
      const marketIds = markets.map(m => m.marketId);
      const priceFilter = {
        marketIds: marketIds,
        priceProjection: {
          priceData: ['EX_BEST_OFFERS'],
          virtualise: true
        }
      };
      
      const marketBooks = await this.request('POST', '/listMarketBook/', priceFilter, {
        'X-Application': this.appKey,
        'X-Authentication': this.sessionKey
      });
      
      return this.transformBetfairData(markets, marketBooks, sport);
    } catch (error) {
      this.log(`Fetch odds by sport error: ${error.message}`, 'error');
      return [];
    }
  }
  
  transformBetfairData(markets, marketBooks = [], sport) {
    const events = [];
    const priceMap = new Map();
    
    // Build price lookup
    for (const book of marketBooks || []) {
      priceMap.set(book.marketId, book);
    }
    
    for (const market of markets || []) {
      const event = market.event;
      const marketBook = priceMap.get(market.marketId);
      
      if (!event || !marketBook) continue;
      
      const transformed = {
        id: `bf-${event.id || market.marketId}`,
        name: event.name,
        sport: sport || 'Unknown',
        league: market.competition?.name || 'Unknown',
        country: event.countryCode || 'International',
        startTime: market.marketStartTime || event.openDate,
        source: 'Betfair Exchange',
        markets: []
      };
      
      // Transform runners to outcomes
      const outcomes = [];
      for (const runner of market.runners || []) {
        const runnerBook = (marketBook.runners || []).find(r => r.selectionId === runner.selectionId);
        const bestPrice = runnerBook?.ex?.availableToBack?.[0]?.price;
        
        if (bestPrice) {
          outcomes.push({
            name: runner.selectionId?.toString(),
            label: runner.runnerName,
            odds: [{ bookmaker: 'Betfair Exchange', odds: bestPrice }]
          });
        }
      }
      
      if (outcomes.length >= 2) {
        let marketType = 'Other';
        if (market.marketName === 'Match Odds') marketType = '1X2';
        else if (market.marketName?.includes('Over/Under')) marketType = 'Over/Under';
        else if (market.marketName?.includes('Asian Handicap')) marketType = 'Asian Handicap';
        
        transformed.markets.push({
          type: marketType,
          label: market.marketName,
          line: market.line || null,
          outcomes
        });
      }
      
      if (transformed.markets.length > 0) {
        events.push(transformed);
      }
    }
    
    return events;
  }
  
  generateDemoOdds(sport = 'Soccer') {
    // Generate slightly different odds than Pinnacle to create arbitrage opportunities
    const demoEvents = [
      {
        id: 'bf-demo-1',
        name: 'Manchester United vs Liverpool',
        sport: 'Football',
        league: 'Premier League',
        country: 'United Kingdom',
        startTime: new Date(Date.now() + 3600000).toISOString(),
        source: 'Betfair Exchange',
        markets: [
          {
            type: '1X2',
            label: 'Match Odds',
            outcomes: [
              { name: '1', label: 'Manchester United', odds: [{ bookmaker: 'Betfair Exchange', odds: 2.92 }] },
              { name: 'X', label: 'The Draw', odds: [{ bookmaker: 'Betfair Exchange', odds: 3.35 }] },
              { name: '2', label: 'Liverpool', odds: [{ bookmaker: 'Betfair Exchange', odds: 2.48 }] }
            ]
          },
          {
            type: 'Over/Under',
            label: 'Over/Under 2.5 Goals',
            line: 2.5,
            outcomes: [
              { name: 'Over', label: 'Over 2.5', odds: [{ bookmaker: 'Betfair Exchange', odds: 1.98 }] },
              { name: 'Under', label: 'Under 2.5', odds: [{ bookmaker: 'Betfair Exchange', odds: 1.88 }] }
            ]
          }
        ]
      },
      {
        id: 'bf-demo-2',
        name: 'Real Madrid vs Barcelona',
        sport: 'Football',
        league: 'La Liga',
        country: 'Spain',
        startTime: new Date(Date.now() + 7200000).toISOString(),
        source: 'Betfair Exchange',
        markets: [
          {
            type: '1X2',
            label: 'Match Odds',
            outcomes: [
              { name: '1', label: 'Real Madrid', odds: [{ bookmaker: 'Betfair Exchange', odds: 2.45 }] },
              { name: 'X', label: 'The Draw', odds: [{ bookmaker: 'Betfair Exchange', odds: 3.55 }] },
              { name: '2', label: 'Barcelona', odds: [{ bookmaker: 'Betfair Exchange', odds: 2.75 }] }
            ]
          }
        ]
      }
    ];
    
    return sport === 'Soccer' || sport === 'Football'
      ? demoEvents.filter(e => e.sport === 'Football')
      : demoEvents.filter(e => e.sport === sport);
  }
}

module.exports = BetfairAdapter;
