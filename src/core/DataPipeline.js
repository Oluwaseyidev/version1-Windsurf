/**
 * DataPipeline.js
 * High-performance data processing pipeline
 * Handles odds ingestion, normalization, and distribution
 */

const EventEmitter = require('eventemitter3');
const OddsNormalizer = require('./OddsNormalizer');

class DataPipeline extends EventEmitter {
  constructor(config = {}) {
    super();
    
    this.config = {
      mergeWindowMs: config.mergeWindowMs || 2000,
      maxQueueSize: config.maxQueueSize || 10000,
      batchSize: config.batchSize || 100,
      processingIntervalMs: config.processingIntervalMs || 1000,
      ...config
    };
    
    this.normalizer = new OddsNormalizer();
    
    // Processing queue
    this.inputQueue = [];
    this.processingQueue = [];
    this.outputQueue = [];
    
    // Event storage
    this.events = new Map();
    this.eventsBySport = new Map();
    this.eventsByCountry = new Map();
    this.eventsByLeague = new Map();
    
    // Stats
    this.stats = {
      ingested: 0,
      normalized: 0,
      merged: 0,
      errors: 0,
      avgProcessingTime: 0,
      queueDepth: 0
    };
    
    this.isRunning = false;
    this.processorInterval = null;
  }
  
  /**
   * Start the pipeline
   */
  start() {
    if (this.isRunning) return;
    
    this.isRunning = true;
    this.processorInterval = setInterval(
      () => this.processBatch(),
      this.config.processingIntervalMs
    );
    
    console.log('[DataPipeline] Started');
    this.emit('started');
  }
  
  /**
   * Stop the pipeline
   */
  stop() {
    this.isRunning = false;
    if (this.processorInterval) {
      clearInterval(this.processorInterval);
      this.processorInterval = null;
    }
    
    console.log('[DataPipeline] Stopped');
    this.emit('stopped');
  }
  
  /**
   * Ingest raw odds data from a bookmaker
   */
  ingest(bookmaker, rawData) {
    const timestamp = Date.now();
    
    // Add to input queue
    this.inputQueue.push({
      bookmaker,
      rawData,
      timestamp,
      id: `${bookmaker}-${timestamp}-${Math.random().toString(36).substr(2, 9)}`
    });
    
    this.stats.ingested++;
    this.stats.queueDepth = this.inputQueue.length;
    
    // Emit ingestion event
    this.emit('ingested', { bookmaker, timestamp, queueDepth: this.inputQueue.length });
    
    // Process immediately if queue is getting full
    if (this.inputQueue.length >= this.config.batchSize) {
      this.processBatch();
    }
  }
  
  /**
   * Process a batch of queued data
   */
  processBatch() {
    if (this.inputQueue.length === 0) return;
    
    const startTime = Date.now();
    const batch = this.inputQueue.splice(0, this.config.batchSize);
    
    try {
      // Step 1: Normalize all data
      const normalizedEvents = [];
      
      for (const item of batch) {
        try {
          const events = this.normalizer.normalize(item.rawData, item.bookmaker);
          
          for (const event of events) {
            event._meta = {
              ingestedAt: item.timestamp,
              normalizedAt: Date.now(),
              batchId: item.id
            };
            normalizedEvents.push(event);
          }
          
          this.stats.normalized += events.length;
        } catch (error) {
          console.error(`[DataPipeline] Normalization error for ${item.bookmaker}:`, error.message);
          this.stats.errors++;
        }
      }
      
      // Step 2: Merge events from different bookmakers
      const mergedEvents = this.normalizer.mergeEvents(normalizedEvents);
      this.stats.merged += mergedEvents.length;
      
      // Step 3: Store and index events
      this.storeEvents(mergedEvents);
      
      // Step 4: Emit processed events
      this.emit('processed', mergedEvents);
      
      // Update processing time stats
      const processingTime = Date.now() - startTime;
      this.stats.avgProcessingTime = 
        (this.stats.avgProcessingTime * 0.9) + (processingTime * 0.1);
      
      this.stats.queueDepth = this.inputQueue.length;
      
    } catch (error) {
      console.error('[DataPipeline] Batch processing error:', error.message);
      this.stats.errors++;
    }
  }
  
