const mongoose = require('mongoose');

const DerivBotSchema = new mongoose.Schema({
  name:        { type: String, required: true, trim: true },
  slug:        { type: String, required: true, unique: true, lowercase: true, trim: true },
  tier:        { type: String, default: 'all', trim: true },
  description: { type: String, default: '' },

  // Type de contrat Deriv SmartTrader
  contractType: {
    type: String,
    enum: [
      'DIGITOVER', 'DIGITUNDER', 'DIGITMATCH', 'DIGITDIFF',
      'DIGITEVEN', 'DIGITODD', 'CALL', 'PUT', 'MULTUP', 'MULTDOWN',
      'RUNLOW', 'RUNHIGH'
    ],
    default: 'DIGITOVER',
  },

  // Instruments supportés (Indices synthétiques, Crash/Boom, Forex...)
  symbols: [{ type: String }],

  // Logique algorithmique
  strategyType: {
    type: String,
    enum: [
      'digit_analyzer',    // Analyse statistique des 50 derniers ticks
      'trend_following',   // Suivi de tendance momentum
      'reversal_rsi',      // Rebond sur sur-achat / sur-vente
      'martingale_smart',  // Martingale sécurisée avec pallier stop
      'even_odd_pattern',  // Reconnaissance de séries Pair/Impair
      'tick_volatility',   // Breakout de volatilité
      'runs_momentum',     // Runs Only Ups / Only Downs
      'file_custom',       // Exécuté d'après fichier XML / JSON Deriv Bot
      'bot_builder_custom',// Créé dans le Bot Builder Studio
    ],
    default: 'digit_analyzer',
  },

  // Fichier robot Deriv (XML DBot / JSON)
  fileName:    { type: String, default: '' },
  fileType:    { type: String, enum: ['xml', 'json', 'none'], default: 'none' },
  fileContent: { type: String, default: '' },
  parsedLogic: { type: mongoose.Schema.Types.Mixed, default: {} },
  initialSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },

  defaultSettings: {
    initialStake:         { type: Number, default: 1 },
    maxStake:             { type: Number, default: 50 },
    stopLoss:             { type: Number, default: 20 },
    takeProfit:           { type: Number, default: 50 },
    duration:             { type: Number, default: 1 },
    durationUnit:         { type: String, enum: ['t', 's', 'm', 'h'], default: 't' },
    barrier:              { type: String, default: '2' },
    martingaleMultiplier: { type: Number, default: 2 },
    maxMartingaleSteps:   { type: Number, default: 2 },
    cooldownSeconds:      { type: Number, default: 2 },
    lossFactor:           { type: Number, default: 1 }, // Ratio de perte personnalisable (ex: 0.12 pour 1$ misé = 0.12$ perdu)
    customLogicCode:      { type: String, default: '' }, // Script / logique personnalisée de trade injectable
    smartRisk:            { type: mongoose.Schema.Types.Mixed, default: null }, // Paramètres Smart Risk (Martingale, compound, split, max level...)
  },

  customLogicCode: { type: String, default: '' }, // Script de stratégie custom Super-Admin

  // Propriétaire & Visibilité (Bot Builder utilisateur : Private vs Template lecture seule)
  createdBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  visibility: { type: String, enum: ['private', 'template'], default: 'template' },

  winRate:    { type: String, default: '70-75%' },
  badge:      { type: String, default: 'Automatisé' },
  icon:       { type: String, default: 'Bot' },
  color:      { type: String, default: 'from-emerald-500 to-teal-600' },
  isActive:   { type: Boolean, default: true },
  isSystem:   { type: Boolean, default: false },
  isPopular:  { type: Boolean, default: false },
  order:      { type: Number, default: 0 },
}, { timestamps: true });

DerivBotSchema.index({ slug: 1, isActive: 1 });

module.exports = mongoose.model('DerivBot', DerivBotSchema);
