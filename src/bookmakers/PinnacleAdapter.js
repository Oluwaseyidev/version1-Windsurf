/**
 * PinnacleAdapter.js
 * Adapter for Pinnacle Sports - Sharp bookmaker with high limits
 */

const BookmakerAdapter = require('./BookmakerAdapter');

class PinnacleAdapter extends BookmakerAdapter {
  constructor(config = {}) {
    super('Pinnacle', {
      baseUrl: 'https://api.pinnacle.com',
      rateLimitMs: 500,
      ...config
    });
    
    this.sportIds = {
      'Soccer': 29,
      'Basketball': 4,
      'Tennis': 33,
      'Baseball': 3,
      'Ice Hockey': 19,
      'American Football': 15,
      'Rugby': 26,
      'Cricket': 22,
      'Esports': 12,
      'MMA': 24
    };
  }
  
  async init() {
    this.log('Initializing Pinnacle adapter...');
    
    if (!this.config.apiKey || !this.config.apiSecret) {
      this.log('No API credentials provided - using demo mode', 'warn');
      this.demoMode = true;
    } else {
      this.demoMode = false;
    }
    
    this.isConnected = true;
    this.log('Pinnacle adapter initialized');
    return true;
  }
  
  async start() {
    if (!this.isConnected) {
      throw new Error('Adapter not initialized');
    }
    
    this.log('Starting Pinnacle feed...');
    
    // Start polling for odds
    this.pollOdds();
    this.rateLimiter = setInterval(() => this.pollOdds(), 2000);
    
    this.emit('started');
  }
  
  async stop() {
    this.log('Stopping Pinnacle feed...');
    await super.stop();
    this.emit('stopped');
  }
  
  async pollOdds() {
    try {
      const sports = ['Soccer', 'Basketball', 'Tennis', 'Baseball', 'Ice Hockey'];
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
      const data = await this.request('GET', '/v3/sports', null, {
        'X-API-KEY': this.config.apiKey
      });
      
      return this.transformPinnacleData(data);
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
      const sportId = this.sportIds[sport];
      if (!sportId) {
        this.log(`Unknown sport: ${sport}`, 'warn');
        return [];
      }
      
      // Get fixtures
      const fixtures = await this.request('GET', `/v2/fixtures?sportId=${sportId}`, null, {
        'X-API-KEY': this.config.apiKey
      });
      
      // Get odds
      const odds = await this.request('GET', `/v3/odds?sportId=${sportId}&oddsFormat=DECIMAL`, null, {
        'X-API-KEY': this.config.apiKey
      });
      
      return this.transformPinnacleData(fixtures, odds, sport);
    } catch (error) {
      this.log(`Fetch odds by sport error: ${error.message}`, 'error');
      return [];
    }
  }
  
  transformPinnacleData(fixtures, odds, sport) {
    const events = [];
    const oddsMap = new Map();
    
    // Build odds lookup map
    if (odds && odds.leagues) {
      for (const league of odds.leagues) {
        for (const event of league.events || []) {
          oddsMap.set(event.id, event);
        }
      }
    }
    
    // Match fixtures with odds
    if (fixtures && fixtures.leagues) {
      for (const league of fixtures.leagues) {
        for (const event of league.events || []) {
          const eventOdds = oddsMap.get(event.id);
          if (!eventOdds) continue;
          
          const transformed = {
            id: `pin-${event.id}`,
            name: `${event.home} vs ${event.away}`,
            sport: sport || 'Unknown',
            league: league.name,
            country: league.home || 'International',
            startTime: event.starts,
            source: 'Pinnacle',
            markets: []
          };
          
          // Extract 1X2 odds
          if (eventOdds.periods && eventOdds.periods[0]) {
            const period = eventOdds.periods[0];
            
            if (period.moneyline) {
              transformed.markets.push({
                type: '1X2',
                label: 'Match Result',
                line: null,
                outcomes: [
                  {
                    name: '1',
                    label: 'Home',
                    odds: [{ bookmaker: 'Pinnacle', odds: period.moneyline.home }]
                  },
                  {
                    name: 'X',
                    label: 'Draw',
                    odds: [{ bookmaker: 'Pinnacle', odds: period.moneyline.draw }]
                  },
                  {
                    name: '2',
                    label: 'Away',
                    odds: [{ bookmaker: 'Pinnacle', odds: period.moneyline.away }]
                  }
                ]
              });
            }
            
            // Extract Asian Handicap
            if (period.spreads) {
              for (const spread of period.spreads) {
                transformed.markets.push({
                  type: 'Asian Handicap',
                  label: `AH ${spread.hdp}`,
                  line: spread.hdp,
                  outcomes: [
                    {
                      name: 'H1',
                      label: 'Home',
                      odds: [{ bookmaker: 'Pinnacle', odds: spread.home }]
                    },
                    {
                      name: 'H2',
                      label: 'Away',
                      odds: [{ bookmaker: 'Pinnacle', odds: spread.away }]
                    }
                  ]
                });
              }
            }
            
            // Extract Over/Under
            if (period.totals) {
              for (const total of period.totals) {
                transformed.markets.push({
                  type: 'Over/Under',
                  label: `O/U ${total.points}`,
                  line: total.points,
                  outcomes: [
                    {
                      name: 'Over',
                      label: 'Over',
                      odds: [{ bookmaker: 'Pinnacle', odds: total.over }]
                    },
                    {
                      name: 'Under',
                      label: 'Under',
                      odds: [{ bookmaker: 'Pinnacle', odds: total.under }]
                    }
                  ]
                });
              }
            }
          }
          
          if (transformed.markets.length > 0) {
            events.push(transformed);
          }
        }
      }
    }
    
    return events;
  }
  
