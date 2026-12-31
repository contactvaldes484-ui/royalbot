'use strict';
const mongoose = require('mongoose');

const BotPerformanceSchema = new mongoose.Schema({
  user:                 { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  strategy:             { type: mongoose.Schema.Types.ObjectId, ref: 'UserStrategy', required: true },
  mode:                 { type: String, enum: ['demo', 'real'], required: true, default: 'demo' },

  totalTrades:          { type: Number, default: 0 },
  winningTrades:        { type: Number, default: 0 },
  losingTrades:         { type: Number, default: 0 },
  winRate:              { type: Number, default: 0 },
  totalProfit:          { type: Number, default: 0 },
  totalLoss:            { type: Number, default: 0 },
  netProfit:            { type: Number, default: 0 },
  maxDrawdown:          { type: Number, default: 0 },
  maxConsecutiveWins:   { type: Number, default: 0 },
  maxConsecutiveLosses: { type: Number, default: 0 },
  lastTradeAt:          { type: Date, default: null },
}, { timestamps: true });

BotPerformanceSchema.index({ user: 1, strategy: 1, mode: 1 }, { unique: true });

module.exports = mongoose.model('BotPerformance', BotPerformanceSchema);
