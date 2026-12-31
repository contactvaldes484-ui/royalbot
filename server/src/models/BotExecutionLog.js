'use strict';
const mongoose = require('mongoose');

const BotExecutionLogSchema = new mongoose.Schema({
  user:      { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  strategy:  { type: mongoose.Schema.Types.ObjectId, ref: 'UserStrategy', required: true, index: true },
  session:   { type: mongoose.Schema.Types.ObjectId, ref: 'BotExecutionSession', required: true, index: true },
  level:     { type: String, enum: ['info', 'trade', 'warn', 'error'], default: 'info' },
  message:   { type: String, required: true },
  metadata:  { type: mongoose.Schema.Types.Mixed, default: null },
  ts:        { type: Date, default: Date.now, index: true },
}, { timestamps: false });

BotExecutionLogSchema.index({ session: 1, ts: -1 });

module.exports = mongoose.model('BotExecutionLog', BotExecutionLogSchema);
