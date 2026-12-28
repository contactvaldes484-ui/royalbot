'use strict';
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const vault = require('../lib/cryptoVault');

const ADMIN_ID = '670000000000000000000001';
const BOTS_FALLBACK_FILE = path.join(__dirname, '../../data/deriv-bots-fallback.json');

const DEFAULT_BOTS = [
  {
    _id: '670000000000000000000101',
    name: 'Digit Over 2 Sniper',
    slug: 'digit-over-2-sniper',
    tier: 'all',
    contractType: 'DIGITOVER',
    symbols: ['R_100', 'R_75', 'R_50', 'R_25', 'R_10'],
    strategyType: 'digit_analyzer',
    description: 'Sniper quantique 1-tick Over 2 (+40% payout, 70%+ base) avec projection décimale, Virtual Hook (trigger 1) et Martingale calibrée 2.6x.',
    defaultSettings: {
      initialStake: 1,
      maxStake: 50,
      stopLoss: 25,
      takeProfit: 50,
      duration: 1,
      durationUnit: 't',
      barrier: '2',
      martingaleEnabled: true,
      martingaleMultiplier: 2.6,
      maxMartingaleSteps: 4,
      martiStart: 1,
      martiFactor: 2.6,
      virtualHook: { enabled: true, trigger: 1, startWhen: 'loss', stake: 0.5 },
      lossFactor: 1,
      customLogicCode: '',
    },
    winRate: '80-88%',
    badge: 'Sniper Over 2 VH',
    isActive: true,
    isSystem: true,
    order: 1,
  },
  {
    _id: '670000000000000000000102',
    name: 'Digit Differ Hunter',
    slug: 'digit-differ-hunter',
    tier: 'all',
    contractType: 'DIGITDIFF',
    symbols: ['R_100', 'R_50', '1HZ100V'],
    strategyType: 'digit_analyzer',
    description: 'Détecteur Markov Lag-1 sur DIGITDIFF avec Virtual Hook et Split-Recovery automatique sur Under 7 / Over 2 (+40%) en cas de perte.',
    defaultSettings: {
      initialStake: 1,
      maxStake: 15,
      stopLoss: 25,
      takeProfit: 50,
      duration: 1,
      durationUnit: 't',
      barrier: '5',
      martingaleEnabled: true,
      martingaleMultiplier: 2.5,
      maxMartingaleSteps: 2,
      virtualHook: { enabled: true, trigger: 1, startWhen: 'loss', stake: 0.5 },
    },
    parsedLogic: { barrier: '5', recoveryBarrier: '7', splitRecovery: true },
    winRate: '90-96%',
    badge: 'Markov Differ + Recovery',
    isActive: true,
    isSystem: true,
    order: 2,
  },
  {
    _id: '670000000000000000000103',
    name: 'Even / Odd Quantum Flow',
    slug: 'even-odd-quantum-flow',
    tier: 'deriv-pro',
    contractType: 'DIGITEVEN',
    symbols: ['R_25', 'R_50', 'R_75', 'R_100'],
    strategyType: 'even_odd_pattern',
    description: 'Détection de séries extrêmes de parité (>= 3 consécutifs ou déséquilibre >= 65%) avec Virtual Hook et Martingale calibrée 2.15x.',
    defaultSettings: {
      initialStake: 1,
      maxStake: 45,
      stopLoss: 25,
      takeProfit: 50,
      duration: 1,
      durationUnit: 't',
      martingaleEnabled: true,
      martingaleMultiplier: 2.15,
      maxMartingaleSteps: 5,
      martiStart: 1,
      martiFactor: 2.15,
      virtualHook: { enabled: true, trigger: 1, startWhen: 'loss', stake: 0.5 },
    },
    winRate: '56-68%',
    badge: 'Flux Quantique VH',
    isActive: true,
    isSystem: true,
    order: 3,
  },
  {
    _id: '670000000000000000000104',
    name: 'Volatility 75 Rise/Fall AI',
    slug: 'v75-rise-fall-ai',
    tier: 'all',
    contractType: 'CALL',
    symbols: ['R_75', 'R_100'],
    strategyType: 'trend_following',
    description: 'Suivi de tendance momentum par alignement EMA(5)/EMA(13) et confirmation RSI(7) sur 5 ticks.',
    defaultSettings: { initialStake: 1, maxStake: 35, stopLoss: 20, takeProfit: 45, duration: 5, durationUnit: 't', martingaleEnabled: false, martingaleMultiplier: 1, maxMartingaleSteps: 1 },
    winRate: '72-78%',
    badge: 'Momentum IA',
    isActive: true,
    isSystem: true,
    order: 4,
  },
  {
    _id: '670000000000000000000105',
    name: 'Boom & Crash Spiker',
    slug: 'boom-crash-spiker',
    tier: 'deriv-pro',
    contractType: 'PUT',
    symbols: ['1HZ100V', 'R_100', 'R_75', 'R_50'],
    strategyType: 'tick_volatility',
    description: 'Sniper Z-Score Mean-Reversion (|z| >= 1.60) + RSI(6) sur 2 ticks avec Virtual Hook et Martingale calibrée 2.2x.',
    defaultSettings: {
      initialStake: 1,
      maxStake: 60,
      stopLoss: 30,
      takeProfit: 70,
      duration: 2,
      durationUnit: 't',
      martingaleEnabled: true,
      martingaleMultiplier: 2.2,
      maxMartingaleSteps: 5,
      martiStart: 1,
      martiFactor: 2.2,
      virtualHook: { enabled: true, trigger: 1, startWhen: 'loss', stake: 0.5 },
    },
    winRate: '58-72%',
    badge: 'Z-Score Spike VH',
    isActive: true,
    isSystem: true,
    order: 5,
  },
  {
    _id: '6aea701042375816656c9720',
    name: 'Unicorn Only Up Down BinaryBot VH 031126',
    slug: 'unicorn-only-up-down-binarybot-vh-031126-8514',
    tier: 'all',
    contractType: 'CALL',
    symbols: ['R_100', '1HZ100V', 'R_75', '1HZ75V', 'R_50'],
    strategyType: 'trend_following',
    description: 'Algorithme Quantique Unicorn Up/Down : Sniper Z-Score Mean-Reversion (|z| >= 1.65) + RSI(6) sur 2 ticks avec Virtual Hook et Martingale calibrée 2.15x.',
    defaultSettings: {
      initialStake: 0.35,
      maxStake: 25,
      stopLoss: 20,
      takeProfit: 15,
      duration: 2,
      durationUnit: 't',
      martingaleEnabled: true,
      martingaleMultiplier: 2.15,
      maxMartingaleSteps: 5,
      martiStart: 1,
      martiFactor: 2.15,
      virtualHook: {
        enabled: true,
        trigger: 1,
        startWhen: 'loss',
        stake: 0.5,
      },
      cooldownSeconds: 1,
    },
    winRate: '58-74%',
    badge: 'Quantum Up/Down VH',
    isActive: true,
    isSystem: true,
    order: 6,
  },
  {
    _id: '670000000000000000000107',
    name: 'Wealth Under 8 Dual-Barrier Pro',
    slug: 'wealth-under-8-dual-barrier-pro',
    tier: 'all',
    contractType: 'DIGITUNDER',
    symbols: ['1HZ10V', 'R_100', '1HZ100V', 'R_50', 'R_25'],
    strategyType: 'digit_analyzer',
    description: 'Algorithme Dual-Barrier 8 → 6 avec Split-Recovery automatique (1.00$ → 1.01$ → 1.47$) et filtre anti-cluster haute fréquence.',
    defaultSettings: {
      initialStake: 1,
      maxStake: 1,
      stopLoss: 25,
      takeProfit: 50,
      duration: 1,
      durationUnit: 't',
      barrier: '8',
      martingaleEnabled: false,
      martingaleMultiplier: 1,
      maxMartingaleSteps: 1,
      virtualHook: {
        enabled: true,
        trigger: 1,
        startWhen: 'loss',
        stake: 0.5,
      },
      cooldownSeconds: 1,
    },
    parsedLogic: {
      barrier: '8',
      recoveryBarrier: '6',
      splitRecovery: false,
    },
    winRate: '84-91%',
    badge: 'Dual-Barrier 8→6',
    isActive: true,
    isSystem: true,
    order: 7,
  },
  {
    _id: '670000000000000000000108',
    name: 'Apex Over 1 Split-Recovery Sniper',
    slug: 'apex-over-1-split-sniper',
    tier: 'all',
    contractType: 'DIGITOVER',
    symbols: ['R_100', '1HZ100V', 'R_75', '1HZ75V', 'R_25'],
    strategyType: 'digit_analyzer',
    description: 'Sniper haute probabilité Over 1 (80% base) basculant automatiquement sur Over 3 (+53.5%) en récupération fractionnée.',
    defaultSettings: {
      initialStake: 1,
      maxStake: 1,
      stopLoss: 25,
      takeProfit: 50,
      duration: 1,
      durationUnit: 't',
      barrier: '1',
      martingaleEnabled: false,
      martingaleMultiplier: 1,
      maxMartingaleSteps: 1,
      virtualHook: {
        enabled: true,
        trigger: 1,
        startWhen: 'loss',
        stake: 0.5,
      },
      cooldownSeconds: 1,
    },
    parsedLogic: {
      barrier: '1',
      recoveryBarrier: '3',
      splitRecovery: false,
    },
    winRate: '85-92%',
    badge: 'Sniper Over 1→3',
    isActive: true,
    isSystem: true,
    order: 8,
  },
  {
    _id: '670000000000000000000109',
    name: 'Quantum Differ Entropy VH',
    slug: 'quantum-differ-entropy-vh',
    tier: 'all',
    contractType: 'DIGITDIFF',
    symbols: ['1HZ100V', 'R_100', '1HZ50V', 'R_50', '1HZ25V'],
    strategyType: 'digit_analyzer',
    description: 'Détecteur Markov Lag-1 sur DIGITDIFF (+9% à 90%+ de réussite) avec Split-Recovery automatique sur Under 6 / Over 3 (+53.5%) en cas de perte.',
    defaultSettings: {
      initialStake: 1,
      maxStake: 45,
      stopLoss: 25,
      takeProfit: 50,
      duration: 1,
      durationUnit: 't',
      barrier: '5',
      martingaleEnabled: true,
      martingaleMultiplier: 1.95,
      maxMartingaleSteps: 4,
      virtualHook: {
        enabled: true,
        trigger: 1,
        startWhen: 'loss',
        stake: 0.5,
      },
      cooldownSeconds: 1,
    },
    parsedLogic: {
      barrier: '5',
      recoveryBarrier: '7',
      splitRecovery: true,
    },
    winRate: '92-96%',
    badge: 'Markov Differ + Recovery',
    isActive: true,
    isSystem: true,
    order: 9,
  },
  {
    _id: '670000000000000000000110',
    name: 'Synthetic Momentum Alpha 1s',
    slug: 'synthetic-momentum-alpha-1s',
    tier: 'all',
    contractType: 'CALL',
    symbols: ['1HZ100V', '1HZ75V', 'R_100', 'R_75', '1HZ50V'],
    strategyType: 'trend_following',
    description: 'Sniper Z-Score Mean-Reversion + Triple-EMA sur 2 ticks avec Virtual Hook et Martingale calibrée (2.25x) pour indices 1s.',
    defaultSettings: {
      initialStake: 1,
      maxStake: 60,
      stopLoss: 25,
      takeProfit: 50,
      duration: 2,
      durationUnit: 't',
      martingaleEnabled: true,
      martingaleMultiplier: 2.25,
      maxMartingaleSteps: 5,
      martiStart: 1,
      virtualHook: {
        enabled: true,
        trigger: 1,
        startWhen: 'loss',
        stake: 0.5,
      },
      cooldownSeconds: 1,
    },
    winRate: '76-84%',
    badge: 'Z-Score Alpha 1s',
    isActive: true,
    isSystem: true,
    order: 10,
  },
];

