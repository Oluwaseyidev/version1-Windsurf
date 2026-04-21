import React from 'react';
import { TrendingUp, Clock, Database, Activity } from 'lucide-react';
import { SystemStats, Opportunity } from '../types';

interface StatsPanelProps {
  stats: SystemStats;
  opportunities: Opportunity[];
}

const StatsPanel: React.FC<StatsPanelProps> = ({ stats, opportunities }) => {
  const formatUptime = (ms: number) => {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    
    if (days > 0) return `${days}d ${hours % 24}h ${minutes % 60}m`;
    if (hours > 0) return `${hours}h ${minutes % 60}m ${seconds % 60}s`;
    return `${minutes}m ${seconds % 60}s`;
  };

  const avgProfit = opportunities.length > 0 
    ? opportunities.reduce((sum, o) => sum + o.profit, 0) / opportunities.length 
    : 0;

  const maxProfit = opportunities.length > 0 
    ? Math.max(...opportunities.map(o => o.profit)) 
    : 0;

  return (
    <div className="bg-surface-elevated border-b border-border p-4">
      <div className="grid grid-cols-6 gap-4">
        {/* Uptime */}
        <div className="bg-surface rounded-lg p-3 border border-border">
          <div className="flex items-center gap-2 mb-2">
            <Clock className="w-4 h-4 text-primary" />
            <span className="text-xs text-text-secondary">Uptime</span>
          </div>
          <div className="font-mono text-lg text-text-primary">
            {formatUptime(stats.uptime)}
          </div>
        </div>

        {/* Active Opportunities */}
        <div className="bg-surface rounded-lg p-3 border border-border">
          <div className="flex items-center gap-2 mb-2">
            <Activity className="w-4 h-4 text-success" />
            <span className="text-xs text-text-secondary">Active Opportunities</span>
          </div>
          <div className="font-mono text-lg text-success">
            {opportunities.length}
          </div>
        </div>

        {/* Total Events */}
        <div className="bg-surface rounded-lg p-3 border border-border">
          <div className="flex items-center gap-2 mb-2">
            <Database className="w-4 h-4 text-warning" />
            <span className="text-xs text-text-secondary">Events Tracked</span>
          </div>
          <div className="font-mono text-lg text-text-primary">
            {stats.totalEvents.toLocaleString()}
          </div>
        </div>

        {/* Avg Profit */}
        <div className="bg-surface rounded-lg p-3 border border-border">
          <div className="flex items-center gap-2 mb-2">
            <TrendingUp className="w-4 h-4 text-primary" />
            <span className="text-xs text-text-secondary">Avg Profit</span>
          </div>
          <div className="font-mono text-lg text-primary">
            {avgProfit.toFixed(2)}%
          </div>
        </div>

        {/* Max Profit */}
        <div className="bg-surface rounded-lg p-3 border border-border">
          <div className="flex items-center gap-2 mb-2">
            <TrendingUp className="w-4 h-4 text-success" />
            <span className="text-xs text-text-secondary">Max Profit</span>
          </div>
          <div className="font-mono text-lg text-success">
            {maxProfit.toFixed(2)}%
          </div>
        </div>

        {/* Pipeline Status */}
        <div className="bg-surface rounded-lg p-3 border border-border">
          <div className="flex items-center gap-2 mb-2">
            <Activity className="w-4 h-4 text-warning" />
            <span className="text-xs text-text-secondary">Pipeline</span>
          </div>
          <div className="font-mono text-lg text-text-primary">
            {stats.pipeline.queueDepth > 0 ? `${stats.pipeline.queueDepth} queued` : 'Active'}
          </div>
        </div>
      </div>
    </div>
  );
};

export default StatsPanel;
