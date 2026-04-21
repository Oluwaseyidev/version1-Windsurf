import React, { useState } from 'react';
import { ArrowUpDown, Clock, Calculator, ExternalLink, AlertCircle } from 'lucide-react';
import { Opportunity } from '../types';
import { formatDistanceToNow } from 'date-fns';

interface OpportunitiesTableProps {
  opportunities: Opportunity[];
  onOpenCalculator: (opportunity: Opportunity) => void;
}

type SortField = 'profit' | 'spread' | 'startTime' | 'sport';
type SortDirection = 'asc' | 'desc';

const OpportunitiesTable: React.FC<OpportunitiesTableProps> = ({ 
  opportunities, 
  onOpenCalculator 
}) => {
  const [sortField, setSortField] = useState<SortField>('profit');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('desc');
    }
  };

  const sortedOpportunities = [...opportunities].sort((a, b) => {
    let comparison = 0;
    
    switch (sortField) {
      case 'profit':
        comparison = a.profit - b.profit;
        break;
      case 'spread':
        comparison = a.spread - b.spread;
        break;
      case 'startTime':
        comparison = new Date(a.event.startTime).getTime() - new Date(b.event.startTime).getTime();
        break;
      case 'sport':
        comparison = a.event.sport.localeCompare(b.event.sport);
        break;
    }
    
    return sortDirection === 'asc' ? comparison : -comparison;
  });

  const getProfitBadgeClass = (profit: number) => {
    if (profit >= 2) return 'profit-badge high';
    if (profit >= 1) return 'profit-badge medium';
    return 'profit-badge low';
  };

  const getTimeUntilStart = (startTime: string) => {
    try {
      return formatDistanceToNow(new Date(startTime), { addSuffix: true });
    } catch {
      return 'Unknown';
    }
  };

  if (opportunities.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-96 text-text-secondary">
        <AlertCircle className="w-12 h-12 mb-4 opacity-50" />
        <p className="text-lg">No arbitrage opportunities found</p>
        <p className="text-sm mt-2">Adjust filters or wait for new opportunities</p>
      </div>
    );
  }

  return (
    <div className="bg-surface rounded-xl border border-border overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="bg-surface-elevated border-b border-border">
              <th className="text-left py-3 px-4 text-xs font-semibold text-text-secondary uppercase tracking-wider">
                <button 
                  className="flex items-center gap-1 hover:text-text-primary"
                  onClick={() => handleSort('sport')}
                >
                  Sport
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="text-left py-3 px-4 text-xs font-semibold text-text-secondary uppercase tracking-wider">
                Event
              </th>
              <th className="text-left py-3 px-4 text-xs font-semibold text-text-secondary uppercase tracking-wider">
                Market
              </th>
              <th className="text-left py-3 px-4 text-xs font-semibold text-text-secondary uppercase tracking-wider">
                Bookmakers
              </th>
              <th className="text-left py-3 px-4 text-xs font-semibold text-text-secondary uppercase tracking-wider">
                <button 
                  className="flex items-center gap-1 hover:text-text-primary"
                  onClick={() => handleSort('spread')}
                >
                  Spread
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="text-left py-3 px-4 text-xs font-semibold text-text-secondary uppercase tracking-wider">
                <button 
                  className="flex items-center gap-1 hover:text-text-primary"
                  onClick={() => handleSort('profit')}
                >
                  Profit
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="text-left py-3 px-4 text-xs font-semibold text-text-secondary uppercase tracking-wider">
                <button 
                  className="flex items-center gap-1 hover:text-text-primary"
                  onClick={() => handleSort('startTime')}
                >
                  Starts
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="text-center py-3 px-4 text-xs font-semibold text-text-secondary uppercase tracking-wider">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {sortedOpportunities.map((opp) => (
              <tr 
                key={opp.id} 
                className="tr-hover transition-colors"
              >
                <td className="py-3 px-4">
                  <div className="flex items-center gap-2">
                    <span className="text-lg">
                      {opp.event.sport === 'Football' && '⚽'}
                      {opp.event.sport === 'Basketball' && '🏀'}
                      {opp.event.sport === 'Tennis' && '🎾'}
                      {opp.event.sport === 'Baseball' && '⚾'}
                      {opp.event.sport === 'Ice Hockey' && '🏒'}
                      {opp.event.sport === 'American Football' && '🏈'}
                    </span>
                    <span className="text-sm text-text-secondary">{opp.event.sport}</span>
                  </div>
                </td>
                <td className="py-3 px-4">
                  <div>
                    <p className="text-sm font-medium text-text-primary">{opp.event.name}</p>
                    <p className="text-xs text-text-muted">{opp.event.league} • {opp.event.country}</p>
                  </div>
                </td>
                <td className="py-3 px-4">
                  <div className="text-sm text-text-primary">{opp.market.type}</div>
                  {opp.market.line && (
                    <p className="text-xs text-text-muted">Line: {opp.market.line}</p>
                  )}
                </td>
                <td className="py-3 px-4">
                  <div className="flex flex-wrap gap-1">
                    {opp.legs.map((leg, idx) => (
                      <span 
                        key={idx}
                        className="text-xs px-2 py-1 bg-surface-elevated rounded text-text-secondary"
                      >
                        {leg.bookmaker}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="py-3 px-4">
                  <span className="font-mono text-sm text-text-primary">
                    {opp.spread.toFixed(2)}%
                  </span>
                </td>
                <td className="py-3 px-4">
                  <span className={getProfitBadgeClass(opp.profit)}>
                    +{opp.profit.toFixed(2)}%
                  </span>
                </td>
                <td className="py-3 px-4">
                  <div className="flex items-center gap-1 text-sm text-text-secondary">
                    <Clock className="w-3 h-3" />
                    {getTimeUntilStart(opp.event.startTime)}
                  </div>
                </td>
                <td className="py-3 px-4">
                  <div className="flex items-center justify-center gap-2">
                    <button
                      onClick={() => onOpenCalculator(opp)}
                      className="p-2 text-primary hover:bg-primary/10 rounded-lg transition-colors"
                      title="Calculate Stakes"
                    >
                      <Calculator className="w-4 h-4" />
                    </button>
                    <button
                      className="p-2 text-text-secondary hover:text-text-primary hover:bg-surface-elevated rounded-lg transition-colors"
                      title="Open Event"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default OpportunitiesTable;