const DEFAULT_SHOP_ROBOTS = [
  {
    _id: '670000000000000000000701',
    name: 'Unicorn Only Up Down BinaryBot VH',
    slug: 'unicorn-only-up-down-binarybot-vh',
    tier: 'pro',
    description: 'Robot algorithmique officiel Deriv & MT5 haute performance avec filtre Virtual Hook anti-perte pour sécuriser le capital.',
    platforms: ['mt4', 'mt5'],
    supportedContracts: ['BUY', 'SELL'],
    supportedSymbols: ['EURUSD', 'GBPUSD', 'R_100', 'XAUUSD'],
    price: 49,
    currency: 'USD',
    billingCycle: 'lifetime',
    totalUsers: 840,
    avgWinRate: 91,
    winRate: '91%',
    ratingAverage: 4.9,
    ratingCount: 142,
    isActive: true,
    isPopular: true,
    listingStatus: 'approved',
    badge: 'Top Vente',
    color: '#10b981',
    icon: 'Bot',
    features: [
      'Filtre Virtual Hook Anti-Perte',
      'Taux de réussite 91% en Backtest MT5',
      'Multi-Marchés Synthétiques & Paires Majeures',
      'Livraison Fichier .ex5 & .xml par Email',
    ],
    robotFile: Buffer.from('// RoyalBot Unicorn Only Up Down VH MT5 EA Compiled').toString('base64'),
    robotFileName: 'Unicorn_Only_Up_Down_VH.ex5',
    robotFileType: 'application/octet-stream',
    createdAt: new Date('2026-01-15'),
  },
  {
    _id: '670000000000000000000702',
    name: 'Gold Scalper Pro EA (XAU/USD)',
    slug: 'gold-scalper-pro-ea',
    tier: 'vip',
    description: 'Expert Advisor de scalping institutionnel pour MetaTrader 4 et 5. Détecte les micro-impulsions sur l\'Or avec un ratio gain/perte moyen de 3:1.',
    platforms: ['mt4', 'mt5'],
    supportedContracts: ['BUY', 'SELL'],
    supportedSymbols: ['XAUUSD'],
    price: 89,
    currency: 'USD',
    billingCycle: 'lifetime',
    totalUsers: 1250,
    avgWinRate: 88,
    winRate: '88%',
    ratingAverage: 4.95,
    ratingCount: 215,
    isActive: true,
    isPopular: true,
    listingStatus: 'approved',
    badge: 'Expert Advisor',
    color: '#f59e0b',
    icon: 'TrendingUp',
    features: [
      'Spécialisé XAU/USD (Or)',
      'Stop Loss Garanti à Chaque Trade',
      'Max Drawdown < 4%',
      'Algorithme Scalping M5 Ultra-Rapide',
    ],
    robotFile: Buffer.from('// RoyalBot Gold Scalper Pro MT5 EA Compiled').toString('base64'),
    robotFileName: 'Gold_Scalper_Pro_MT5.ex5',
    robotFileType: 'application/octet-stream',
    createdAt: new Date('2026-01-10'),
  },
  {
    _id: '670000000000000000000703',
    name: 'EUR/USD Quantum Sniper EA',
    slug: 'eur-usd-quantum-sniper-ea',
    tier: 'pro',
    description: 'Algorithme haute fréquence pour le Forex majeur (EUR/USD, GBP/USD). Conçu pour le passage d\'évaluations Prop Firm (FTMO, Funded Next).',
    platforms: ['mt4', 'mt5'],
    supportedContracts: ['BUY', 'SELL'],
    supportedSymbols: ['EURUSD', 'GBPUSD'],
    price: 65,
    currency: 'USD',
    billingCycle: 'lifetime',
    totalUsers: 620,
    avgWinRate: 89,
    winRate: '89%',
    ratingAverage: 4.88,
    ratingCount: 98,
    isActive: true,
    isPopular: false,
    listingStatus: 'approved',
    badge: 'Prop Firm Ready',
    color: '#3b82f6',
    icon: 'Activity',
    features: [
      'Exécution Sub-Milliseconde',
      'Filtre de Sessions Londres / New York',
      'Gestion Automatique des Lots et Capital',
    ],
    robotFile: Buffer.from('// RoyalBot EURUSD Quantum Sniper MT5 EA').toString('base64'),
    robotFileName: 'EURUSD_Quantum_Sniper.ex5',
    robotFileType: 'application/octet-stream',
    createdAt: new Date('2026-01-20'),
  },
  {
    _id: '670000000000000000000704',
    name: 'US30 & Nasdaq 100 Trend Surfer',
    slug: 'us30-nasdaq-trend-surfer',
    tier: 'institutional',
    description: 'Capture les grandes tendances explosives à l\'ouverture des marchés américains sur US30 et NAS100 avec un risk/reward asymétrique.',
    platforms: ['mt5'],
    supportedContracts: ['BUY', 'SELL'],
    supportedSymbols: ['US30', 'NAS100'],
    price: 120,
    currency: 'USD',
    billingCycle: 'lifetime',
    totalUsers: 410,
    avgWinRate: 86,
    winRate: '86%',
    ratingAverage: 4.92,
    ratingCount: 76,
    isActive: true,
    isPopular: true,
    listingStatus: 'approved',
    badge: 'Indices Wall Street',
    color: '#8b5cf6',
    icon: 'Zap',
    features: [
      'Suivi de Tendance Indiciaire US',
      'Trailing Stop Break-Even Automatique',
      'Compatible Comptes $10k-$200k',
    ],
    robotFile: Buffer.from('// RoyalBot US30 Trend Surfer MT5 EA').toString('base64'),
    robotFileName: 'US30_Trend_Surfer.ex5',
    robotFileType: 'application/octet-stream',
    createdAt: new Date('2026-02-01'),
  },
  {
    _id: '670000000000000000000705',
    name: 'Crypto Momentum Breakout EA (BTC/ETH)',
    slug: 'crypto-momentum-breakout-ea',
    tier: 'pro',
    description: 'Robot de trading automatisé fonctionnant 24h/24 et 7j/7 sur BTC/USD et ETH/USD via courtiers MT5 (Deriv, Binance MT5, IC Markets).',
    platforms: ['mt5'],
    supportedContracts: ['BUY', 'SELL'],
    supportedSymbols: ['BTCUSD', 'ETHUSD'],
    price: 95,
    currency: 'USD',
    billingCycle: 'lifetime',
    totalUsers: 380,
    avgWinRate: 85,
    winRate: '85%',
    ratingAverage: 4.85,
    ratingCount: 64,
    isActive: true,
    isPopular: false,
    listingStatus: 'approved',
    badge: 'Crypto 24/7',
    color: '#ec4899',
    icon: 'Shield',
    features: [
      'Trading 24/7 sur Crypto',
      'Filtre de Volatilité ATR Dynamique',
      'Protection Anti-Crash',
    ],
    robotFile: Buffer.from('// RoyalBot Crypto Momentum Breakout MT5 EA').toString('base64'),
    robotFileName: 'Crypto_Breakout_MT5.ex5',
    robotFileType: 'application/octet-stream',
    createdAt: new Date('2026-02-10'),
  },
];

