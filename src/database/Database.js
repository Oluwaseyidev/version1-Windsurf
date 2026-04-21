/**
 * Database.js
 * SQLite database for storing opportunities, history, and statistics
 */

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

class ArbDatabase {
  constructor(config = {}) {
    this.config = {
      dbPath: config.dbPath || path.join(__dirname, '../../data/arbscanner.db'),
      ...config
    };
    
    this.db = null;
    this.isInitialized = false;
  }
  
  async init() {
    try {
      // Ensure data directory exists
      const dataDir = path.dirname(this.config.dbPath);
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      
      // Open database
      this.db = new Database(this.config.dbPath);
      
      // Enable WAL mode for better performance
      this.db.pragma('journal_mode = WAL');
      this.db.pragma('synchronous = NORMAL');
      
      // Create tables
      this.createTables();
      
      this.isInitialized = true;
      console.log(`[Database] Connected: ${this.config.dbPath}`);
      
      return true;
    } catch (error) {
      console.error('[Database] Initialization error:', error.message);
      throw error;
    }
  }
  
  createTables() {
    // Opportunities table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS opportunities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        event_id TEXT NOT NULL,
        event_name TEXT NOT NULL,
        sport TEXT NOT NULL,
        league TEXT,
        country TEXT,
        market_type TEXT NOT NULL,
        market_label TEXT,
        legs TEXT NOT NULL,
        total_implied_prob REAL NOT NULL,
        spread REAL NOT NULL,
        profit REAL NOT NULL,
        roi REAL NOT NULL,
        stakes TEXT,
        detected_at INTEGER NOT NULL,
        updated_at INTEGER,
        expired_at INTEGER,
        status TEXT DEFAULT 'active'
      )
    `);
    
    // Opportunity history table (archived opportunities)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS opportunity_history (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        event_id TEXT NOT NULL,
        event_name TEXT NOT NULL,
        sport TEXT NOT NULL,
        league TEXT,
        country TEXT,
        market_type TEXT NOT NULL,
        profit REAL NOT NULL,
        detected_at INTEGER NOT NULL,
        archived_at INTEGER NOT NULL,
        final_status TEXT NOT NULL
      )
    `);
    
    // Bookmaker stats table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS bookmaker_stats (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        bookmaker TEXT NOT NULL,
        date TEXT NOT NULL,
        events_count INTEGER DEFAULT 0,
        odds_count INTEGER DEFAULT 0,
        UNIQUE(bookmaker, date)
      )
    `);
    
    // System stats table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS system_stats (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        date TEXT NOT NULL,
        hour INTEGER NOT NULL,
        opportunities_found INTEGER DEFAULT 0,
        opportunities_expired INTEGER DEFAULT 0,
        avg_profit REAL,
        max_profit REAL,
        total_events INTEGER DEFAULT 0,
        UNIQUE(date, hour)
      )
    `);
    
    // User settings table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      )
    `);
    
    // Create indexes
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_opportunities_status ON opportunities(status);
      CREATE INDEX IF NOT EXISTS idx_opportunities_sport ON opportunities(sport);
      CREATE INDEX IF NOT EXISTS idx_opportunities_country ON opportunities(country);
      CREATE INDEX IF NOT EXISTS idx_opportunities_detected ON opportunities(detected_at);
      CREATE INDEX IF NOT EXISTS idx_opportunities_profit ON opportunities(profit);
      CREATE INDEX IF NOT EXISTS idx_history_sport ON opportunity_history(sport);
      CREATE INDEX IF NOT EXISTS idx_history_archived ON opportunity_history(archived_at);
    `);
  }
  
  /**
   * Save an arbitrage opportunity
   */
  saveOpportunity(opp) {
    try {
      const stmt = this.db.prepare(`
        INSERT OR REPLACE INTO opportunities (
          id, type, event_id, event_name, sport, league, country,
          market_type, market_label, legs, total_implied_prob,
          spread, profit, roi, stakes, detected_at, updated_at, status
        ) VALUES (
          @id, @type, @eventId, @eventName, @sport, @league, @country,
          @marketType, @marketLabel, @legs, @totalImpliedProb,
          @spread, @profit, @roi, @stakes, @detectedAt, @updatedAt, @status
        )
      `);
      
      stmt.run({
        id: opp.id,
        type: opp.type,
        eventId: opp.event.id,
        eventName: opp.event.name,
        sport: opp.event.sport,
        league: opp.event.league,
        country: opp.event.country,
        marketType: opp.market.type,
        marketLabel: opp.market.label,
        legs: JSON.stringify(opp.legs),
        totalImpliedProb: opp.totalImpliedProb,
        spread: opp.spread,
        profit: opp.profit,
        roi: opp.roi,
        stakes: JSON.stringify(opp.stakes),
        detectedAt: opp.detectedAt || Date.now(),
        updatedAt: Date.now(),
        status: opp.status || 'active'
      });
      
      return true;
    } catch (error) {
      console.error('[Database] Save opportunity error:', error.message);
      return false;
    }
  }
  
  /**
   * Get active opportunities
   */
  getActiveOpportunities(filters = {}) {
    try {
      let sql = 'SELECT * FROM opportunities WHERE status = \'active\'';
      const params = [];
      
      if (filters.sport) {
        sql += ' AND sport = ?';
        params.push(filters.sport);
      }
      if (filters.country) {
        sql += ' AND country = ?';
        params.push(filters.country);
      }
      if (filters.league) {
        sql += ' AND league = ?';
        params.push(filters.league);
      }
      if (filters.minProfit) {
        sql += ' AND profit >= ?';
        params.push(filters.minProfit);
      }
      
      sql += ' ORDER BY profit DESC';
      
      if (filters.limit) {
        sql += ' LIMIT ?';
        params.push(filters.limit);
      }
      
      const stmt = this.db.prepare(sql);
      const rows = stmt.all(...params);
      
      return rows.map(row => this.parseOpportunityRow(row));
    } catch (error) {
      console.error('[Database] Get opportunities error:', error.message);
      return [];
    }
  }
  
  /**
   * Archive an expired opportunity
   */
  archiveOpportunity(opp, finalStatus) {
    try {
      // Insert into history
      const insertStmt = this.db.prepare(`
        INSERT INTO opportunity_history (
          id, type, event_id, event_name, sport, league, country,
          market_type, profit, detected_at, archived_at, final_status
        ) VALUES (
          @id, @type, @eventId, @eventName, @sport, @league, @country,
          @marketType, @profit, @detectedAt, @archivedAt, @finalStatus
        )
      `);
      
      insertStmt.run({
        id: opp.id,
        type: opp.type,
        eventId: opp.event.id,
        eventName: opp.event.name,
        sport: opp.event.sport,
        league: opp.event.league,
        country: opp.event.country,
        marketType: opp.market.type,
        profit: opp.profit,
        detectedAt: opp.detectedAt,
        archivedAt: Date.now(),
        finalStatus
      });
      
      // Update or delete from active
      const updateStmt = this.db.prepare(`
        UPDATE opportunities 
        SET status = @status, expired_at = @expiredAt
        WHERE id = @id
      `);
      
      updateStmt.run({
        id: opp.id,
        status: finalStatus,
        expiredAt: Date.now()
      });
      
      return true;
    } catch (error) {
      console.error('[Database] Archive opportunity error:', error.message);
      return false;
    }
  }
  
  /**
   * Get opportunity history
   */
  getOpportunityHistory(filters = {}) {
    try {
      let sql = 'SELECT * FROM opportunity_history WHERE 1=1';
      const params = [];
      
      if (filters.sport) {
        sql += ' AND sport = ?';
        params.push(filters.sport);
      }
      if (filters.dateFrom) {
        sql += ' AND archived_at >= ?';
        params.push(filters.dateFrom);
      }
      if (filters.dateTo) {
        sql += ' AND archived_at <= ?';
        params.push(filters.dateTo);
      }
      
      sql += ' ORDER BY archived_at DESC';
      
      if (filters.limit) {
        sql += ' LIMIT ?';
        params.push(filters.limit);
      }
      
      const stmt = this.db.prepare(sql);
      return stmt.all(...params);
    } catch (error) {
      console.error('[Database] Get history error:', error.message);
      return [];
    }
  }
  
  /**
   * Get statistics
   */
  getStatistics(timeframe = '24h') {
    try {
      const cutoff = Date.now() - (24 * 60 * 60 * 1000); // 24 hours
      
      const stats = {
        totalOpportunities: 0,
        activeOpportunities: 0,
        avgProfit: 0,
        maxProfit: 0,
        bySport: {},
        byCountry: {},
        byBookmaker: {}
      };
      
      // Total opportunities found
      const totalStmt = this.db.prepare(`
        SELECT COUNT(*) as count FROM opportunities WHERE detected_at >= ?
      `);
      stats.totalOpportunities = totalStmt.get(cutoff).count;
      
      // Active opportunities
      const activeStmt = this.db.prepare(`
        SELECT COUNT(*) as count FROM opportunities WHERE status = 'active'
      `);
      stats.activeOpportunities = activeStmt.get().count;
      
      // Profit stats
      const profitStmt = this.db.prepare(`
        SELECT AVG(profit) as avg, MAX(profit) as max 
        FROM opportunities 
        WHERE detected_at >= ?
      `);
      const profitResult = profitStmt.get(cutoff);
      stats.avgProfit = profitResult.avg || 0;
      stats.maxProfit = profitResult.max || 0;
      
      // By sport
      const sportStmt = this.db.prepare(`
        SELECT sport, COUNT(*) as count, AVG(profit) as avg_profit
        FROM opportunities 
        WHERE detected_at >= ?
        GROUP BY sport
      `);
      const sportRows = sportStmt.all(cutoff);
      for (const row of sportRows) {
        stats.bySport[row.sport] = {
          count: row.count,
          avgProfit: row.avg_profit
        };
      }
      
      // By country
      const countryStmt = this.db.prepare(`
        SELECT country, COUNT(*) as count
        FROM opportunities 
        WHERE detected_at >= ?
        GROUP BY country
      `);
      const countryRows = countryStmt.all(cutoff);
      for (const row of countryRows) {
        stats.byCountry[row.country] = row.count;
      }
      
      return stats;
    } catch (error) {
      console.error('[Database] Get statistics error:', error.message);
      return {};
    }
  }
  
  /**
   * Save settings
   */
  saveSetting(key, value) {
    try {
      const stmt = this.db.prepare(`
        INSERT OR REPLACE INTO settings (key, value, updated_at)
        VALUES (@key, @value, @updatedAt)
      `);
      
      stmt.run({
        key,
        value: JSON.stringify(value),
        updatedAt: Date.now()
      });
      
      return true;
    } catch (error) {
      console.error('[Database] Save setting error:', error.message);
      return false;
    }
  }
  
  /**
   * Get settings
   */
  getSetting(key, defaultValue = null) {
    try {
      const stmt = this.db.prepare('SELECT value FROM settings WHERE key = ?');
      const row = stmt.get(key);
      
      if (row) {
        return JSON.parse(row.value);
      }
      
      return defaultValue;
    } catch (error) {
      console.error('[Database] Get setting error:', error.message);
      return defaultValue;
    }
  }
  
  /**
   * Clean up old data
   */
  cleanup(keepDays = 30) {
    try {
      const cutoff = Date.now() - (keepDays * 24 * 60 * 60 * 1000);
      
      // Delete old archived opportunities
      this.db.prepare('DELETE FROM opportunity_history WHERE archived_at < ?').run(cutoff);
      
      // Delete old system stats
      this.db.prepare('DELETE FROM system_stats WHERE date < ?').run(
        new Date(cutoff).toISOString().split('T')[0]
      );
      
      // Vacuum database
      this.db.exec('VACUUM');
      
      console.log(`[Database] Cleaned up data older than ${keepDays} days`);
      return true;
    } catch (error) {
      console.error('[Database] Cleanup error:', error.message);
      return false;
    }
  }
  
  /**
   * Parse opportunity row from database
   */
  parseOpportunityRow(row) {
    return {
      id: row.id,
      type: row.type,
      event: {
        id: row.event_id,
        name: row.event_name,
        sport: row.sport,
        league: row.league,
        country: row.country
      },
      market: {
        type: row.market_type,
        label: row.market_label
      },
      legs: JSON.parse(row.legs),
      totalImpliedProb: row.total_implied_prob,
      spread: row.spread,
      profit: row.profit,
      roi: row.roi,
      stakes: row.stakes ? JSON.parse(row.stakes) : null,
      detectedAt: row.detected_at,
      updatedAt: row.updated_at,
      expiredAt: row.expired_at,
      status: row.status
    };
  }
  
  /**
   * Close database connection
   */
  close() {
    if (this.db) {
      this.db.close();
      this.db = null;
      this.isInitialized = false;
    }
  }
}

module.exports = ArbDatabase;
