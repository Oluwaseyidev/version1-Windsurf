import React from 'react';
import { Filter, Globe, Trophy, Building2, Percent, TrendingUp } from 'lucide-react';
import { FilterState, SystemStats } from '../types';

interface SidebarProps {
  filters: FilterState;
  onFilterChange: (filters: FilterState) => void;
  availableFilters: {
    sports: string[];
    countries: string[];
    leagues: string[];
    bookmakers: string[];
  };
  stats: SystemStats;
}

const Sidebar: React.FC<SidebarProps> = ({ 
  filters, 
  onFilterChange, 
  availableFilters,
  stats 
}) => {
  const handleChange = (key: keyof FilterState, value: string | number) => {
    onFilterChange({ ...filters, [key]: value });
  };

  const clearFilters = () => {
    onFilterChange({
      sport: '',
      country: '',
      league: '',
      bookmaker: '',
      minProfit: 0.5
    });
  };

  return (
    <aside className="w-72 bg-surface border-r border-border flex flex-col">
      {/* Filters Header */}
      <div className="p-4 border-b border-border">
        <div className="flex items-center gap-2 mb-1">
          <Filter className="w-5 h-5 text-primary" />
          <h2 className="font-semibold text-text-primary">Filters</h2>
        </div>
        <p className="text-xs text-text-muted">Refine arbitrage opportunities</p>
      </div>

      {/* Filter Controls */}
      <div className="flex-1 overflow-auto p-4 space-y-4">
        {/* Sport Filter */}
        <div>
          <label className="flex items-center gap-2 text-sm text-text-secondary mb-2">
            <Trophy className="w-4 h-4" />
            Sport
          </label>
          <select
            value={filters.sport}
            onChange={(e) => handleChange('sport', e.target.value)}
            className="input w-full"
          >
            <option value="">All Sports</option>
            {availableFilters.sports.map(sport => (
              <option key={sport} value={sport}>{sport}</option>
            ))}
          </select>
        </div>

        {/* Country Filter */}
        <div>
          <label className="flex items-center gap-2 text-sm text-text-secondary mb-2">
            <Globe className="w-4 h-4" />
            Country
          </label>
          <select
            value={filters.country}
            onChange={(e) => handleChange('country', e.target.value)}
            className="input w-full"
          >
            <option value="">All Countries</option>
            {availableFilters.countries.map(country => (
              <option key={country} value={country}>{country}</option>
            ))}
          </select>
        </div>

        {/* League Filter */}
        <div>
          <label className="flex items-center gap-2 text-sm text-text-secondary mb-2">
            <Building2 className="w-4 h-4" />
            League
          </label>
          <select
            value={filters.league}
            onChange={(e) => handleChange('league', e.target.value)}
            className="input w-full"
          >
            <option value="">All Leagues</option>
            {availableFilters.leagues.map(league => (
              <option key={league} value={league}>{league}</option>
            ))}
          </select>
        </div>

        {/* Bookmaker Filter */}
        <div>
          <label className="flex items-center gap-2 text-sm text-text-secondary mb-2">
            <Building2 className="w-4 h-4" />
            Bookmaker
          </label>
          <select
            value={filters.bookmaker}
            onChange={(e) => handleChange('bookmaker', e.target.value)}
            className="input w-full"
          >
            <option value="">All Bookmakers</option>
            {availableFilters.bookmakers.map(bookmaker => (
              <option key={bookmaker} value={bookmaker}>{bookmaker}</option>
            ))}
          </select>
        </div>

        {/* Min Profit Filter */}
        <div>
          <label className="flex items-center gap-2 text-sm text-text-secondary mb-2">
            <Percent className="w-4 h-4" />
            Min Profit: {filters.minProfit}%
          </label>
          <input
            type="range"
            min="0.1"
            max="5"
            step="0.1"
            value={filters.minProfit}
            onChange={(e) => handleChange('minProfit', parseFloat(e.target.value))}
            className="w-full h-2 bg-surface-elevated rounded-lg appearance-none cursor-pointer accent-primary"
          />
          <div className="flex justify-between text-xs text-text-muted mt-1">
            <span>0.1%</span>
            <span>5%</span>
          </div>
        </div>

        {/* Clear Filters */}
        <button
          onClick={clearFilters}
          className="w-full py-2 text-sm text-text-secondary hover:text-text-primary border border-border hover:border-primary rounded-lg transition-colors"
        >
          Clear All Filters
        </button>
      </div>

      {/* Stats Summary */}
      <div className="p-4 border-t border-border bg-surface-elevated">
        <div className="flex items-center gap-2 mb-3">
          <TrendingUp className="w-4 h-4 text-primary" />
          <span className="text-sm font-medium text-text-primary">System Stats</span>
        </div>
        
        <div className="space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-text-secondary">Events Tracked</span>
            <span className="font-mono text-text-primary">{stats.totalEvents.toLocaleString()}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-text-secondary">Active Arbs</span>
            <span className="font-mono text-success">{stats.activeOpportunities}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-text-secondary">Total Found</span>
            <span className="font-mono text-primary">{stats.arbitrage.totalFound.toLocaleString()}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-text-secondary">Avg Scan Time</span>
            <span className="font-mono text-text-primary">{stats.arbitrage.avgScanTime.toFixed(1)}ms</span>
          </div>
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
