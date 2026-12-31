'use strict';
const mongoose = require('mongoose');

const BotTransactionSchema = new mongoose.Schema({
  user:          { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  strategy:      { type: mongoose.Schema.Types.ObjectId, ref: 'UserStrategy', required: true, index: true },
  session:       { type: mongoose.Schema.Types.ObjectId, ref: 'BotExecutionSession', required: true, index: true },
  derivAccount:  { type: mongoose.Schema.Types.ObjectId, ref: 'DerivAccount', required: true },
  mode:          { type: String, enum: ['demo', 'real'], required: true, default: 'demo' },

  contractId:    { type: String, required: true, index: true },
  proposalId:    { type: String, default: '' },
  symbol:        { type: String, required: true },
  contractType:  { type: String, required: true },
  duration:      { type: Number, default: 5 },
  durationUnit:  { type: String, default: 't' },
  barrier:       { type: String, default: '' },
  barrier2:      { type: String, default: '' },

  buyPrice:      { type: Number, required: true },
  payout:        { type: Number, default: 0 },
  sellPrice:     { type: Number, default: 0 },
  profit:        { type: Number, default: 0 },
  isSoldEarly:   { type: Boolean, default: false },
  entrySpot:     { type: Number, default: null },
  exitSpot:      { type: Number, default: null },

  status:        { type: String, enum: ['open', 'won', 'lost', 'sold', 'error'], default: 'open', index: true },
  openedAt:      { type: Date, default: Date.now },
  closedAt:      { type: Date, default: null },
}, { timestamps: true });

BotTransactionSchema.index({ session: 1, openedAt: -1 });
BotTransactionSchema.index({ user: 1, strategy: 1, openedAt: -1 });

module.exports = mongoose.model('BotTransaction', BotTransactionSchema);
