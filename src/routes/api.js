/**
 * api.js
 * REST API routes for the arbitrage scanner
 */

const express = require('express');
const router = express.Router();

// GET /api/status - System status
router.get('/status', (req, res) => {
  // Will be populated by server
  res.json({
    status: 'ok',
    message: 'API is running'
  });
});

// GET /api/opportunities - Get current arbitrage opportunities
router.get('/opportunities', (req, res) => {
  const filters = {
    sport: req.query.sport,
    country: req.query.country,
    league: req.query.league,
    minProfit: req.query.minProfit ? parseFloat(req.query.minProfit) : undefined,
    limit: req.query.limit ? parseInt(req.query.limit) : 100
  };
  
  // Remove undefined filters
  Object.keys(filters).forEach(key => {
    if (filters[key] === undefined) delete filters[key];
  });
  
  // This will be populated by the server
  res.json({
    success: true,
    filters,
    data: []
  });
});

// GET /api/opportunities/:id - Get specific opportunity
router.get('/opportunities/:id', (req, res) => {
  res.json({
    success: true,
    id: req.params.id
  });
});

// GET /api/history - Get opportunity history
router.get('/history', (req, res) => {
  const filters = {
    sport: req.query.sport,
    dateFrom: req.query.dateFrom,
    dateTo: req.query.dateTo,
    limit: req.query.limit ? parseInt(req.query.limit) : 100
  };
  
  Object.keys(filters).forEach(key => {
    if (filters[key] === undefined) delete filters[key];
  });
  
  res.json({
    success: true,
    filters,
    data: []
  });
});

// POST /api/calculate - Calculate arbitrage stakes
router.post('/calculate', (req, res) => {
  const { type, odds, totalStake, bankroll } = req.body;
  
  if (!type || !odds) {
    return res.status(400).json({
      success: false,
      error: 'Missing required parameters: type, odds'
    });
  }
  
  // Calculation will be done by the arbitrage engine
  res.json({
    success: true,
    type,
    odds,
    totalStake: totalStake || bankroll || 1000,
    result: null
  });
});

// GET /api/filters - Get available filter options
router.get('/filters', (req, res) => {
  res.json({
    success: true,
    data: {
      sports: [],
      countries: [],
      leagues: [],
      bookmakers: [
        'Pinnacle', 'SBOBET', 'Betfair Exchange', 'Matchbook', 'Smarkets',
        'Betdaq', 'IBCbet', '3et', 'SingBet', 'ISN', 'IPM', 'Longma',
        'Marathonbet', '12Bet', 'Dafabet', '188Bet'
      ]
    }
  });
});

// GET /api/stats - Get system statistics
router.get('/stats', (req, res) => {
  const timeframe = req.query.timeframe || '24h';
  
  res.json({
    success: true,
    timeframe,
    data: {}
  });
});

// GET /api/bookmakers - Get bookmaker status
router.get('/bookmakers', (req, res) => {
  res.json({
    success: true,
    data: {
      bookmakers: [
        { name: 'Pinnacle', status: 'connected', demoMode: true },
        { name: 'Betfair Exchange', status: 'connected', demoMode: true },
        { name: 'SBOBET', status: 'demo', demoMode: true },
        { name: 'Matchbook', status: 'demo', demoMode: true },
        { name: 'Smarkets', status: 'demo', demoMode: true },
        { name: 'Betdaq', status: 'demo', demoMode: true },
        { name: 'IBCbet', status: 'demo', demoMode: true },
        { name: '3et', status: 'demo', demoMode: true },
        { name: 'SingBet', status: 'demo', demoMode: true },
        { name: 'ISN', status: 'demo', demoMode: true },
        { name: 'IPM', status: 'demo', demoMode: true },
        { name: 'Longma', status: 'demo', demoMode: true },
        { name: 'Marathonbet', status: 'demo', demoMode: true },
        { name: '12Bet', status: 'demo', demoMode: true },
        { name: 'Dafabet', status: 'demo', demoMode: true },
        { name: '188Bet', status: 'demo', demoMode: true }
      ]
    }
  });
});

// GET /api/events - Get all events
router.get('/events', (req, res) => {
  const filters = {
    sport: req.query.sport,
    country: req.query.country,
    league: req.query.league,
    bookmaker: req.query.bookmaker
  };
  
  Object.keys(filters).forEach(key => {
    if (filters[key] === undefined) delete filters[key];
  });
  
  res.json({
    success: true,
    filters,
    data: []
  });
});

// POST /api/settings - Update user settings
router.post('/settings', (req, res) => {
  const settings = req.body;
  
  res.json({
    success: true,
    settings
  });
});

// GET /api/settings - Get user settings
router.get('/settings', (req, res) => {
  res.json({
    success: true,
    settings: {
      minProfit: 0.5,
      defaultBankroll: 1000,
      notifications: true,
      soundAlerts: false,
      telegramAlerts: false
    }
  });
});

module.exports = router;