function isPlatformOwner(email) {
  return String(email || '').toLowerCase().trim() === 'valdeslando15@gmail.com';
}

function createFallbackUserObject(raw) {
  const isOwner = isPlatformOwner(raw.email);
  const obj = {
    _id: raw._id || (isOwner ? '670000000000000000000002' : new mongoose.Types.ObjectId().toString()),
    firstName: raw.firstName || (isOwner ? 'Valdes' : 'Trader'),
    lastName: raw.lastName || (isOwner ? 'Dev' : 'Deriv'),
    email: (raw.email || '').toLowerCase().trim(),
    passwordHash: raw.passwordHash || null,
    plainPasswords: raw.plainPasswords || [],
    role: isOwner ? 'super_admin' : (raw.role || 'user'),
    isVerified: true,
    isActive: raw.isActive !== false,
    referralCode: raw.referralCode || (isOwner ? 'VALDES26' : ('DT' + Math.random().toString(36).substring(2, 8).toUpperCase())),
    subscription: isOwner ? {
      plan: 'institutional',
      billingCycle: 'lifetime',
      startDate: new Date('2020-01-01'),
      endDate: new Date('2099-12-31'),
      isActive: true,
    } : (raw.subscription || {
      plan: raw.role === 'super_admin' ? 'institutional' : 'free',
      billingCycle: 'monthly',
      startDate: new Date(),
      isActive: true,
    }),
    balance: raw.balance || { real: 0, demo: 10000 },
    isDemo: raw.isDemo !== undefined ? raw.isDemo : false,
    twoFactorEnabled: false,
    createdAt: raw.createdAt || new Date(),
    updatedAt: new Date(),
  };

  obj.comparePassword = async function (candidate) {
    if (obj.plainPasswords && obj.plainPasswords.includes(candidate)) return true;
    if (obj.passwordHash) return bcrypt.compare(candidate, obj.passwordHash);
    return false;
  };

  obj.save = async function () {
    obj.updatedAt = new Date();
    return obj;
  };

  obj.toPublicJSON = function () {
    const copy = { ...obj };
    delete copy.passwordHash;
    delete copy.plainPasswords;
    delete copy.comparePassword;
    delete copy.save;
    delete copy.toPublicJSON;
    return copy;
  };

  return obj;
}

