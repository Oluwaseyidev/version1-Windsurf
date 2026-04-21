import React from 'react';
import { Activity, Zap, Settings, Bell } from 'lucide-react';

interface HeaderProps {
  isConnected: boolean;
  opportunityCount: number;
}

const Header: React.FC<HeaderProps> = ({ isConnected, opportunityCount }) => {
  return (
    <header className="h-16 bg-surface border-b border-border flex items-center justify-between px-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 bg-gradient-to-br from-primary to-success rounded-lg flex items-center justify-center">
          <Zap className="w-6 h-6 text-background" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-text-primary">
            MAD Arb Scanner
            <span className="text-primary ml-2">Pro</span>
          </h1>
          <p className="text-xs text-text-muted">High-Performance Arbitrage Detection</p>
        </div>
      </div>

      <div className="flex items-center gap-6">
        {/* Connection Status */}
        <div className="flex items-center gap-2">
          <Activity className={`w-4 h-4 ${isConnected ? 'text-success' : 'text-danger'}`} />
          <span className={`text-sm font-medium ${isConnected ? 'text-success' : 'text-danger'}`}>
            {isConnected ? 'Connected' : 'Disconnected'}
          </span>
          <span className={`status-dot ${isConnected ? 'active' : 'error'}`} />
        </div>

        {/* Active Opportunities Count */}
        <div className="flex items-center gap-2 px-3 py-1.5 bg-surface-elevated rounded-lg">
          <span className="text-sm text-text-secondary">Active:</span>
          <span className="text-sm font-bold text-success">{opportunityCount}</span>
        </div>

        {/* Notifications */}
        <button className="p-2 text-text-secondary hover:text-text-primary hover:bg-surface-elevated rounded-lg transition-colors">
          <Bell className="w-5 h-5" />
        </button>

        {/* Settings */}
        <button className="p-2 text-text-secondary hover:text-text-primary hover:bg-surface-elevated rounded-lg transition-colors">
          <Settings className="w-5 h-5" />
        </button>
      </div>
    </header>
  );
};

export default Header;
