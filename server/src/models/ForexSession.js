const mongoose = require('mongoose');

const forexTradeSchema = new mongoose.Schema({
  ticket: { type: String, default: '' },
  side: { type: String, enum: ['BUY', 'SELL'], required: true },
  symbol: { type: String, required: true },
  lotSize: { type: Number, required: true },
  entryPrice: { type: Number, default: 0 },
  currentPrice: { type: Number, default: 0 },
  sl: { type: Number, default: 0 },
  tp: { type: Number, default: 0 },
  closePrice: { type: Number, default: 0 },
  pnl: { type: Number, default: 0 },
  status: { type: String, enum: ['open', 'won', 'lost', 'closed'], default: 'open' },
  gridLevel: { type: Number, default: 1 },
  signalReason: { type: String, default: '' },
  openedAt: { type: Date, default: Date.now },
  closedAt: { type: Date },
}, { _id: true });

const forexSessionSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  account: { type: mongoose.Schema.Types.ObjectId, ref: 'ForexAccount', required: true },
  robot: { type: mongoose.Schema.Types.ObjectId, ref: 'ForexRobot', required: false, default: null },
  robotSlug: { type: String, required: true },
  robotName: { type: String, required: true },

  // User launch settings
  symbol: { type: String, required: true, default: 'AUTO' }, // 'AUTO' scans all Forex pairs automatically
  pairs: { type: [String], default: [] },
  timeframe: { type: String, default: '5m' }, // Strictly 5m M5 scalping
  lotSize: { type: Number, required: true, default: 0.01 },
  maxTradesPerDay: { type: Number, required: true, default: 3 },
  autoSlTp: { type: Boolean, default: true }, // Auto-detect optimal SL/TP per signal using ATR + swing structure
  slPips: { type: Number, required: true, default: 18 },
  tpPips: { type: Number, required: true, default: 7 },

  // Runtime state
  status: { type: String, enum: ['running', 'stopped', 'error'], default: 'running', index: true },
  tradesToday: { type: Number, default: 0 },
  lastTradeDate: { type: String, default: '' }, // YYYY-MM-DD UTC
  totalTrades: { type: Number, default: 0 },
  wins: { type: Number, default: 0 },
  losses: { type: Number, default: 0 },
  netPnl: { type: Number, default: 0 },
  floatingPnl: { type: Number, default: 0 },
  lastSignal: { type: String, default: '' },
  lastCheckAt: { type: Date },
  lastError: { type: String, default: '' },
  beMovedTickets: { type: [String], default: [] },
  gridEnabled: { type: Boolean, default: false },
  gridMaxLevels: { type: Number, default: 1 },
  gridStepPips: { type: Number, default: 0 },
  gridAnchorPrice: { type: Number, default: 0 },
  gridTpPips: { type: Number, default: 0 },

  trades: { type: [forexTradeSchema], default: [] },
  logs: {
    type: [{
      ts: { type: Date, default: Date.now },
      level: { type: String, default: 'info' },
      message: { type: String, default: '' },
    }],
    default: [],
  },
}, { timestamps: true });

forexSessionSchema.index({ user: 1, status: 1 });

module.exports = mongoose.model('ForexSession', forexSessionSchema);
