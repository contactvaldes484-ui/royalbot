'use strict';
const mongoose = require('mongoose');

const BotConfigurationSchema = new mongoose.Schema({
  user:         { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  strategy:     { type: mongoose.Schema.Types.ObjectId, ref: 'UserStrategy', required: true, unique: true },
  derivAccount: { type: mongoose.Schema.Types.ObjectId, ref: 'DerivAccount', default: null },
  mode:         { type: String, enum: ['demo', 'real'], default: 'demo' },

  // Safety guardrails (applied in addition to Money Management blocks)
  minStake:             { type: Number, default: 0.35 },
  maxStake:             { type: Number, default: 100 },
  maxDailyLoss:         { type: Number, default: 50 },
  dailyProfitTarget:    { type: Number, default: 100 },
  maxConsecutiveLosses: { type: Number, default: 8 },
  maxConsecutiveWins:   { type: Number, default: 0 },
  stopAtBalance:        { type: Number, default: 0 },
  maxTradesPerSession:  { type: Number, default: 200 },
  cooldownMs:           { type: Number, default: 1500 },

  // Explicit user authorization tracking for Real Mode
  realModeAuthorizedAt: { type: Date, default: null },
}, { timestamps: true });

module.exports = mongoose.model('BotConfiguration', BotConfigurationSchema);
