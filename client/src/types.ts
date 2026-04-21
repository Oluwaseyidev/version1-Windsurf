export interface Event {
  id: string;
  name: string;
  sport: string;
  league: string;
  country: string;
  startTime: string;
}

export interface Market {
  type: string;
  label: string;
  line: number | null;
}

export interface Odds {
  bookmaker: string;
  odds: number;
}

export interface Outcome {
  name: string;
  label: string;
  odds: Odds[];
}

export interface Leg {
  outcome: string;
  bookmaker: string;
  odds: number;
  effectiveOdds: number;
  impliedProb: number;
  stake: number;
  commission: number;
}

export interface Stakes {
  stake1: number;
  stake2: number;
  stake3?: number;
  totalStake: number;
  guaranteedReturn: number;
  guaranteedProfit: number;
  profitPercent: number;
}

export interface Opportunity {
  id: string;
  type: '2-way' | '3-way';
  event: Event;
  market: Market;
  legs: Leg[];
  totalImpliedProb: number;
  spread: number;
  profit: number;
  roi: number;
  stakes: Stakes;
  detectedAt?: number;
  updatedAt?: number;
  status?: 'active' | 'expired' | 'started';
}

export interface FilterState {
  sport: string;
  country: string;
  league: string;
  bookmaker: string;
  minProfit: number;
}

export interface PipelineStats {
  ingested: number;
  normalized: number;
  merged: number;
  errors: number;
  avgProcessingTime: number;
  queueDepth: number;
  totalEvents: number;
  sports: number;
  countries: number;
  leagues: number;
}

export interface ArbitrageStats {
  totalScanned: number;
  totalFound: number;
  avgScanTime: number;
  lastScanTime: number;
  activeOpportunities: number;
  historySize: number;
}

export interface BookmakerStatus {
  connected?: boolean;
  demoMode?: boolean;
  lastUpdate?: number;
  events?: number;
  error?: string;
}

export interface SystemStats {
  uptime: number;
  connections: number;
  activeOpportunities: number;
  totalEvents: number;
  pipeline: PipelineStats;
  arbitrage: ArbitrageStats;
  bookmakers: {
    isRunning: boolean;
    adapters: string[];
    stats: {
      bookmakerStatus: Record<string, BookmakerStatus>;
    };
  };
}

export interface WebSocketMessage {
  type: string;
  data?: any;
  message?: string;
}
