const mongoose = require('mongoose');

const forexAccountSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  platform: { type: String, enum: ['mt4', 'mt5'], required: true, default: 'mt5' },
  login: { type: String, required: true, trim: true },
  encryptedPassword: { type: String, required: false, default: '' },
  server: { type: String, required: true, trim: true },
  brokerName: { type: String, default: '', trim: true },
  isDemoSimulator: { type: Boolean, default: false, index: true },

  // MetaApi Cloud Bridge
  metaApiAccountId: { type: String, default: '', index: true },
  metaApiRegion: { type: String, default: '' },
  accountName: { type: String, default: '' },
  currency: { type: String, default: 'USD' },
  balance: { type: Number, default: 0 },
  equity: { type: Number, default: 0 },
  margin: { type: Number, default: 0 },
  freeMargin: { type: Number, default: 0 },
  leverage: { type: Number, default: 0 },
  tradeAllowed: { type: Boolean, default: true },
  connectionStatus: {
    type: String,
    enum: ['pending', 'deploying', 'connected', 'disconnected', 'error'],
    default: 'pending',
  },
  lastError: { type: String, default: '' },
  lastSyncAt: { type: Date },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });

forexAccountSchema.index({ user: 1, login: 1, server: 1 });

module.exports = mongoose.model('ForexAccount', forexAccountSchema);