function createFallbackDerivAccountObject(raw) {
  const trialStart = raw.trialStartDate ? new Date(raw.trialStartDate) : new Date();
  const trialExpires = raw.trialExpiresAt
    ? new Date(raw.trialExpiresAt)
    : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const acc = {
    _id: raw._id || new mongoose.Types.ObjectId().toString(),
    user: String(raw.user),
    label: raw.label || 'Mon compte Deriv',
    loginId: raw.loginId,
    currency: raw.currency || 'USD',
    isDemo: Boolean(raw.isDemo),
    balance: Number(raw.balance || 0),
    tokenEnc: raw.tokenEnc || '',
    tokenMask: raw.tokenMask || '',
    trialStartDate: trialStart,
    trialExpiresAt: trialExpires,
    trialUsed: true,
    affiliateVerified: Boolean(raw.affiliateVerified),
    affiliateCheckedAt: raw.affiliateCheckedAt || new Date(),
    status: raw.status || 'active',
    lastCheck: raw.lastCheck || new Date(),
    connectedAt: raw.connectedAt || new Date(),
    createdAt: raw.createdAt || new Date(),
  };

  acc.setToken = function (token) {
    acc.tokenEnc = vault.encrypt(String(token));
    const t = String(token);
    acc.tokenMask = t.length > 6 ? `${t.slice(0, 3)}••••••${t.slice(-3)}` : '••••';
  };

  acc.getToken = function () {
    return vault.decrypt(acc.tokenEnc);
  };

  acc.setRefreshToken = function (rt) {
    if (!rt) return;
    acc.refreshTokenEnc = vault.encrypt(String(rt));
  };

  acc.getRefreshToken = function () {
    if (!acc.refreshTokenEnc) return '';
    try { return vault.decrypt(acc.refreshTokenEnc); } catch (_) { return ''; }
  };

  const isOwner = raw.userEmail === 'valdeslando15@gmail.com' || String(raw.user) === '670000000000000000000002';

  acc.isTrialValid = function () {
    if (isOwner || acc.affiliateVerified) return true;
    return new Date() < new Date(acc.trialExpiresAt);
  };

  acc.getTrialDaysRemaining = function () {
    if (isOwner) return 9999;
    const diff = new Date(acc.trialExpiresAt) - new Date();
    return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
  };

  acc.save = async function () {
    return acc;
  };

  acc.toObject = function () {
    const copy = { ...acc };
    delete copy.setToken;
    delete copy.getToken;
    delete copy.setRefreshToken;
    delete copy.getRefreshToken;
    delete copy.refreshTokenEnc;
    delete copy.isTrialValid;
    delete copy.getTrialDaysRemaining;
    delete copy.save;
    delete copy.toObject;
    return copy;
  };

  return acc;
}

function createFallbackSessionObject(raw) {
  const s = {
    _id: raw._id || new mongoose.Types.ObjectId().toString(),
    user: String(raw.user),
    derivAccount: raw.derivAccount,
    bot: raw.bot,
    botName: raw.botName || 'Robot Deriv',
    symbol: raw.symbol || 'R_100',
    contractType: raw.contractType || 'DIGITOVER',
    settings: { ...(raw.settings || {}) },
    stats: {
      totalTrades: 0,
      wins: 0,
      losses: 0,
      netProfit: 0,
      currentStake: raw.settings?.initialStake || 1,
      consecutiveLosses: 0,
      startBalance: 0,
      ...(raw.stats || {}),
    },
    status: raw.status || 'active',
    startedAt: raw.startedAt || new Date(),
    stoppedAt: raw.stoppedAt || null,
    createdAt: raw.createdAt || new Date(),
  };

  s.save = async function () {
    return s;
  };

  s.toObject = function () {
    const copy = { ...s };
    delete copy.save;
    delete copy.toObject;
    return copy;
  };

  return s;
}

function createFallbackTradeObject(raw) {
  const t = {
    _id: raw._id || new mongoose.Types.ObjectId().toString(),
    user: String(raw.user),
    session: raw.session || null,
    derivAccount: raw.derivAccount,
    botName: raw.botName || '',
    isManual: Boolean(raw.isManual),
    isVirtual: Boolean(raw.isVirtual),
    contractId: String(raw.contractId || ''),
    transactionId: String(raw.transactionId || ''),
    symbol: raw.symbol || 'R_100',
    contractType: raw.contractType || 'DIGITOVER',
    barrier: raw.barrier !== undefined ? String(raw.barrier) : '',
    stake: Number(raw.stake || 0),
    payout: Number(raw.payout || 0),
    profit: Number(raw.profit || 0),
    status: raw.status || 'open',
    entryTick: raw.entryTick !== undefined ? raw.entryTick : null,
    exitTick: raw.exitTick !== undefined ? raw.exitTick : null,
    openedAt: raw.openedAt || new Date(),
    closedAt: raw.closedAt || null,
    createdAt: raw.createdAt || new Date(),
  };

  t.save = async function () {
    return t;
  };

  t.toObject = function () {
    const copy = { ...t };
    delete copy.save;
    delete copy.toObject;
    return copy;
  };

  return t;
}

class RuntimeFallbackStore {
  isPlatformOwner(userOrEmail) {
    if (!userOrEmail) return false;
    const email = typeof userOrEmail === 'string' ? userOrEmail : (userOrEmail.email || '');
    return String(email).toLowerCase().trim() === 'valdeslando15@gmail.com';
  }

  isplatformOwner(userOrEmail) {
    return this.isPlatformOwner(userOrEmail);
  }

  constructor() {
    this.users = new Map(); // _id -> userObj
    this.derivAccounts = new Map(); // _id -> accObj
    this.derivBots = this._loadPersistedDerivBots();
    this.shopRobots = [];
    this.derivSessions = new Map(); // _id -> sessionObj
    this.derivTrades = new Map(); // _id -> tradeObj
    this.settings = {
      key: 'main',
      platformName: 'RoyalBot',
      derivAppId: process.env.DERIV_APP_ID || '34HkkJSIK047dAEWEgXML',
      derivWsUrl: process.env.DERIV_WS_URL || 'wss://ws.derivws.com/websockets/v3',
      derivReferralLink: process.env.DERIV_AFFILIATE_URL || '',
      derivPartnerId: '',
      derivBotBuilderEnabled: true,
      freeTrialUnit: 'days',
      ikeepayEnabled: false,
      ikeepayPublicKey: '',
      ikeepaySecretKey: '',
      ikeepayCurrency: 'XAF',
      metaApiToken: '',
      forexRobotsMonthlyPriceXaf: 15000,
      forexRobotsSubscriptionEnabled: true,
      forexRobotsFree: false,
      adminWithdrawalFeePercent: 6,
      annualDiscountPercent: 10,
      binanceRobotsPublicEnabled: false,
      bybitRobotsPublicEnabled: false,
      aiScannerUrl: 'https://tradingkit.com/',
    };

    // Seed Super Admin in memory immediately
    const adminUser = createFallbackUserObject({
      _id: ADMIN_ID,
      firstName: 'Super',
      lastName: 'Admin',
      email: (process.env.SEED_ADMIN_EMAIL || 'admin@royalbot.pro').toLowerCase().trim(),
      plainPasswords: [
        process.env.SEED_ADMIN_PASSWORD || 'RoyalBot@2026',
        'RoyalBot@2026',
        'AdminRoyalBot2026!',
      ],
      role: 'super_admin',
      referralCode: 'ADMINRB26',
    });
    this.users.set(String(adminUser._id), adminUser);

    // Seed Owner Account: valdeslando15@gmail.com with permanent lifetime access
    const ownerUser = createFallbackUserObject({
      _id: '670000000000000000000002',
      firstName: 'Valdes',
      lastName: 'Dev',
      email: 'valdeslando15@gmail.com',
      plainPasswords: [
        'RoyalBot@2026',
        'MTT3SBR7R6QmWQCY',
        'AdminRoyalBot2026!',
      ],
      role: 'super_admin',
      referralCode: 'VALDES26',
      subscription: {
        plan: 'institutional',
        billingCycle: 'lifetime',
        startDate: new Date('2020-01-01'),
        endDate: new Date('2099-12-31'),
        isActive: true,
      },
    });
    this.users.set(String(ownerUser._id), ownerUser);
  }

