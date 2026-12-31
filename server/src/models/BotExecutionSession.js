'use strict';
const mongoose = require('mongoose');

const BotExecutionSessionSchema = new mongoose.Schema({
  user:          { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  strategy:      { type: mongoose.Schema.Types.ObjectId, ref: 'UserStrategy', required: true, index: true },
  strategyName:  { type: String, default: '' },
  derivAccount:  { type: mongoose.Schema.Types.ObjectId, ref: 'DerivAccount', required: true },
  loginId:       { type: String, default: '' },
  currency:      { type: String, default: 'USD' },
  mode:          { type: String, enum: ['demo', 'real'], required: true, default: 'demo' },
  symbol:        { type: String, default: 'R_100' },
  contractType:  { type: String, default: 'CALL' },

  status: {
    type: String,
    enum: ['running', 'stopping', 'stopped', 'error'],
    default: 'running',
    index: true,
  },
  stopReason:         { type: String, default: '' },
  lastError:          { type: String, default: '' },
  startBalance:       { type: Number, default: 0 },
  currentBalance:     { type: Number, default: 0 },
  realModeConfirmed:  { type: Boolean, default: false },
  emergencyStoppedAt: { type: Date, default: null },

  // Isolated runtime snapshot (stats + open contract)
  stats: {
    totalTrades:       { type: Number, default: 0 },
    wins:              { type: Number, default: 0 },
    losses:            { type: Number, default: 0 },
    totalProfit:       { type: Number, default: 0 },
    totalLoss:         { type: Number, default: 0 },
    netProfit:         { type: Number, default: 0 },
    winRate:           { type: Number, default: 0 },
    currentStake:      { type: Number, default: 1 },
    consecutiveWins:   { type: Number, default: 0 },
    consecutiveLosses: { type: Number, default: 0 },
    maxDrawdown:       { type: Number, default: 0 },
    peakProfit:        { type: Number, default: 0 },
  },
  openContract: { type: mongoose.Schema.Types.Mixed, default: null },

  startedAt: { type: Date, default: Date.now },
  stoppedAt: { type: Date, default: null },
}, { timestamps: true });

BotExecutionSessionSchema.index({ user: 1, status: 1, startedAt: -1 });

module.exports = mongoose.model('BotExecutionSession', BotExecutionSessionSchema);
