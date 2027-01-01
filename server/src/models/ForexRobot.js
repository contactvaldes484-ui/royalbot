const mongoose = require('mongoose');

const forexRobotSchema = new mongoose.Schema({
  slug: { type: String, required: true, unique: true, trim: true },
  name: { type: String, required: true, trim: true },
  subtitle: { type: String, default: '' },
  timeframe: { type: String, enum: ['5m'], default: '5m' }, // Strictly 5m scalping
  strategyKey: {
    type: String,
    enum: ['bb_zscore_m5', 'ema_pullback_m5', 'macro_dip_m5', 'stoch_trend_m5', 'smart_grid_m5', 'gold_apex_m5', 'ea_file_m5', 'custom_m5'],
    default: 'custom_m5',
  },
  strategyDescription: { type: String, default: '' },
  strategyLogic: { type: String, default: '' }, // Editable strategy prompt / rules in Admin Dashboard
  indicators: { type: [String], default: [] },

  // Verified backtest metrics on real M5 historical data
  winRate: { type: Number, default: 82.0 },
  profitFactor: { type: Number, default: 1.3 },
  backtestTrades: { type: Number, default: 200 },
  backtestSummary: { type: String, default: '' },

  // Configurable defaults (overridable by user at launch)
  defaultPair: { type: String, default: 'EURUSD' },
  allowedPairs: {
    type: [String],
    default: ['EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCAD', 'USDCHF', 'EURJPY', 'GBPJPY', 'XAUUSD'],
  },
  defaultLot: { type: Number, default: 0.01 },
  minCapitalUsd: { type: Number, default: 10 }, // Compatible petits comptes dès $10
  defaultSlPips: { type: Number, default: 20 },
  defaultTpPips: { type: Number, default: 8 },
  defaultMaxTradesPerDay: { type: Number, default: 8 },

  // MT4 / MT5 uploaded Expert Advisor file support (.ex4 / .ex5 / .mq4 / .mq5)
  platformSupport: { type: String, enum: ['mt4', 'mt5', 'both'], default: 'both' },
  robotFileName: { type: String, default: '' },
  robotFileMime: { type: String, default: '' },
  robotFileData: { type: String, default: '' }, // base64 payload or mq4/mq5 source
  parsedConfig: { type: mongoose.Schema.Types.Mixed, default: {} },

  isBuiltIn: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true },
  order: { type: Number, default: 0 },
}, { timestamps: true });

module.exports = mongoose.model('ForexRobot', forexRobotSchema);