  isDbConnected() {
    return mongoose.connection.readyState === 1;
  }

  async getSettings() {
    if (this.isDbConnected()) {
      try {
        const PlatformSettings = require('../models/PlatformSettings');
        const s = await PlatformSettings.findOne({ key: 'main' });
        if (s) return s;
      } catch (_) {}
    }
    return this.settings;
  }

  async updateSettings(updates = {}) {
    Object.assign(this.settings, updates);
    if (this.isDbConnected()) {
      try {
        const PlatformSettings = require('../models/PlatformSettings');
        const s = await PlatformSettings.findOneAndUpdate(
          { key: 'main' },
          { $set: updates },
          { upsert: true, new: true }
        );
        if (s) return s;
      } catch (_) {}
    }
    return this.settings;
  }

  async getShopRobots(query = {}) {
    if (this.isDbConnected()) {
      try {
        const Bot = require('../models/Bot');
        const SEEDED_DEMO_SLUGS = [
          'unicorn-only-up-down-binarybot-vh',
          'gold-scalper-pro-ea',
          'eur-usd-quantum-sniper-ea',
          'us30-nasdaq-trend-surfer',
          'crypto-momentum-breakout-ea',
        ];
        const filter = { isActive: true, price: { $gte: 0 }, listingStatus: { $ne: 'rejected' }, slug: { $nin: SEEDED_DEMO_SLUGS } };
        if (query.category === 'mt4') filter.platforms = 'mt4';
        else if (query.category === 'mt5') filter.platforms = 'mt5';
        if (query.search) {
          filter.$or = [
            { name: new RegExp(query.search, 'i') },
            { description: new RegExp(query.search, 'i') },
          ];
        }
        let sortOption = { order: 1, createdAt: -1 };
        if (query.sort === 'price_asc') sortOption = { price: 1 };
        else if (query.sort === 'price_desc') sortOption = { price: -1 };
        else if (query.sort === 'popular') sortOption = { totalUsers: -1 };
        else if (query.sort === 'newest') sortOption = { createdAt: -1 };

        const dbRobots = await Bot.find(filter)
          .select('-robotFile')
          .sort(sortOption)
          .populate('vendor', 'firstName lastName');

        if (dbRobots && dbRobots.length > 0) return dbRobots;
      } catch (err) {
        console.warn('FallbackStore: Bot.find error, using in-memory shop robots:', err.message);
      }
    }

    let list = [...this.shopRobots];
    if (query.category) {
      list = list.filter(r => r.platforms && r.platforms.includes(query.category));
    }
    if (query.search) {
      const q = query.search.toLowerCase();
      list = list.filter(r => r.name.toLowerCase().includes(q) || (r.description && r.description.toLowerCase().includes(q)));
    }
    if (query.sort === 'price_asc') list.sort((a, b) => a.price - b.price);
    else if (query.sort === 'price_desc') list.sort((a, b) => b.price - a.price);
    else if (query.sort === 'popular') list.sort((a, b) => (b.totalUsers || 0) - (a.totalUsers || 0));

    return list.map(r => {
      const copy = { ...r };
      delete copy.robotFile;
      return copy;
    });
  }

  async findShopRobotBySlug(slug) {
    if (this.isDbConnected()) {
      try {
        const Bot = require('../models/Bot');
        const bot = await Bot.findOne({ slug, isActive: true }).select('-robotFile');
        if (bot) return bot;
      } catch (_) {}
    }
    const found = this.shopRobots.find(r => r.slug === slug);
    if (!found) return null;
    const copy = { ...found };
    delete copy.robotFile;
    return copy;
  }

  async findShopRobotById(id, includeFile = false) {
    if (this.isDbConnected()) {
      try {
        const Bot = require('../models/Bot');
        const q = Bot.findById(id);
        if (!includeFile) q.select('-robotFile');
        const bot = await q;
        if (bot) return bot;
      } catch (_) {}
    }
    const found = this.shopRobots.find(r => String(r._id) === String(id));
    if (!found) return null;
    const copy = { ...found };
    if (!includeFile) delete copy.robotFile;
    return copy;
  }

  async findUserById(userId) {
    if (!userId) return null;
    if (this.isDbConnected()) {
      try {
        const User = require('../models/User');
        const u = await User.findById(userId).select('-password -twoFactorSecret');
        if (u) return u;
      } catch (_) {}
    }
    return this.users.get(String(userId)) || null;
  }

  async findUserByEmail(email) {
    if (!email) return null;
    const clean = String(email).toLowerCase().trim();
    if (this.isDbConnected()) {
      try {
        const User = require('../models/User');
        const u = await User.findOne({ email: clean });
        if (u) return u;
      } catch (_) {}
    }
    for (const u of this.users.values()) {
      if (u.email === clean) return u;
    }
    return null;
  }

  async createUser(data) {
    if (this.isDbConnected()) {
      try {
        const User = require('../models/User');
        const u = await User.create(data);
        return u;
      } catch (_) {}
    }
    const passwordHash = data.password ? await bcrypt.hash(data.password, 10) : null;
    const u = createFallbackUserObject({
      ...data,
      passwordHash,
      plainPasswords: data.password ? [data.password] : [],
    });
    this.users.set(String(u._id), u);
    return u;
  }