  /**
   * Store events in indexes
   */
  storeEvents(events) {
    for (const event of events) {
      // Store in main index
      this.events.set(event.id, event);
      
      // Index by sport
      if (!this.eventsBySport.has(event.sport)) {
        this.eventsBySport.set(event.sport, new Set());
      }
      this.eventsBySport.get(event.sport).add(event.id);
      
      // Index by country
      if (!this.eventsByCountry.has(event.country)) {
        this.eventsByCountry.set(event.country, new Set());
      }
      this.eventsByCountry.get(event.country).add(event.id);
      
      // Index by league
      if (!this.eventsByLeague.has(event.league)) {
        this.eventsByLeague.set(event.league, new Set());
      }
      this.eventsByLeague.get(event.league).add(event.id);
    }
    
    // Cleanup old events (keep last 24 hours worth)
    this.cleanupOldEvents();
  }
  
  /**
   * Clean up old events
   */
  cleanupOldEvents() {
    const cutoff = Date.now() - (24 * 60 * 60 * 1000);
    const toDelete = [];
    
    for (const [id, event] of this.events) {
      if (event._meta && event._meta.ingestedAt < cutoff) {
        toDelete.push(id);
      }
    }
    
    for (const id of toDelete) {
      const event = this.events.get(id);
      this.events.delete(id);
      
      // Remove from indexes
      this.eventsBySport.get(event.sport)?.delete(id);
      this.eventsByCountry.get(event.country)?.delete(id);
      this.eventsByLeague.get(event.league)?.delete(id);
    }
  }
  
  /**
   * Get events by filters
   */
  getEvents(filters = {}) {
    let eventIds = new Set();
    
    // Start with all events or filter by specific criteria
    if (filters.sport && this.eventsBySport.has(filters.sport)) {
      eventIds = new Set(this.eventsBySport.get(filters.sport));
    } else if (filters.country && this.eventsByCountry.has(filters.country)) {
      eventIds = new Set(this.eventsByCountry.get(filters.country));
    } else if (filters.league && this.eventsByLeague.has(filters.league)) {
      eventIds = new Set(this.eventsByLeague.get(filters.league));
    } else {
      eventIds = new Set(this.events.keys());
    }
    
    // Apply additional filters
    let events = Array.from(eventIds).map(id => this.events.get(id));
    
    if (filters.sport && !eventIds.size) {
      events = events.filter(e => e.sport === filters.sport);
    }
    if (filters.country) {
      events = events.filter(e => e.country === filters.country);
    }
    if (filters.league) {
      events = events.filter(e => e.league === filters.league);
    }
    if (filters.bookmaker) {
      events = events.filter(e => 
        e.markets.some(m => 
          m.outcomes.some(o => 
            o.odds.some(odd => odd.bookmaker === filters.bookmaker)
          )
        )
      );
    }
    
    // Filter out events that have already started
    const now = new Date().toISOString();
    events = events.filter(e => e.startTime > now);
    
    return events;
  }
  
  /**
   * Get unique sports
   */
  getSports() {
    return Array.from(this.eventsBySport.keys()).sort();
  }
  
  /**
   * Get unique countries
   */
  getCountries() {
    return Array.from(this.eventsByCountry.keys()).sort();
  }
  
  /**
   * Get unique leagues
   */
  getLeagues() {
    return Array.from(this.eventsByLeague.keys()).sort();
  }
  
  /**
   * Get pipeline statistics
   */
  getStats() {
    return {
      ...this.stats,
      totalEvents: this.events.size,
      sports: this.eventsBySport.size,
      countries: this.eventsByCountry.size,
      leagues: this.eventsByLeague.size
    };
  }
  
  /**
   * Clear all data
   */
  clear() {
    this.inputQueue = [];
    this.processingQueue = [];
    this.outputQueue = [];
    this.events.clear();
    this.eventsBySport.clear();
    this.eventsByCountry.clear();
    this.eventsByLeague.clear();
    
    this.stats = {
      ingested: 0,
      normalized: 0,
      merged: 0,
      errors: 0,
      avgProcessingTime: 0,
      queueDepth: 0
    };
    
    this.emit('cleared');
  }
}

module.exports = DataPipeline;
