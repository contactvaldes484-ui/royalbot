export interface DerivMarketSymbol {
  symbol: string
  displayName: string
  market: string
  marketDisplay: string
  submarket: string
  submarketDisplay: string
  pip?: number
  isTradingSuspended?: boolean
}

export interface DerivMarketGroup {
  market: string
  label: string
  symbols: DerivMarketSymbol[]
}

export interface DerivSupportedContract {
  contractType: string
  display: string
  category: string
  categoryDisplay: string
  barriers: number
  minDuration: string
  maxDuration: string
  expiryTypes: string[]
}

export interface StrategyValidation {
  valid: boolean
  errors: string[]
  warnings: string[]
  unsupportedBlocks: string[]
  ir?: any
}

export interface UserStrategyRecord {
  _id: string
  name: string
  description?: string
  blocklyXml: string
  blocklyJson: any
  market: string
  symbol: string
  contractType: string
  currency: string
  stake: number
  duration: number
  durationUnit: string
  mode: 'demo' | 'real'
  status: 'draft' | 'ready' | 'running' | 'stopped' | 'error'
  currentVersion: number
  lastValidation?: StrategyValidation
  performance?: {
    demo?: BotPerformanceRecord
    real?: BotPerformanceRecord
  }
  activeSession?: BotSessionRecord | null
  createdAt: string
  updatedAt: string
}

export interface BotPerformanceRecord {
  totalTrades: number
  winningTrades: number
  losingTrades: number
  winRate: number
  totalProfit: number
  totalLoss: number
  netProfit: number
  maxDrawdown: number
  maxConsecutiveWins: number
  maxConsecutiveLosses: number
}

export interface BotSessionRecord {
  _id: string
  strategy: string
  strategyName: string
  derivAccount: string
  loginId: string
  currency: string
  mode: 'demo' | 'real'
  symbol: string
  contractType: string
  status: 'running' | 'stopping' | 'stopped' | 'error'
  stopReason?: string
  lastError?: string
  startBalance: number
  currentBalance: number
  openContract?: {
    contractId: string
    symbol: string
    contractType: string
    buyPrice: number
    payout: number
    currentSpot?: number | null
    profit: number
    isValidToSell: boolean
    status: string
  } | null
  stats: {
    totalTrades: number
    wins: number
    losses: number
    totalProfit: number
    totalLoss: number
    netProfit: number
    winRate: number
    currentStake: number
    consecutiveWins: number
    consecutiveLosses: number
    maxDrawdown: number
  }
  startedAt: string
  stoppedAt?: string | null
}

export interface BotTransactionRecord {
  _id: string
  contractId: string
  symbol: string
  contractType: string
  buyPrice: number
  payout: number
  sellPrice: number
  profit: number
  isSoldEarly?: boolean
  entrySpot?: number | null
  exitSpot?: number | null
  status: 'open' | 'won' | 'lost' | 'sold' | 'error'
  mode: 'demo' | 'real'
  openedAt: string
  closedAt?: string | null
}

export interface BotLogRecord {
  _id?: string
  level: 'info' | 'trade' | 'warn' | 'error'
  message: string
  ts: string
}

export interface BacktestReport {
  success: boolean
  mode: 'historical_simulation'
  dataSource: string
  symbol: string
  ticksAnalyzed: number
  disclaimer: string
  warnings: string[]
  stopReason: string
  summary: {
    initialBalance: number
    finalBalance: number
    totalTrades: number
    winningTrades: number
    losingTrades: number
    winRate: number
    totalProfit: number
    totalLoss: number
    netProfit: number
    maxDrawdown: number
    maxConsecutiveWins: number
    maxConsecutiveLosses: number
  }
  trades: Array<{
    index: number
    time: number
    symbol: string
    contractType: string
    stake: number
    entrySpot: number
    exitSpot: number
    profit: number
    balanceAfter: number
    status: 'won' | 'lost'
  }>
  logs: Array<{ level: string; message: string; ts: number }>
  errors?: string[]
}