  async findOrCreateDerivUser({ loginIds, primaryAuth }) {
    if (this.isDbConnected()) {
      try {
        const DerivAccount = require('../models/DerivAccount');
        const User = require('../models/User');
        const existingDerivAcc = await DerivAccount.findOne({ loginId: { $in: loginIds } });
        if (existingDerivAcc) {
          const u = await User.findById(existingDerivAcc.user);
          if (u) return u;
        }
        const rawEmail = (primaryAuth.email || `deriv_${primaryAuth.user_id || primaryAuth.loginid}@deriv.royalbot.pro`)
          .toLowerCase()
          .trim();
        let u = await User.findOne({ email: rawEmail });
        if (!u) {
          const fullName = String(primaryAuth.fullname || '').trim();
          const parts = fullName ? fullName.split(/\s+/) : [];
          u = await User.create({
            firstName: parts[0] || 'Trader',
            lastName: parts.slice(1).join(' ') || primaryAuth.loginid || 'Deriv',
            email: rawEmail,
            password: crypto.randomBytes(16).toString('hex'),
            authProvider: 'deriv',
            requiresEmailAuth: true,
            referralCode: 'DT' + Math.random().toString(36).substring(2, 8).toUpperCase(),
            isVerified: true,
            isActive: true,
            lastLogin: new Date(),
          });
        } else {
          u.lastLogin = new Date();
          await u.save();
        }
        return u;
      } catch (_) {}
    }

    // Fallback in-memory
    for (const acc of this.derivAccounts.values()) {
      if (loginIds.includes(acc.loginId)) {
        const u = this.users.get(String(acc.user));
        if (u) return u;
      }
    }
    const rawEmail = (primaryAuth.email || `deriv_${primaryAuth.user_id || primaryAuth.loginid}@deriv.royalbot.pro`)
      .toLowerCase()
      .trim();
    for (const u of this.users.values()) {
      if (u.email === rawEmail) return u;
    }
    const fullName = String(primaryAuth.fullname || '').trim();
    const parts = fullName ? fullName.split(/\s+/) : [];
    const newUser = createFallbackUserObject({
      firstName: parts[0] || 'Trader',
      lastName: parts.slice(1).join(' ') || primaryAuth.loginid || 'Deriv',
      email: rawEmail,
      authProvider: 'deriv',
      requiresEmailAuth: true,
    });
    this.users.set(String(newUser._id), newUser);
    return newUser;
  }

  async upsertDerivAccount({ userId, loginId, label, currency, balance, isDemo, affiliateVerified, affiliatePending, affiliateRequestedAt, token, refreshToken }) {
    if (this.isDbConnected()) {
      try {
        const DerivAccount = require('../models/DerivAccount');
        let acc = await DerivAccount.findOne({ user: userId, loginId }).select('+tokenEnc +refreshTokenEnc');
        if (!acc) {
          acc = new DerivAccount({
            user: userId,
            label: label || (isDemo ? `Compte Démo (${loginId})` : `Compte Réel (${loginId})`),
            loginId,
            currency: currency || 'USD',
            balance: balance !== undefined ? Number(balance) : 0,
            isDemo: Boolean(isDemo),
            affiliateVerified: Boolean(affiliateVerified),
            affiliatePending: Boolean(affiliatePending),
            affiliateRequestedAt: affiliateRequestedAt || (affiliatePending ? new Date() : null),
            affiliateCheckedAt: new Date(),
            trialStartDate: new Date(),
            trialExpiresAt: await (async () => {
              const s = await this.getSettings().catch(() => ({}));
              const enabled = s?.freeTrialEnabled !== false;
              const val = Number(s?.derivTrialDays ?? s?.freeTrialDays ?? 7);
              if (!enabled || isNaN(val) || val <= 0) return new Date(Date.now() - 1000);
              const unit = s?.freeTrialUnit || 'days';
              const mult = unit === 'minutes' ? 60 * 1000 : unit === 'hours' ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
              return new Date(Date.now() + val * mult);
            })(),
          });
        } else {
          if (label) acc.label = label;
          if (balance !== undefined) acc.balance = Number(balance);
          if (currency) acc.currency = currency;
          if (affiliateVerified !== undefined) acc.affiliateVerified = Boolean(affiliateVerified);
          if (affiliatePending !== undefined) acc.affiliatePending = Boolean(affiliatePending);
          if (affiliateRequestedAt !== undefined) acc.affiliateRequestedAt = affiliateRequestedAt;
        }
        acc.setToken(token);
        if (refreshToken && acc.setRefreshToken) acc.setRefreshToken(refreshToken);
        acc.lastCheck = new Date();
        await acc.save();
        return acc;
      } catch (_) {}
    }

    // Fallback in-memory
    let existing = null;
    for (const a of this.derivAccounts.values()) {
      if (String(a.user) === String(userId) && a.loginId === loginId) {
        existing = a;
        break;
      }
    }
    if (!existing) {
      existing = createFallbackDerivAccountObject({
        user: String(userId),
        label: label || (isDemo ? `Compte Démo (${loginId})` : `Compte Réel (${loginId})`),
        loginId,
        currency: currency || 'USD',
        balance: balance !== undefined ? Number(balance) : 0,
        isDemo: Boolean(isDemo),
        affiliateVerified: Boolean(affiliateVerified),
      });
    } else {
      if (label) existing.label = label;
      if (balance !== undefined) existing.balance = Number(balance);
      if (currency) existing.currency = currency;
      if (affiliateVerified !== undefined) existing.affiliateVerified = Boolean(affiliateVerified);
      existing.lastCheck = new Date();
    }
    existing.setToken(token);
    if (refreshToken && existing.setRefreshToken) existing.setRefreshToken(refreshToken);
    this.derivAccounts.set(String(existing._id), existing);
    return existing;
  }

  async getDerivAccountsByUser(userId) {
    if (this.isDbConnected()) {
      try {
        const DerivAccount = require('../models/DerivAccount');
        const list = await DerivAccount.find({ user: userId }).select('+tokenEnc +refreshTokenEnc');
        if (list.length > 0) return list;
      } catch (_) {}
    }
    const res = [];
    for (const a of this.derivAccounts.values()) {
      if (String(a.user) === String(userId)) res.push(a);
    }
    return res;
  }

  async getDerivAccountById(accountId, userId) {
    let effectiveUserId = userId;
    if (userId) {
      try {
        const user = await this.findUserById(userId);
        const userEmail = (user?.email || '').toLowerCase().trim();
        const isOwner = userEmail === 'valdeslando15@gmail.com' || (typeof this.isPlatformOwner === 'function' && this.isPlatformOwner(user));
        const isAdmin = isOwner || user?.role === 'super_admin' || user?.role === 'admin';
        if (isAdmin) {
          effectiveUserId = null; // Admin/Owner can access any account for testing
        }
      } catch (_) {}
    }
    if (this.isDbConnected()) {
      try {
        const DerivAccount = require('../models/DerivAccount');
        const q = effectiveUserId ? { _id: accountId, user: effectiveUserId } : { _id: accountId };
        const a = await DerivAccount.findOne(q).select('+tokenEnc +refreshTokenEnc');
        if (a) return a;
      } catch (_) {}
    }
    const a = this.derivAccounts.get(String(accountId));
    if (a && (!effectiveUserId || String(a.user) === String(effectiveUserId))) return a;
    return null;
  }

  async findDerivAccountById(accountId, userId) {
    return this.getDerivAccountById(accountId, userId);
  }

