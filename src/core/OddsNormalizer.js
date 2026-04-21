/**
 * OddsNormalizer.js
 * Normalizes odds data from different bookmakers into a standard format
 * Handles odds format conversions and data validation
 */

const { v4: uuidv4 } = require('uuid');

class OddsNormalizer {
  constructor() {
    // Supported bookmakers
    this.supportedBookmakers = [
      'Pinnacle', 'SBOBET', 'Betfair Exchange', 'Matchbook', 'Smarkets',
      'Betdaq', 'IBCbet', '3et', 'SingBet', 'ISN', 'IPM', 'Longma',
      'Marathonbet', '12Bet', 'Dafabet', '188Bet'
    ];
    
    // Sport mappings
    this.sportMappings = {
      'soccer': 'Football',
      'football': 'Football',
      'basketball': 'Basketball',
      'tennis': 'Tennis',
      'baseball': 'Baseball',
      'hockey': 'Ice Hockey',
      'ice_hockey': 'Ice Hockey',
      'american_football': 'American Football',
      'rugby': 'Rugby',
      'cricket': 'Cricket',
      'esports': 'Esports',
      'mma': 'MMA',
      'boxing': 'Boxing',
      'volleyball': 'Volleyball',
      'handball': 'Handball'
    };
    
    // Market type mappings
    this.marketMappings = {
      '1x2': '1X2',
      'match_result': '1X2',
      'moneyline': '1X2',
      'match_winner': '1X2',
      'home_draw_away': '1X2',
      'over_under': 'Over/Under',
      'totals': 'Over/Under',
      'asian_handicap': 'Asian Handicap',
      'handicap': 'Asian Handicap',
      'spread': 'Asian Handicap',
      'both_teams_to_score': 'BTTS',
      'btts': 'BTTS',
      'double_chance': 'Double Chance',
      'draw_no_bet': 'Draw No Bet',
      'correct_score': 'Correct Score'
    };
    
    // Country mappings for standardization
    this.countryMappings = {
      'england': 'United Kingdom',
      'uk': 'United Kingdom',
      'great_britain': 'United Kingdom',
      'usa': 'United States',
      'united_states': 'United States',
      'america': 'United States'
    };
  }
  
  /**
   * Normalize raw odds data from any bookmaker
   * @param {Object} rawData - Raw data from bookmaker API
   * @param {String} bookmaker - Bookmaker name
   * @returns {Array} Normalized events
   */
  normalize(rawData, bookmaker) {
    if (!this.supportedBookmakers.includes(bookmaker)) {
      console.warn(`[OddsNormalizer] Unsupported bookmaker: ${bookmaker}`);
      return [];
    }
    
    try {
      switch (bookmaker) {
        case 'Pinnacle':
          return this.normalizePinnacle(rawData);
        case 'Betfair Exchange':
          return this.normalizeBetfair(rawData);
        case 'Matchbook':
          return this.normalizeMatchbook(rawData);
        case 'Smarkets':
          return this.normalizeSmarkets(rawData);
        case 'Marathonbet':
          return this.normalizeMarathonbet(rawData);
        default:
          return this.normalizeGeneric(rawData, bookmaker);
      }
    } catch (error) {
      console.error(`[OddsNormalizer] Error normalizing ${bookmaker}:`, error.message);
      return [];
    }
  }
  
