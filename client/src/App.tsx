import React, { useState, useEffect, useCallback } from 'react';
import Header from './components/Header';
import Sidebar from './components/Sidebar';
import OpportunitiesTable from './components/OpportunitiesTable';
import Calculator from './components/Calculator';
import StatsPanel from './components/StatsPanel';
import { WebSocketProvider } from './hooks/useWebSocket';
import { Opportunity, FilterState, SystemStats } from './types';

function App() {
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [filters, setFilters] = useState<FilterState>({
    sport: '',
    country: '',
    league: '',
    bookmaker: '',
    minProfit: 0.5
  });
  const [stats, setStats] = useState<SystemStats>({
    uptime: 0,
    connections: 0,
    activeOpportunities: 0,
    totalEvents: 0,
    pipeline: { ingested: 0, normalized: 0, merged: 0, errors: 0, avgProcessingTime: 0, queueDepth: 0, totalEvents: 0, sports: 0, countries: 0, leagues: 0 },
    arbitrage: { totalScanned: 0, totalFound: 0, avgScanTime: 0, lastScanTime: 0, activeOpportunities: 0, historySize: 0 },
    bookmakers: { isRunning: false, adapters: [], stats: { bookmakerStatus: {} } }
  });
  const [availableFilters, setAvailableFilters] = useState({
    sports: [],
    countries: [],
    leagues: [],
    bookmakers: []
  });
  const [selectedOpportunity, setSelectedOpportunity] = useState<Opportunity | null>(null);
  const [isCalculatorOpen, setIsCalculatorOpen] = useState(false);
  const [isConnected, setIsConnected] = useState(false);

  // WebSocket connection
  useEffect(() => {
    const ws = new WebSocket(`ws://${window.location.hostname}:3001`);

    ws.onopen = () => {
      console.log('WebSocket connected');
      setIsConnected(true);
    };

    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      
      switch (message.type) {
        case 'init':
          setOpportunities(message.data.opportunities || []);
          setStats(message.data.stats || stats);
          setAvailableFilters(message.data.filters || availableFilters);
          break;
          
        case 'newOpportunity':
          setOpportunities(prev => {
            const exists = prev.find(o => o.id === message.data.id);
            if (exists) {
              return prev.map(o => o.id === message.data.id ? message.data : o);
            }
            return [message.data, ...prev].sort((a, b) => b.profit - a.profit);
          });
          break;
          
        case 'updatedOpportunity':
          setOpportunities(prev => 
            prev.map(o => o.id === message.data.id ? message.data : o)
                .sort((a, b) => b.profit - a.profit)
          );
          break;
          
        case 'expiredOpportunity':
          setOpportunities(prev => prev.filter(o => o.id !== message.data.id));
          break;
          
        case 'opportunities':
          setOpportunities(message.data);
          break;
          
        case 'stats':
          setStats(message.data);
          break;
      }
    };

    ws.onclose = () => {
      console.log('WebSocket disconnected');
      setIsConnected(false);
    };

    ws.onerror = (error) => {
      console.error('WebSocket error:', error);
      setIsConnected(false);
    };

    // Ping every 30 seconds to keep connection alive
    const pingInterval = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, 30000);

    return () => {
      clearInterval(pingInterval);
      ws.close();
    };
  }, []);

  // Apply filters
  const filteredOpportunities = opportunities.filter(opp => {
    if (filters.sport && opp.event.sport !== filters.sport) return false;
    if (filters.country && opp.event.country !== filters.country) return false;
    if (filters.league && opp.event.league !== filters.league) return false;
    if (filters.bookmaker && !opp.legs.some(l => l.bookmaker === filters.bookmaker)) return false;
    if (opp.profit < filters.minProfit) return false;
    return true;
  });

  const handleFilterChange = useCallback((newFilters: FilterState) => {
    setFilters(newFilters);
  }, []);

  const handleOpenCalculator = useCallback((opportunity: Opportunity) => {
    setSelectedOpportunity(opportunity);
    setIsCalculatorOpen(true);
  }, []);

  const handleCloseCalculator = useCallback(() => {
    setIsCalculatorOpen(false);
    setSelectedOpportunity(null);
  }, []);

  return (
    <div className="min-h-screen bg-background text-text-primary">
      <Header 
        isConnected={isConnected} 
        opportunityCount={opportunities.length}
      />
      
      <div className="flex h-[calc(100vh-64px)]">
        <Sidebar 
          filters={filters}
          onFilterChange={handleFilterChange}
          availableFilters={availableFilters}
          stats={stats}
        />
        
        <main className="flex-1 overflow-hidden flex flex-col">
          <StatsPanel stats={stats} opportunities={opportunities} />
          
          <div className="flex-1 overflow-auto p-4">
            <OpportunitiesTable 
              opportunities={filteredOpportunities}
              onOpenCalculator={handleOpenCalculator}
            />
          </div>
        </main>
      </div>

      {isCalculatorOpen && selectedOpportunity && (
        <Calculator 
          opportunity={selectedOpportunity}
          onClose={handleCloseCalculator}
        />
      )}
    </div>
  );
}

export default App;