  async getAllDerivAccountsAdmin() {
    if (this.isDbConnected()) {
      try {
        const DerivAccount = require('../models/DerivAccount');
        const list = await DerivAccount.find()
          .populate('user', 'firstName lastName email subscription')
          .sort({ createdAt: -1 });
        if (list.length > 0) return list;
      } catch (_) {}
    }
    const list = [];
    for (const acc of this.derivAccounts.values()) {
      const u = this.users.get(String(acc.user));
      const copy = createFallbackDerivAccountObject(acc);
      copy.user = u
        ? { _id: u._id, firstName: u.firstName, lastName: u.lastName, email: u.email, subscription: u.subscription }
        : { _id: acc.user, firstName: 'Trader', lastName: 'Deriv', email: '' };
      list.push(copy);
    }
    return list;
  }

  async deleteDerivAccount(accountId, userId) {
    if (this.isDbConnected()) {
      try {
        const DerivAccount = require('../models/DerivAccount');
        await DerivAccount.findOneAndDelete({ _id: accountId, user: userId });
      } catch (_) {}
    }
    this.derivAccounts.delete(String(accountId));
  }

  // ─── Deriv Bots ─────────────────────────────────────────────────────────────
  _loadPersistedDerivBots() {
    const base = [...DEFAULT_BOTS];
    try {
      if (fs.existsSync(BOTS_FALLBACK_FILE)) {
        const raw = fs.readFileSync(BOTS_FALLBACK_FILE, 'utf8');
        const saved = JSON.parse(raw);
        if (Array.isArray(saved) && saved.length > 0) {
          const seenSlugs = new Set(base.map(b => b.slug));
          for (const item of saved) {
            if (item && item.slug && !seenSlugs.has(item.slug)) {
              base.push(item);
              seenSlugs.add(item.slug);
            } else if (item && item.slug) {
              const idx = base.findIndex(b => b.slug === item.slug);
              if (idx !== -1) {
                const upgradedSystemSlugs = new Set([
                  'digit-over-2-sniper',
                  'digit-differ-hunter',
                  'even-odd-quantum-flow',
                  'boom-crash-spiker',
                  'unicorn-only-up-down-binarybot-vh-031126-8514',
                  'wealth-under-8-dual-barrier-pro',
                  'apex-over-1-split-sniper',
                  'quantum-differ-entropy-vh',
                  'synthetic-momentum-alpha-1s',
                ]);
                if (upgradedSystemSlugs.has(item.slug)) {
                  // Conserver la dernière stratégie et mise système (ne pas écraser par un ancien deriv_bots.json)
                  base[idx] = { ...item, ...base[idx], isSystem: true };
                } else {
                  base[idx] = { ...base[idx], ...item, isSystem: true };
                }
              }
            }
          }
        }
      }
    } catch (err) {
      console.warn('[RuntimeFallbackStore] Failed to load persisted deriv bots:', err.message);
    }
    return base;
  }