  /**
   * Normalize Pinnacle odds format
   */
  normalizePinnacle(data) {
    const events = [];
    
    for (const event of data.events || data || []) {
      const normalized = {
        id: event.id || uuidv4(),
        name: this.normalizeEventName(event.homeTeam?.name, event.awayTeam?.name),
        sport: this.normalizeSport(event.sport?.name || event.sport),
        league: event.league?.name || event.league,
        country: this.normalizeCountry(event.league?.homeCountry || event.country),
        startTime: new Date(event.starts || event.startTime).toISOString(),
        source: 'Pinnacle',
        markets: []
      };
      
      // Process markets
      if (event.periods) {
        for (const period of event.periods) {
          if (period.moneyline) {
            normalized.markets.push({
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
          
          if (period.spreads) {
            for (const spread of period.spreads) {
              normalized.markets.push({
                type: 'Asian Handicap',
                label: `Handicap ${spread.hdp}`,
                line: spread.hdp,
                outcomes: [
                  {
                    name: 'H1',
                    label: `Home ${spread.hdp}`,
                    odds: [{ bookmaker: 'Pinnacle', odds: spread.home }]
                  },
                  {
                    name: 'H2',
                    label: `Away ${spread.hdp}`,
                    odds: [{ bookmaker: 'Pinnacle', odds: spread.away }]
                  }
                ]
              });
            }
          }
          
          if (period.totals) {
            for (const total of period.totals) {
              normalized.markets.push({
                type: 'Over/Under',
                label: `Over/Under ${total.points}`,
                line: total.points,
                outcomes: [
                  {
                    name: 'Over',
                    label: `Over ${total.points}`,
                    odds: [{ bookmaker: 'Pinnacle', odds: total.over }]
                  },
                  {
                    name: 'Under',
                    label: `Under ${total.points}`,
                    odds: [{ bookmaker: 'Pinnacle', odds: total.under }]
                  }
                ]
              });
            }
          }
        }
      }
      
      if (normalized.markets.length > 0) {
        events.push(normalized);
      }
    }
    
    return events;
  }
  
  /**
   * Normalize Betfair Exchange format
   */
  normalizeBetfair(data) {
    const events = [];
    
    for (const event of data.result || data || []) {
      const normalized = {
        id: event.event?.id || uuidv4(),
        name: event.event?.name || this.normalizeEventName(event.home_team, event.away_team),
        sport: this.normalizeSport(event.eventType?.name),
        league: event.competition?.name || event.competition,
        country: this.normalizeCountry(event.event?.countryCode),
        startTime: new Date(event.event?.openDate || event.start_time).toISOString(),
        source: 'Betfair Exchange',
        markets: []
      };
      
      // Betfair provides runner data for each market
      if (event.runners && event.runners.length >= 2) {
        const outcomes = event.runners.map(runner => ({
          name: runner.selectionId?.toString() || runner.name,
          label: runner.name || runner.runnerName,
          odds: runner.ex?.availableToBack?.[0]?.price 
            ? [{ bookmaker: 'Betfair Exchange', odds: runner.ex.availableToBack[0].price }]
            : []
        }));
        
        if (outcomes.every(o => o.odds.length > 0)) {
          normalized.markets.push({
            type: event.marketName === 'Match Odds' ? '1X2' : 'Other',
            label: event.marketName,
            line: null,
            outcomes
          });
        }
      }
      
      if (normalized.markets.length > 0) {
        events.push(normalized);
      }
    }
    
    return events;
  }
  
  /**
   * Normalize Matchbook format
   */
  normalizeMatchbook(data) {
    const events = [];
    
    for (const event of data.events || data || []) {
      const normalized = {
        id: event.id?.toString() || uuidv4(),
        name: event.name,
        sport: this.normalizeSport(event.category?.name || event.sport),
        league: event.meta?.league || event.league,
        country: this.normalizeCountry(event.meta?.country || event.country),
        startTime: new Date(event.start || event.startTime).toISOString(),
        source: 'Matchbook',
        markets: []
      };
      
      if (event.markets) {
        for (const market of event.markets) {
          const outcomes = (market.runners || []).map(runner => ({
            name: runner.id?.toString() || runner.name,
            label: runner.name,
            odds: runner.prices?.[0]?.odds 
              ? [{ bookmaker: 'Matchbook', odds: runner.prices[0].odds }]
              : []
          }));
          
          if (outcomes.length >= 2 && outcomes.every(o => o.odds.length > 0)) {
            normalized.markets.push({
              type: this.normalizeMarketType(market.name),
              label: market.name,
              line: market.line,
              outcomes
            });
          }
        }
      }
      
      if (normalized.markets.length > 0) {
        events.push(normalized);
      }
    }
    
    return events;
  }
  
  /**
   * Normalize Smarkets format
   */
  normalizeSmarkets(data) {
    const events = [];
    
    for (const event of data.events || data || []) {
      const normalized = {
        id: event.id || uuidv4(),
        name: event.name,
        sport: this.normalizeSport(event.type?.name || event.sport),
        league: event.parent?.name || event.league,
        country: this.normalizeCountry(event.country || event.parent?.country),
        startTime: new Date(event.start_datetime || event.startTime).toISOString(),
        source: 'Smarkets',
        markets: []
      };
      
      if (event.contracts) {
        const outcomes = event.contracts.map(contract => ({
          name: contract.id || contract.name,
          label: contract.name,
          odds: contract.last_executed_price 
            ? [{ bookmaker: 'Smarkets', odds: this.americanToDecimal(contract.last_executed_price) }]
            : []
        }));
        
        if (outcomes.length >= 2) {
          normalized.markets.push({
            type: '1X2',
            label: 'Match Odds',
            line: null,
            outcomes
          });
        }
      }
      
      if (normalized.markets.length > 0) {
        events.push(normalized);
      }
    }
    
    return events;
  }
  
  /**
   * Normalize Marathonbet format
   */
  normalizeMarathonbet(data) {
    const events = [];
    
    for (const event of data.value || data.events || data || []) {
      const normalized = {
        id: event.id || uuidv4(),
        name: event.name,
        sport: this.normalizeSport(event.sport?.name || event.sport),
        league: event.category?.name || event.league,
        country: this.normalizeCountry(event.category?.country || event.country),
        startTime: new Date(event.startTime || event.date_start).toISOString(),
        source: 'Marathonbet',
        markets: []
      };
      
      if (event.bets) {
        for (const bet of event.bets) {
          const outcomes = (bet.results || []).map(result => ({
            name: result.id?.toString() || result.name,
            label: result.name,
            odds: result.coefficient 
              ? [{ bookmaker: 'Marathonbet', odds: result.coefficient }]
              : []
          }));
          
          if (outcomes.length >= 2 && outcomes.every(o => o.odds.length > 0)) {
            normalized.markets.push({
              type: this.normalizeMarketType(bet.name),
              label: bet.name,
              line: bet.line,
              outcomes
            });
          }
        }
      }
      
      if (normalized.markets.length > 0) {
        events.push(normalized);
      }
    }
    
    return events;
  }
  
  /**
   * Generic normalizer for other bookmakers
   */
  normalizeGeneric(data, bookmaker) {
    // Try to detect common patterns
    const events = [];
    const eventArray = Array.isArray(data) ? data : (data.events || data.matches || data.data || []);
    
    for (const item of eventArray) {
      const normalized = {
        id: item.id || item.match_id || item.event_id || uuidv4(),
        name: item.name || item.title || item.match_name || this.extractTeams(item),
        sport: this.normalizeSport(item.sport || item.category || item.sport_name),
        league: item.league || item.competition || item.tournament || item.category,
        country: this.normalizeCountry(item.country || item.region || item.nation),
        startTime: this.parseStartTime(item.start_time || item.datetime || item.date || item.kickoff),
        source: bookmaker,
        markets: this.extractMarkets(item, bookmaker)
      };
      
      if (normalized.markets.length > 0) {
        events.push(normalized);
      }
    }
    
    return events;
  }
  
  /**
   * Merge odds from multiple bookmakers for the same event
   */
  mergeEvents(eventList) {
    const merged = new Map();
    
    for (const event of eventList) {
      // Create a key based on team names and start time
      const key = this.createEventKey(event);
      
      if (merged.has(key)) {
        const existing = merged.get(key);
        this.mergeMarkets(existing, event);
      } else {
        merged.set(key, { ...event });
      }
    }
    
    return Array.from(merged.values());
  }
  
  /**
   * Create a unique key for event matching
   */
  createEventKey(event) {
    // Normalize team names for comparison
    const normalizedName = event.name
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .replace(/(fc|united|city|club)/g, '')
      .trim();
    
    const date = new Date(event.startTime).toDateString();
    return `${normalizedName}-${date}`;
  }
  
  /**
   * Merge markets from different bookmakers
   */
  mergeMarkets(existing, incoming) {
    for (const newMarket of incoming.markets) {
      const existingMarket = existing.markets.find(m => 
        m.type === newMarket.type && m.line === newMarket.line
      );
      
      if (existingMarket) {
        // Merge odds for each outcome
        for (const newOutcome of newMarket.outcomes) {
          const existingOutcome = existingMarket.outcomes.find(o => o.name === newOutcome.name);
          
          if (existingOutcome) {
            // Add new bookmaker odds
            existingOutcome.odds.push(...newOutcome.odds);
          } else {
            existingMarket.outcomes.push(newOutcome);
          }
        }
      } else {
        existing.markets.push(newMarket);
      }
    }
  }
  
  // Helper methods
  
  normalizeEventName(home, away) {
    if (home && away) return `${home} vs ${away}`;
    return home || away || 'Unknown';
  }
  
  normalizeSport(sport) {
    if (!sport) return 'Unknown';
    const normalized = sport.toString().toLowerCase().trim();
    return this.sportMappings[normalized] || sport;
  }
  
  normalizeMarketType(market) {
    if (!market) return 'Other';
    const normalized = market.toString().toLowerCase().trim();
    return this.marketMappings[normalized] || market;
  }
  
  normalizeCountry(country) {
    if (!country) return 'International';
    const normalized = country.toString().toLowerCase().trim();
    return this.countryMappings[normalized] || country;
  }
  
  parseStartTime(time) {
    if (!time) return new Date().toISOString();
    const parsed = new Date(time);
    return isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
  }
  
  americanToDecimal(american) {
    if (american > 0) {
      return (american / 100) + 1;
    } else {
      return (100 / Math.abs(american)) + 1;
    }
  }
  
  fractionalToDecimal(fractional) {
    const [num, den] = fractional.split('/').map(Number);
    return (num / den) + 1;
  }
  
  extractTeams(item) {
    const home = item.home_team || item.homeTeam || item.team1 || item.home;
    const away = item.away_team || item.awayTeam || item.team2 || item.away;
    return this.normalizeEventName(home, away);
  }
  
  extractMarkets(item, bookmaker) {
    const markets = [];
    
    // Try to find odds in various formats
    const odds = item.odds || item.prices || item.markets || item.bets || [];
    
    if (Array.isArray(odds)) {
      for (const market of odds) {
        const outcomes = (market.outcomes || market.selections || market.runners || [])
          .map(o => ({
            name: o.name || o.selection || o.runner,
            label: o.label || o.name,
            odds: [{ bookmaker, odds: o.odds || o.price || o.coefficient || o.decimal }]
          }));
        
        if (outcomes.length >= 2) {
          markets.push({
            type: this.normalizeMarketType(market.name || market.type),
            label: market.name || market.type,
            line: market.line || market.handicap || market.total,
            outcomes
          });
        }
      }
    }
    
    return markets;
  }
}

module.exports = OddsNormalizer;
