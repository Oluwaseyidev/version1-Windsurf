/**
 * BookmakerAdapter.js
 * Base class for all bookmaker adapters
 * Provides common functionality and interface
 */

const EventEmitter = require('eventemitter3');
const axios = require('axios');

class BookmakerAdapter extends EventEmitter {
  constructor(name, config = {}) {
    super();
    
    this.name = name;
    this.config = {
      baseUrl: config.baseUrl || '',
      apiKey: config.apiKey || null,
      apiSecret: config.apiSecret || null,
      rateLimitMs: config.rateLimitMs || 1000,
      timeout: config.timeout || 10000,
      retries: config.retries || 3,
      ...config
    };
    
    this.isConnected = false;
    this.lastRequestTime = 0;
    this.requestQueue = [];
    this.stats = {
      requests: 0,
      errors: 0,
      lastError: null,
      lastSuccess: null
    };
    
    // Rate limiter
    this.rateLimiter = null;
  }
  
  /**
   * Initialize the adapter
   */
  async init() {
    throw new Error('init() must be implemented by subclass');
  }
  
  /**
   * Start streaming/polling for odds
   */
  async start() {
    throw new Error('start() must be implemented by subclass');
  }
  
  /**
   * Stop streaming/polling
   */
  async stop() {
    this.isConnected = false;
    if (this.rateLimiter) {
      clearInterval(this.rateLimiter);
      this.rateLimiter = null;
    }
  }
  
  /**
   * Fetch odds for all events
   */
  async fetchOdds() {
    throw new Error('fetchOdds() must be implemented by subclass');
  }
  
  /**
   * Fetch odds for specific sport
   */
  async fetchOddsBySport(sport) {
    throw new Error('fetchOddsBySport() must be implemented by subclass');
  }
  
  /**
   * Make rate-limited HTTP request
   */
  async request(method, endpoint, data = null, headers = {}) {
    await this.enforceRateLimit();
    
    const url = `${this.config.baseUrl}${endpoint}`;
    const config = {
      method,
      url,
      timeout: this.config.timeout,
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        ...headers
      }
    };
    
    if (data) {
      config.data = data;
    }
    
    for (let attempt = 1; attempt <= this.config.retries; attempt++) {
      try {
        this.stats.requests++;
        const response = await axios(config);
        this.stats.lastSuccess = Date.now();
        this.emit('requestSuccess', { endpoint, attempt });
        return response.data;
      } catch (error) {
        this.stats.errors++;
        this.stats.lastError = error.message;
        
        if (attempt === this.config.retries) {
          this.emit('requestError', { endpoint, error: error.message, attempts: attempt });
          throw error;
        }
        
        // Exponential backoff
        await this.delay(Math.pow(2, attempt) * 1000);
      }
    }
  }
  
  /**
   * Enforce rate limiting
   */
  async enforceRateLimit() {
    const now = Date.now();
    const timeSinceLastRequest = now - this.lastRequestTime;
    
    if (timeSinceLastRequest < this.config.rateLimitMs) {
      await this.delay(this.config.rateLimitMs - timeSinceLastRequest);
    }
    
    this.lastRequestTime = Date.now();
  }
  
  /**
   * Delay utility
   */
  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
  
  /**
   * Get adapter statistics
   */
  getStats() {
    return {
      name: this.name,
      isConnected: this.isConnected,
      ...this.stats
    };
  }
  
  /**
   * Validate odds data
   */
  validateOdds(odds) {
    return odds && 
           typeof odds === 'number' && 
           odds >= 1.01 && 
           odds <= 1000 &&
           !isNaN(odds);
  }
  
  /**
   * Format odds consistently
   */
  formatOdds(odds) {
    return Math.round(odds * 1000) / 1000;
  }
  
  /**
   * Log message with bookmaker prefix
   */
  log(message, level = 'info') {
    const timestamp = new Date().toISOString();
    console[level](`[${timestamp}] [${this.name}] ${message}`);
    this.emit('log', { level, message, timestamp });
  }
}

module.exports = BookmakerAdapter;