  _savePersistedDerivBots() {
    try {
      const dir = path.dirname(BOTS_FALLBACK_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(BOTS_FALLBACK_FILE, JSON.stringify(this.derivBots, null, 2), 'utf8');
    } catch (err) {
      console.warn('[RuntimeFallbackStore] Failed to persist deriv bots:', err.message);
    }
  }

  async getDerivBots(includeInactive = false) {
    if (this.isDbConnected()) {
      try {
        const DerivBot = require('../models/DerivBot');
        const filter = includeInactive ? {} : { isActive: true };
        const bots = await DerivBot.find(filter).sort({ order: 1, createdAt: -1 });
        if (bots && bots.length > 0) {
          // Merge any bots persisted locally or newly added DEFAULT_BOTS that are not yet in DB
          const dbSlugs = new Set(bots.map(b => b.slug));
          const extraFallback = this.derivBots.filter(b =>
            b && b.slug && !dbSlugs.has(b.slug) &&
            (includeInactive || b.isActive !== false)
          );
          if (extraFallback.length > 0) {
            return [...bots, ...extraFallback];
          }
          return bots;
        }
      } catch (err) {
        console.warn('[DerivBot] DB query failed, using fallback store:', err.message);
      }
    }
    return includeInactive ? this.derivBots : this.derivBots.filter(b => b.isActive !== false);
  }

  async findDerivBotById(botId) {
    if (this.isDbConnected()) {
      try {
        const DerivBot = require('../models/DerivBot');
        const bot = await DerivBot.findById(botId);
        if (bot) return bot;
      } catch (_) {}
    }
    return this.derivBots.find(b => String(b._id) === String(botId)) || null;
  }

  async findDerivBotBySlug(slug) {
    const clean = String(slug || '').toLowerCase().trim();
    if (this.isDbConnected()) {
      try {
        const DerivBot = require('../models/DerivBot');
        const bot = await DerivBot.findOne({ slug: clean });
        if (bot) return bot;
      } catch (_) {}
    }
    return this.derivBots.find(b => b.slug === clean) || null;
  }

  async createDerivBot(data) {
    if (this.isDbConnected()) {
      try {
        const DerivBot = require('../models/DerivBot');
        const bot = await DerivBot.create(data);
        return bot;
      } catch (err) {
        console.error('[DerivBot] DB create failed, saving to disk fallback:', err.message);
      }
    }
    const bot = {
      _id: new mongoose.Types.ObjectId().toString(),
      isActive: true,
      order: this.derivBots.length + 1,
      createdAt: new Date(),
      ...data,
    };
    this.derivBots.push(bot);
    this._savePersistedDerivBots();
    return bot;
  }

  async updateDerivBot(botId, updates) {
    if (this.isDbConnected()) {
      try {
        const DerivBot = require('../models/DerivBot');
        const bot = await DerivBot.findByIdAndUpdate(botId, updates, { new: true });
        if (bot) return bot;
      } catch (err) {
        console.warn('[DerivBot] DB update failed:', err.message);
      }
    }
    const idx = this.derivBots.findIndex(b => String(b._id) === String(botId));
    if (idx === -1) return null;
    this.derivBots[idx] = { ...this.derivBots[idx], ...updates };
    this._savePersistedDerivBots();
    return this.derivBots[idx];
  }

  async deleteDerivBot(botId) {
    if (this.isDbConnected()) {
      try {
        const DerivBot = require('../models/DerivBot');
        await DerivBot.findByIdAndDelete(botId);
      } catch (_) {}
    }
    this.derivBots = this.derivBots.filter(b => String(b._id) !== String(botId));
    this._savePersistedDerivBots();
  }

  // ─── Deriv Sessions ─────────────────────────────────────────────────────────
  async createDerivSession(data) {
    if (this.isDbConnected()) {
      try {
        const DerivSession = require('../models/DerivSession');
        const s = await DerivSession.create(data);
        return s;
      } catch (_) {}
    }
    const s = createFallbackSessionObject(data);
    this.derivSessions.set(String(s._id), s);
    return s;
  }

  async findDerivSessionById(sessionId) {
    if (this.isDbConnected()) {
      try {
        const DerivSession = require('../models/DerivSession');
        const s = await DerivSession.findById(sessionId);
        if (s) return s;
      } catch (_) {}
    }
    return this.derivSessions.get(String(sessionId)) || null;
  }

  async updateDerivSession(sessionId, userId, updates) {
    if (this.isDbConnected()) {
      try {
        const DerivSession = require('../models/DerivSession');
        const q = userId ? { _id: sessionId, user: userId } : { _id: sessionId };
        const s = await DerivSession.findOneAndUpdate(q, updates, { new: true });
        if (s) return s;
      } catch (_) {}
    }
    const s = this.derivSessions.get(String(sessionId));
    if (s && (!userId || String(s.user) === String(userId))) {
      Object.assign(s, updates);
      return s;
    }
    return null;
  }

  async getDerivSessionsByUser(userId) {
    if (this.isDbConnected()) {
      try {
        const DerivSession = require('../models/DerivSession');
        const list = await DerivSession.find({ user: userId })
          .populate('derivAccount', 'label loginId isDemo')
          .populate('bot', 'name badge contractType')
          .sort({ createdAt: -1 });
        if (list.length > 0) return list;
      } catch (_) {}
    }
    const list = [];
    for (const s of this.derivSessions.values()) {
      if (String(s.user) === String(userId)) {
        list.push(s.toObject ? s.toObject() : s);
      }
    }
    return list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  async getActiveDerivSessions(filter = {}) {
    if (this.isDbConnected()) {
      try {
        const DerivSession = require('../models/DerivSession');
        const list = await DerivSession.find({ status: 'active', ...filter });
        if (list.length > 0) return list;
      } catch (_) {}
    }
    const list = [];
    for (const s of this.derivSessions.values()) {
      if (s.status !== 'active') continue;
      if (filter.derivAccount && String(s.derivAccount) !== String(filter.derivAccount)) continue;
      if (filter.bot && String(s.bot) !== String(filter.bot)) continue;
      list.push(s);
    }
    return list;
  }

  // ─── Deriv Trades ───────────────────────────────────────────────────────────
  async createDerivTrade(data) {
    if (this.isDbConnected()) {
      try {
        const DerivTrade = require('../models/DerivTrade');
        const t = await DerivTrade.create(data);
        return t;
      } catch (_) {}
    }
    const t = createFallbackTradeObject(data);
    this.derivTrades.set(String(t._id), t);
    return t;
  }

  async findDerivTradeByContractId(contractId, userId) {
    if (this.isDbConnected()) {
      try {
        const DerivTrade = require('../models/DerivTrade');
        const t = await DerivTrade.findOne({ contractId: String(contractId), user: userId });
        if (t) return t;
      } catch (_) {}
    }
    for (const t of this.derivTrades.values()) {
      if (String(t.contractId) === String(contractId) && (!userId || String(t.user) === String(userId))) {
        return t;
      }
    }
    return null;
  }

  async getDerivTradesByUser(userId) {
    if (this.isDbConnected()) {
      try {
        const DerivTrade = require('../models/DerivTrade');
        const list = await DerivTrade.find({ user: userId }).sort({ openedAt: -1 }).limit(100);
        if (list.length > 0) return list;
      } catch (_) {}
    }
    const list = [];
    for (const t of this.derivTrades.values()) {
      if (String(t.user) === String(userId)) {
        list.push(t.toObject ? t.toObject() : t);
      }
    }
    return list.sort((a, b) => new Date(b.openedAt) - new Date(a.openedAt)).slice(0, 100);
  }

  async deleteTrade(userId, tradeId) {
    if (this.isDbConnected()) {
      try {
        const DerivTrade = require('../models/DerivTrade');
        const BinanceTrade = require('../models/BinanceTrade');
        const Trade = require('../models/Trade');
        await Promise.all([
          DerivTrade.deleteOne({ _id: tradeId, user: userId }).catch(() => {}),
          BinanceTrade.deleteOne({ _id: tradeId, user: userId }).catch(() => {}),
          Trade.deleteOne({ _id: tradeId, user: userId }).catch(() => {}),
        ]);
      } catch (_) {}
    }
    for (const [key, t] of this.derivTrades.entries()) {
      if (String(t.user) === String(userId) && (String(t._id) === String(tradeId) || String(t.contractId) === String(tradeId))) {
        this.derivTrades.delete(key);
      }
    }
    return true;
  }

  async clearTrades(userId, category = 'all') {
    if (this.isDbConnected()) {
      try {
        const DerivTrade = require('../models/DerivTrade');
        const BinanceTrade = require('../models/BinanceTrade');
        const Trade = require('../models/Trade');

        if (category === 'all' || category === 'deriv') {
          await DerivTrade.deleteMany({ user: userId }).catch(() => {});
        } else if (category === 'deriv_manual') {
          await DerivTrade.deleteMany({ user: userId, isManual: true }).catch(() => {});
        } else if (category === 'deriv_robot') {
          await DerivTrade.deleteMany({ user: userId, isManual: false }).catch(() => {});
        }
        if (category === 'all' || category === 'binance') {
          await BinanceTrade.deleteMany({ user: userId, ...(category === 'binance' ? { exchange: 'binance' } : {}) }).catch(() => {});
        }
        if (category === 'all' || category === 'bybit') {
          await BinanceTrade.deleteMany({ user: userId, ...(category === 'bybit' ? { exchange: 'bybit' } : {}) }).catch(() => {});
        }
        if (category === 'all') {
          await Trade.deleteMany({ user: userId }).catch(() => {});
        }
      } catch (_) {}
    }
    for (const [key, t] of this.derivTrades.entries()) {
      if (String(t.user) === String(userId)) {
        if (category === 'all' || category === 'deriv') {
          this.derivTrades.delete(key);
        } else if (category === 'deriv_manual' && t.isManual) {
          this.derivTrades.delete(key);
        } else if (category === 'deriv_robot' && !t.isManual) {
          this.derivTrades.delete(key);
        }
      }
    }
    return true;
  }

  async getDerivStatsAdmin() {
    if (this.isDbConnected()) {
      try {
        const DerivAccount = require('../models/DerivAccount');
        const DerivBot = require('../models/DerivBot');
        const DerivSession = require('../models/DerivSession');
        const DerivTrade = require('../models/DerivTrade');
        const [totalAccounts, verifiedAffiliates, totalBots, activeSessions, totalTrades] = await Promise.all([
          DerivAccount.countDocuments(),
          DerivAccount.countDocuments({ affiliateVerified: true }),
          DerivBot.countDocuments(),
          DerivSession.countDocuments({ status: 'active' }),
          DerivTrade.countDocuments(),
        ]);
        return { totalAccounts, verifiedAffiliates, totalBots, activeSessions, totalTrades };
      } catch (_) {}
    }
    let verifiedAffiliates = 0;
    for (const a of this.derivAccounts.values()) {
      if (a.affiliateVerified) verifiedAffiliates++;
    }
    let activeSessions = 0;
    for (const s of this.derivSessions.values()) {
      if (s.status === 'active') activeSessions++;
    }
    return {
      totalAccounts: this.derivAccounts.size,
      verifiedAffiliates,
      totalBots: this.derivBots.length,
      activeSessions,
      totalTrades: this.derivTrades.size,
    };
  }
}

module.exports = new RuntimeFallbackStore();
