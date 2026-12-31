'use strict';
const mongoose = require('mongoose');

const UserStrategySchema = new mongoose.Schema({
  user:        { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name:        { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, default: '', maxlength: 1000 },

  // Google Blockly serialized workspace (XML for DBot compatibility + JSON state for lossless reload)
  blocklyXml:  { type: String, default: '' },
  blocklyJson: { type: mongoose.Schema.Types.Mixed, default: null },
  compiledIr:  { type: mongoose.Schema.Types.Mixed, default: null },

  // Summary metadata extracted from Trade Parameters block
  market:        { type: String, default: 'synthetic_index' },
  symbol:        { type: String, default: 'R_100' },
  contractType:  { type: String, default: 'CALL' },
  currency:      { type: String, default: 'USD' },
  stake:         { type: Number, default: 1 },
  duration:      { type: Number, default: 5 },
  durationUnit:  { type: String, default: 't' },

  mode:          { type: String, enum: ['demo', 'real'], default: 'demo' },
  status:        { type: String, enum: ['draft', 'ready', 'running', 'stopped', 'error'], default: 'draft', index: true },
  visibility:    { type: String, enum: ['private', 'template'], default: 'private' },
  currentVersion:{ type: Number, default: 1 },
  lastValidation:{ type: mongoose.Schema.Types.Mixed, default: null },
  isDeleted:     { type: Boolean, default: false, index: true },
}, { timestamps: true });

UserStrategySchema.index({ user: 1, isDeleted: 1, updatedAt: -1 });

module.exports = mongoose.model('UserStrategy', UserStrategySchema);
