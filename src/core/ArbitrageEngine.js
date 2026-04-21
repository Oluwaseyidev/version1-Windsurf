/**
 * ArbitrageEngine.js
 * High-performance sports betting arbitrage detection engine
 * Supports 2-way and 3-way arbitrage with commission calculations
 */

const EventEmitter = require('eventemitter3');
const { v4: uuidv4 } = require('uuid');

class ArbitrageEngine extends EventEmitter {
  constructor(config = {}) {
    super();
    
    this.config = {
      minProfitPercent: config.minProfitPercent || 0.5,
      maxOdds: config.maxOdds || 50,
      minOdds: config.minOdds || 1.01,
      scanIntervalMs: config.scanIntervalMs || 1000,
      opportunityTTLSeconds: config.opportunityTTLSeconds || 300,
      ...config
    };
    
    // Active opportunities store
    this.opportunities = new Map();
    this.opportunityHistory = [];
    this.maxHistorySize = 10000;
    
    // Statistics
    this.stats = {
      totalScanned: 0,
      totalFound: 0,
      avgScanTime: 0,
      lastScanTime: 0
    };
    
    this.isRunning = false;
    this.scanTimer = null;
  }
  
  /**
   * Start the arbitrage detection engine
   */
  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.emit('started');
    console.log('[ArbitrageEngine] Started');
  }
  
  /**
   * Stop the engine
   */
  stop() {
    this.isRunning = false;
    if (this.scanTimer) {
      clearTimeout(this.scanTimer);
      this.scanTimer = null;
    }
    this.emit('stopped');
  }
  
  /**
   * Process normalized odds data to find arbitrage opportunities
   * @param {Array} events - Array of normalized event objects
   */
  processEvents(events) {
    if (!this.isRunning || !events || events.length === 0) return;
    
    const startTime = Date.now();
    const newOpportunities = [];
    const currentIds = new Set();
    
    for (const event of events) {
      // Find 2-way arbitrage (e.g., Over/Under, Asian Handicap)
      const twoWayOpps = this.findTwoWayArbitrage(event);
      newOpportunities.push(...twoWayOpps);
      
      // Find 3-way arbitrage (e.g., 1X2 - Home/Draw/Away)
      const threeWayOpps = this.findThreeWayArbitrage(event);
      newOpportunities.push(...threeWayOpps);
    }
    
    // Update opportunities store
    for (const opp of newOpportunities) {
      currentIds.add(opp.id);
      
      if (!this.opportunities.has(opp.id)) {
        // New opportunity found
        this.opportunities.set(opp.id, {
          ...opp,
          detectedAt: Date.now(),
          updatedAt: Date.now(),
          status: 'active'
        });
        this.emit('newOpportunity', opp);
      } else {
        // Update existing opportunity
        const existing = this.opportunities.get(opp.id);
        existing.odds = opp.odds;
        existing.profit = opp.profit;
        existing.spread = opp.spread;
        existing.stakes = opp.stakes;
        existing.updatedAt = Date.now();
        this.emit('updatedOpportunity', existing);
      }
    }
    
    // Remove expired/stale opportunities
    this.cleanupOpportunities(currentIds);
    
    // Update statistics
    const scanTime = Date.now() - startTime;
    this.stats.totalScanned += events.length;
    this.stats.lastScanTime = scanTime;
    this.stats.avgScanTime = (this.stats.avgScanTime * 0.9) + (scanTime * 0.1);
    
    this.emit('scanComplete', {
      eventsScanned: events.length,
      opportunitiesFound: newOpportunities.length,
      scanTimeMs: scanTime
    });
    
    return newOpportunities;
  }
  
  /**
   * Find 2-way arbitrage opportunities (e.g., Over/Under, Yes/No)
   */
  findTwoWayArbitrage(event) {
    const opportunities = [];
    const markets = event.markets || [];
    
    for (const market of markets) {
      if (market.outcomes.length !== 2) continue;
      
      const [outcome1, outcome2] = market.outcomes;
      const bookmakerOdds1 = outcome1.odds || [];
      const bookmakerOdds2 = outcome2.odds || [];
      
      // Try all combinations of bookmakers
      for (const odds1 of bookmakerOdds1) {
        for (const odds2 of bookmakerOdds2) {
          // Skip if same bookmaker
          if (odds1.bookmaker === odds2.bookmaker) continue;
          
          // Apply commission for exchanges
          const effectiveOdds1 = this.applyCommission(odds1.odds, odds1.bookmaker);
          const effectiveOdds2 = this.applyCommission(odds2.odds, odds2.bookmaker);
          
          // Calculate implied probabilities
          const prob1 = 1 / effectiveOdds1;
          const prob2 = 1 / effectiveOdds2;
          const totalProb = prob1 + prob2;
          
          // Check for arbitrage (total probability < 1)
          if (totalProb < 1) {
            const spread = ((1 - totalProb) * 100).toFixed(2);
            const profit = (1 - totalProb) * 100;
            
            if (profit >= this.config.minProfitPercent) {
              const stakes = this.calculateTwoWayStakes(
                effectiveOdds1, effectiveOdds2, 1000
              );
              
              opportunities.push({
                id: uuidv4(),
                type: '2-way',
                event: {
                  id: event.id,
                  name: event.name,
                  sport: event.sport,
                  league: event.league,
                  country: event.country,
                  startTime: event.startTime
                },
                market: {
                  type: market.type,
                  line: market.line,
                  label: market.label
                },
                legs: [
                  {
                    outcome: outcome1.name,
                    bookmaker: odds1.bookmaker,
                    odds: odds1.odds,
                    effectiveOdds: effectiveOdds1,
                    impliedProb: prob1,
                    stake: stakes.stake1,
                    commission: this.getCommission(odds1.bookmaker)
                  },
                  {
                    outcome: outcome2.name,
                    bookmaker: odds2.bookmaker,
                    odds: odds2.odds,
                    effectiveOdds: effectiveOdds2,
                    impliedProb: prob2,
                    stake: stakes.stake2,
                    commission: this.getCommission(odds2.bookmaker)
                  }
                ],
                totalImpliedProb: totalProb,
                spread: parseFloat(spread),
                profit: parseFloat(profit.toFixed(2)),
                stakes: stakes,
                roi: parseFloat(profit.toFixed(2)),
                timestamp: Date.now()
              });
            }
          }
        }
      }
    }
    
    return opportunities;
  }
  
  /**
   * Find 3-way arbitrage opportunities (e.g., 1X2 - Home/Draw/Away)
   */
  findThreeWayArbitrage(event) {
    const opportunities = [];
    const markets = event.markets || [];
    
    for (const market of markets) {
      if (market.outcomes.length !== 3) continue;
      
      const [outcome1, outcome2, outcome3] = market.outcomes;
      const odds1List = outcome1.odds || [];
      const odds2List = outcome2.odds || [];
      const odds3List = outcome3.odds || [];
      
      // Try all combinations
      for (const odds1 of odds1List) {
        for (const odds2 of odds2List) {
          for (const odds3 of odds3List) {
            // Skip if any bookmakers are the same
            if (odds1.bookmaker === odds2.bookmaker || 
                odds2.bookmaker === odds3.bookmaker || 
                odds1.bookmaker === odds3.bookmaker) continue;
            
            // Apply commission
            const effOdds1 = this.applyCommission(odds1.odds, odds1.bookmaker);
            const effOdds2 = this.applyCommission(odds2.odds, odds2.bookmaker);
            const effOdds3 = this.applyCommission(odds3.odds, odds3.bookmaker);
            
            // Calculate implied probabilities
            const prob1 = 1 / effOdds1;
            const prob2 = 1 / effOdds2;
            const prob3 = 1 / effOdds3;
            const totalProb = prob1 + prob2 + prob3;
            
            // Check for arbitrage
            if (totalProb < 1) {
              const spread = ((1 - totalProb) * 100).toFixed(2);
              const profit = (1 - totalProb) * 100;
              
              if (profit >= this.config.minProfitPercent) {
                const stakes = this.calculateThreeWayStakes(
                  effOdds1, effOdds2, effOdds3, 1000
                );
                
                opportunities.push({
                  id: uuidv4(),
                  type: '3-way',
                  event: {
                    id: event.id,
                    name: event.name,
                    sport: event.sport,
                    league: event.league,
                    country: event.country,
                    startTime: event.startTime
                  },
                  market: {
                    type: market.type,
                    line: market.line,
                    label: market.label
                  },
                  legs: [
                    {
                      outcome: outcome1.name,
                      bookmaker: odds1.bookmaker,
                      odds: odds1.odds,
                      effectiveOdds: effOdds1,
                      impliedProb: prob1,
                      stake: stakes.stake1,
                      commission: this.getCommission(odds1.bookmaker)
                    },
                    {
                      outcome: outcome2.name,
                      bookmaker: odds2.bookmaker,
                      odds: odds2.odds,
                      effectiveOdds: effOdds2,
                      impliedProb: prob2,
                      stake: stakes.stake2,
                      commission: this.getCommission(odds2.bookmaker)
                    },
                    {
                      outcome: outcome3.name,
                      bookmaker: odds3.bookmaker,
                      odds: odds3.odds,
                      effectiveOdds: effOdds3,
                      impliedProb: prob3,
                      stake: stakes.stake3,
                      commission: this.getCommission(odds3.bookmaker)
                    }
                  ],
                  totalImpliedProb: totalProb,
                  spread: parseFloat(spread),
                  profit: parseFloat(profit.toFixed(2)),
                  stakes: stakes,
                  roi: parseFloat(profit.toFixed(2)),
                  timestamp: Date.now()
                });
              }
            }
          }
        }
      }
    }
    
    return opportunities;
  }
  
  /**
   * Apply commission to odds for betting exchanges
   */
  applyCommission(odds, bookmaker) {
    const commission = this.getCommission(bookmaker);
    if (commission === 0) return odds;
    return odds * (1 - commission);
  }
  
  /**
   * Get commission rate for a bookmaker
   */
  getCommission(bookmaker) {
    const commissions = {
      'Betfair Exchange': 0.05,
      'Matchbook': 0.015,
      'Smarkets': 0.02,
      'Betdaq': 0.02
    };
    return commissions[bookmaker] || 0;
  }
  
  /**
   * Calculate optimal stakes for 2-way arbitrage
   */
  calculateTwoWayStakes(odds1, odds2, totalStake) {
    const implied1 = 1 / odds1;
    const implied2 = 1 / odds2;
    const totalImplied = implied1 + implied2;
    
    const stake1 = (totalStake * implied1) / totalImplied;
    const stake2 = (totalStake * implied2) / totalImplied;
    
    const return1 = stake1 * odds1;
    const profit = return1 - totalStake;
    
    return {
      stake1: Math.round(stake1 * 100) / 100,
      stake2: Math.round(stake2 * 100) / 100,
      totalStake,
      guaranteedReturn: Math.round(return1 * 100) / 100,
      guaranteedProfit: Math.round(profit * 100) / 100,
      profitPercent: Math.round((profit / totalStake) * 10000) / 100
    };
  }
  
  /**
   * Calculate optimal stakes for 3-way arbitrage
   */
  calculateThreeWayStakes(odds1, odds2, odds3, totalStake) {
    const implied1 = 1 / odds1;
    const implied2 = 1 / odds2;
    const implied3 = 1 / odds3;
    const totalImplied = implied1 + implied2 + implied3;
    
    const stake1 = (totalStake * implied1) / totalImplied;
    const stake2 = (totalStake * implied2) / totalImplied;
    const stake3 = (totalStake * implied3) / totalImplied;
    
    const return1 = stake1 * odds1;
    const profit = return1 - totalStake;
    
    return {
      stake1: Math.round(stake1 * 100) / 100,
      stake2: Math.round(stake2 * 100) / 100,
      stake3: Math.round(stake3 * 100) / 100,
      totalStake,
      guaranteedReturn: Math.round(return1 * 100) / 100,
      guaranteedProfit: Math.round(profit * 100) / 100,
      profitPercent: Math.round((profit / totalStake) * 10000) / 100
    };
  }
  
  /**
   * Clean up expired opportunities
   */
  cleanupOpportunities(currentIds) {
    const now = Date.now();
    const expiredIds = [];
    
    for (const [id, opp] of this.opportunities) {
      // Remove if not in current scan and older than TTL
      if (!currentIds.has(id)) {
        const age = (now - opp.updatedAt) / 1000;
        if (age > this.config.opportunityTTLSeconds) {
          expiredIds.push(id);
          opp.status = 'expired';
          this.emit('expiredOpportunity', opp);
        }
      }
      
      // Remove if event has started
      if (opp.event.startTime && new Date(opp.event.startTime) <= new Date()) {
        if (!expiredIds.includes(id)) {
          expiredIds.push(id);
          opp.status = 'started';
          this.emit('expiredOpportunity', opp);
        }
      }
    }
    
    // Move to history before deleting
    for (const id of expiredIds) {
      const opp = this.opportunities.get(id);
      if (opp) {
        this.opportunityHistory.push({
          ...opp,
          removedAt: now
        });
        this.opportunities.delete(id);
      }
    }
    
    // Trim history
    if (this.opportunityHistory.length > this.maxHistorySize) {
      this.opportunityHistory = this.opportunityHistory.slice(-this.maxHistorySize);
    }
  }
  
  /**
   * Get all active opportunities
   */
  getActiveOpportunities(filters = {}) {
    let opps = Array.from(this.opportunities.values())
      .filter(o => o.status === 'active')
      .sort((a, b) => b.profit - a.profit);
    
    if (filters.country) {
      opps = opps.filter(o => o.event.country === filters.country);
    }
    if (filters.sport) {
      opps = opps.filter(o => o.event.sport === filters.sport);
    }
    if (filters.bookmaker) {
      opps = opps.filter(o => 
        o.legs.some(l => l.bookmaker === filters.bookmaker)
      );
    }
    if (filters.minProfit) {
      opps = opps.filter(o => o.profit >= filters.minProfit);
    }
    
    return opps;
  }
  
  /**
   * Get opportunity statistics
   */
  getStats() {
    return {
      ...this.stats,
      activeOpportunities: this.opportunities.size,
      historySize: this.opportunityHistory.length
    };
  }
}

module.exports = ArbitrageEngine;
