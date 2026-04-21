import React, { useState, useEffect } from 'react';
import { X, Calculator as CalculatorIcon, TrendingUp, DollarSign } from 'lucide-react';
import { Opportunity } from '../types';

interface CalculatorProps {
  opportunity: Opportunity;
  onClose: () => void;
}

interface CalculationResult {
  stakes: number[];
  totalStake: number;
  guaranteedReturn: number;
  profit: number;
  roi: number;
}

const Calculator: React.FC<CalculatorProps> = ({ opportunity, onClose }) => {
  const [bankroll, setBankroll] = useState<number>(1000);
  const [customStakes, setCustomStakes] = useState<number[]>([]);
  const [useCustomStakes, setUseCustomStakes] = useState(false);
  const [result, setResult] = useState<CalculationResult | null>(null);

  // Calculate optimal stakes
  useEffect(() => {
    calculateStakes();
  }, [bankroll, opportunity, useCustomStakes, customStakes]);

  const calculateStakes = () => {
    const odds = opportunity.legs.map(leg => leg.effectiveOdds || leg.odds);
    
    if (useCustomStakes && customStakes.length === odds.length) {
      // Use custom stakes
      const totalStake = customStakes.reduce((sum, s) => sum + s, 0);
      const returns = odds.map((odd, idx) => customStakes[idx] * odd);
      const guaranteedReturn = Math.min(...returns);
      const profit = guaranteedReturn - totalStake;
      const roi = (profit / totalStake) * 100;

      setResult({
        stakes: customStakes,
        totalStake,
        guaranteedReturn,
        profit,
        roi
      });
    } else {
      // Calculate optimal stakes based on implied probabilities
      const impliedProbs = odds.map(o => 1 / o);
      const totalImpliedProb = impliedProbs.reduce((sum, p) => sum + p, 0);
      
      const stakes = impliedProbs.map(prob => (bankroll * prob) / totalImpliedProb);
      const returns = stakes.map((stake, idx) => stake * odds[idx]);
      const guaranteedReturn = Math.min(...returns);
      const profit = guaranteedReturn - bankroll;
      const roi = (profit / bankroll) * 100;

      setResult({
        stakes,
        totalStake: bankroll,
        guaranteedReturn,
        profit,
        roi
      });
    }
  };

  const handleCustomStakeChange = (index: number, value: string) => {
    const newStakes = [...customStakes];
    newStakes[index] = parseFloat(value) || 0;
    setCustomStakes(newStakes);
  };

  // Initialize custom stakes array when opportunity changes
  useEffect(() => {
    setCustomStakes(opportunity.legs.map(() => 0));
  }, [opportunity]);

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-surface rounded-xl border border-border w-full max-w-2xl mx-4 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-primary/10 rounded-lg">
              <CalculatorIcon className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h2 className="font-semibold text-text-primary">Arbitrage Calculator</h2>
              <p className="text-xs text-text-muted">{opportunity.event.name}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-text-secondary hover:text-text-primary hover:bg-surface-elevated rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6">
          {/* Event Details */}
          <div className="bg-surface-elevated rounded-lg p-4 border border-border">
            <div className="grid grid-cols-3 gap-4 text-sm">
              <div>
                <span className="text-text-secondary">Sport:</span>
                <p className="text-text-primary font-medium">{opportunity.event.sport}</p>
              </div>
              <div>
                <span className="text-text-secondary">Market:</span>
                <p className="text-text-primary font-medium">{opportunity.market.type}</p>
              </div>
              <div>
                <span className="text-text-secondary">Type:</span>
                <p className="text-text-primary font-medium">{opportunity.type}</p>
              </div>
            </div>
          </div>

          {/* Bankroll Input */}
          <div>
            <label className="block text-sm text-text-secondary mb-2">
              Total Bankroll / Stake
            </label>
            <div className="relative">
              <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
              <input
                type="number"
                value={bankroll}
                onChange={(e) => setBankroll(parseFloat(e.target.value) || 0)}
                className="input w-full pl-10"
                min="1"
                step="10"
                disabled={useCustomStakes}
              />
            </div>
          </div>

          {/* Custom Stakes Toggle */}
          <div className="flex items-center gap-3">
            <input
              type="checkbox"
              id="customStakes"
              checked={useCustomStakes}
              onChange={(e) => setUseCustomStakes(e.target.checked)}
              className="w-4 h-4 accent-primary"
            />
            <label htmlFor="customStakes" className="text-sm text-text-secondary cursor-pointer">
              Use custom stake per outcome
            </label>
          </div>

          {/* Stakes Table */}
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left py-2 px-3 text-xs text-text-secondary">Outcome</th>
                  <th className="text-left py-2 px-3 text-xs text-text-secondary">Bookmaker</th>
                  <th className="text-left py-2 px-3 text-xs text-text-secondary">Odds</th>
                  <th className="text-left py-2 px-3 text-xs text-text-secondary">
                    {useCustomStakes ? 'Custom Stake' : 'Calculated Stake'}
                  </th>
                  <th className="text-left py-2 px-3 text-xs text-text-secondary">Return</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {opportunity.legs.map((leg, idx) => (
                  <tr key={idx}>
                    <td className="py-3 px-3">
                      <span className="text-sm font-medium text-text-primary">
                        {leg.outcome}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <span className="text-sm text-text-secondary">{leg.bookmaker}</span>
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-mono text-sm text-primary">{leg.odds.toFixed(3)}</span>
                      {leg.commission > 0 && (
                        <span className="text-xs text-text-muted ml-1">
                          (-{leg.commission * 100}%)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      {useCustomStakes ? (
                        <input
                          type="number"
                          value={customStakes[idx] || ''}
                          onChange={(e) => handleCustomStakeChange(idx, e.target.value)}
                          className="input w-28"
                          placeholder="0.00"
                          min="0"
                          step="0.01"
                        />
                      ) : (
                        <span className="font-mono text-sm text-text-primary">
                          ${result?.stakes[idx]?.toFixed(2) || '0.00'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-mono text-sm text-success">
                        ${result ? (result.stakes[idx] * (leg.effectiveOdds || leg.odds)).toFixed(2) : '0.00'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Results Summary */}
          {result && (
            <div className="bg-surface-elevated rounded-lg p-4 border border-border">
              <div className="flex items-center gap-2 mb-4">
                <TrendingUp className="w-5 h-5 text-success" />
                <span className="font-semibold text-text-primary">Calculation Results</span>
              </div>
              
              <div className="grid grid-cols-4 gap-4">
                <div>
                  <p className="text-xs text-text-secondary">Total Stake</p>
                  <p className="font-mono text-lg text-text-primary">
                    ${result.totalStake.toFixed(2)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-text-secondary">Guaranteed Return</p>
                  <p className="font-mono text-lg text-primary">
                    ${result.guaranteedReturn.toFixed(2)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-text-secondary">Profit</p>
                  <p className="font-mono text-lg text-success">
                    +${result.profit.toFixed(2)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-text-secondary">ROI</p>
                  <p className="font-mono text-lg text-success">
                    +{result.roi.toFixed(2)}%
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between p-4 border-t border-border bg-surface-elevated">
          <p className="text-xs text-text-muted">
            * Always verify odds before placing bets
          </p>
          <div className="flex gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 text-sm text-text-secondary hover:text-text-primary transition-colors"
            >
              Close
            </button>
            <button
              onClick={() => {
                // Copy stakes to clipboard
                if (result) {
                  const text = opportunity.legs.map((leg, idx) => 
                    `${leg.bookmaker} - ${leg.outcome}: $${result.stakes[idx].toFixed(2)}`
                  ).join('\n');
                  navigator.clipboard.writeText(text);
                  alert('Stakes copied to clipboard!');
                }
              }}
              className="px-4 py-2 bg-primary text-background rounded-lg text-sm font-medium hover:bg-primary-dark transition-colors"
            >
              Copy Stakes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Calculator;
