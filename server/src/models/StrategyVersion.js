'use strict';
const mongoose = require('mongoose');

const StrategyVersionSchema = new mongoose.Schema({
  user:        { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  strategy:    { type: mongoose.Schema.Types.ObjectId, ref: 'UserStrategy', required: true, index: true },
  version:     { type: Number, required: true },
  name:        { type: String, default: '' },
  blocklyXml:  { type: String, default: '' },
  blocklyJson: { type: mongoose.Schema.Types.Mixed, default: null },
  changelog:   { type: String, default: 'Sauvegarde manuelle' },
}, { timestamps: true });

StrategyVersionSchema.index({ strategy: 1, version: -1 });

module.exports = mongoose.model('StrategyVersion', StrategyVersionSchema);