  generateDemoOdds(sport = 'Soccer') {
    // Generate realistic demo odds for testing
    const demoEvents = [
      {
        id: 'demo-1',
        name: 'Manchester United vs Liverpool',
        sport: 'Football',
        league: 'Premier League',
        country: 'United Kingdom',
        startTime: new Date(Date.now() + 3600000).toISOString(),
        source: 'Pinnacle',
        markets: [
          {
            type: '1X2',
            label: 'Match Result',
            outcomes: [
              { name: '1', label: 'Home', odds: [{ bookmaker: 'Pinnacle', odds: 2.85 }] },
              { name: 'X', label: 'Draw', odds: [{ bookmaker: 'Pinnacle', odds: 3.40 }] },
              { name: '2', label: 'Away', odds: [{ bookmaker: 'Pinnacle', odds: 2.55 }] }
            ]
          },
          {
            type: 'Over/Under',
            label: 'O/U 2.5',
            line: 2.5,
            outcomes: [
              { name: 'Over', label: 'Over', odds: [{ bookmaker: 'Pinnacle', odds: 1.95 }] },
              { name: 'Under', label: 'Under', odds: [{ bookmaker: 'Pinnacle', odds: 1.90 }] }
            ]
          }
        ]
      },
      {
        id: 'demo-2',
        name: 'Real Madrid vs Barcelona',
        sport: 'Football',
        league: 'La Liga',
        country: 'Spain',
        startTime: new Date(Date.now() + 7200000).toISOString(),
        source: 'Pinnacle',
        markets: [
          {
            type: '1X2',
            label: 'Match Result',
            outcomes: [
              { name: '1', label: 'Home', odds: [{ bookmaker: 'Pinnacle', odds: 2.40 }] },
              { name: 'X', label: 'Draw', odds: [{ bookmaker: 'Pinnacle', odds: 3.60 }] },
              { name: '2', label: 'Away', odds: [{ bookmaker: 'Pinnacle', odds: 2.80 }] }
            ]
          }
        ]
      },
      {
        id: 'demo-3',
        name: 'Lakers vs Warriors',
        sport: 'Basketball',
        league: 'NBA',
        country: 'United States',
        startTime: new Date(Date.now() + 1800000).toISOString(),
        source: 'Pinnacle',
        markets: [
          {
            type: 'Asian Handicap',
            label: 'Spread -4.5',
            line: -4.5,
            outcomes: [
              { name: 'H1', label: 'Lakers -4.5', odds: [{ bookmaker: 'Pinnacle', odds: 1.95 }] },
              { name: 'H2', label: 'Warriors +4.5', odds: [{ bookmaker: 'Pinnacle', odds: 1.90 }] }
            ]
          },
          {
            type: 'Over/Under',
            label: 'O/U 220.5',
            line: 220.5,
            outcomes: [
              { name: 'Over', label: 'Over', odds: [{ bookmaker: 'Pinnacle', odds: 1.91 }] },
              { name: 'Under', label: 'Under', odds: [{ bookmaker: 'Pinnacle', odds: 1.94 }] }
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

module.exports = PinnacleAdapter;
