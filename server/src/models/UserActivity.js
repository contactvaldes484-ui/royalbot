const mongoose = require('mongoose');

const userActivitySchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  email: { type: String, default: '', index: true },
  userName: { type: String, default: '' },
  path: { type: String, required: true },
  feature: { type: String, required: true, index: true },
  ip: { type: String, default: '' },
  device: { type: String, enum: ['Mobile', 'Tablette', 'Desktop'], default: 'Desktop' },
  userAgent: { type: String, default: '' },
  dateKey: { type: String, required: true, index: true }, // YYYY-MM-DD
}, { timestamps: { createdAt: true, updatedAt: false } });

userActivitySchema.index({ dateKey: 1, user: 1, createdAt: -1 });
// Nettoyage automatique après 30 jours pour éviter toute surcharge MongoDB
userActivitySchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 3600 });

module.exports = mongoose.model('UserActivity', userActivitySchema);
