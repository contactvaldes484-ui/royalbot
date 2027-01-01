const express = require('express');
const { authenticate, requireAdmin } = require('../middleware/auth');
const ForexRobot = require('../models/ForexRobot');
const ForexAccount = require('../models/ForexAccount');
const ForexSession = require('../models/ForexSession');
const Subscription = require('../models/Subscription');
const User = require('../models/User');
const PlatformSettings = require('../models/PlatformSettings');
const fallbackStore = require('../services/RuntimeFallbackStore');
const cryptoVault = require('../lib/cryptoVault');
const metaApi = require('../services/MetaApiService');
const forexEngine = require('../services/ForexRobotEngine');
const ikeepayService = require('../services/ikeepayService');
const subService = require('../services/subscriptionService');
const candleProvider = require('../services/candleProvider');

const router = express.Router();

function hasForexRobotAccess(user, settings) {
  if (!user) return false;
  if (user.role === 'admin' || user.role === 'super_admin') return true;
  if (settings?.forexRobotsFree === true || settings?.forexRobotsSubscriptionEnabled === false) {
    return true;
  }
  const fsub = user.forexSubscription;
  if (!fsub?.isActive) return false;
  if (fsub.endDate && new Date(fsub.endDate) <= new Date()) return false;
  return true;
}

// ─── USER ROUTES (authenticated) ────────────────────────────────────────────

// List active M5 Forex robots + subscription status
router.get('/robots', authenticate, async (req, res) => {
  try {
    await forexEngine.ensureDefaultRobots();
    const settings = await fallbackStore.getSettings().catch(() => ({}));
    const freshUser = await User.findById(req.user._id).select('-password').lean().catch(() => req.user);
    const robots = await ForexRobot.find({ isActive: true })
      .select('-robotFileData')
      .sort({ order: 1, createdAt: 1 })
      .lean();

    const isFree = Boolean(settings?.forexRobotsFree || settings?.forexRobotsSubscriptionEnabled === false);
    const monthlyPriceXaf = Number(settings?.forexRobotsMonthlyPriceXaf ?? 15000);
    const hasAccess = hasForexRobotAccess(freshUser, settings);

    res.json({
      robots: robots.map((r) => ({ ...r, hasEaFile: Boolean(r.robotFileName) })),
      subscription: {
        required: !isFree,
        isFree,
        hasAccess,
        monthlyPriceXaf,
        currency: 'XAF',
        isActive: Boolean(freshUser?.forexSubscription?.isActive),
        endDate: freshUser?.forexSubscription?.endDate || null,
        metaApiConfigured: Boolean(settings?.metaApiToken || process.env.METAAPI_TOKEN),
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Pay Monthly Forex Robots Subscription (credits Admin Wallet via confirmed Subscription)
router.post('/subscribe', authenticate, async (req, res) => {
  try {
    const settings = await fallbackStore.getSettings().catch(() => ({}));
    const isFree = Boolean(settings?.forexRobotsFree || settings?.forexRobotsSubscriptionEnabled === false);
    const monthlyPriceXaf = Number(settings?.forexRobotsMonthlyPriceXaf ?? 15000);

    if (isFree || monthlyPriceXaf <= 0) {
      const startDate = new Date();
      const endDate = new Date(startDate);
      endDate.setMonth(endDate.getMonth() + 1);
      await User.findByIdAndUpdate(req.user._id, {
        'forexSubscription.isActive': true,
        'forexSubscription.startDate': startDate,
        'forexSubscription.endDate': endDate,
        'forexSubscription.paymentMethod': 'free_mode',
      });
      return res.json({ activated: true, isFree: true, message: 'Accès gratuit aux robots Forex activé !' });
    }

    const {
      paymentMethod = 'ikeepay',
      phoneNumber,
      operator,
      country = 'CM',
      otp,
      cryptoTxHash,
      proofImage,
    } = req.body;

    const startDate = new Date();
    const endDate = new Date(startDate);
    endDate.setMonth(endDate.getMonth() + 1);

    const sub = await Subscription.create({
      user: req.user._id,
      plan: 'forex_robots_monthly',
      billingCycle: 'monthly',
      amount: monthlyPriceXaf,
      currency: 'XAF',
      paymentMethod,
      paymentStatus: 'pending',
      isActive: false,
      mobileMoneyProvider: operator || '',
      mobileMoneyNumber: phoneNumber || '',
      cryptoTxHash: cryptoTxHash || '',
      proofImage: proofImage || '',
      startDate,
      endDate,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });

    if (paymentMethod === 'ikeepay') {
      const creds = await ikeepayService.getCredentials();
      if (!creds.enabled || (!creds.secretKey && !creds.publicKey)) {
        await Subscription.deleteOne({ _id: sub._id });
        return res.status(400).json({ error: 'La passerelle de paiement iKeePay n\'est pas configurée par l\'administrateur.' });
      }
      if (!phoneNumber || !operator) {
        await Subscription.deleteOne({ _id: sub._id });
        return res.status(400).json({ error: 'Numéro Mobile Money et opérateur requis.' });
      }

      const orderId = `FOREX_SUB_${sub._id}_${Date.now()}`;
      sub.paymentId = orderId;
      sub.ikeepayOrderId = orderId;
      try {
        const payin = await ikeepayService.initPayin({
          amount: monthlyPriceXaf,
          currency: 'XAF',
          country,
          phoneNumber,
          operator,
          externalReference: orderId,
          customerEmail: req.user.email,
          otp,
        });
        sub.ikeepayRef = payin.providerReference || orderId;
        await sub.save();

        // Check immediate completion
        if (String(payin.status || '').toLowerCase() === 'completed' || String(payin.status || '').toLowerCase() === 'success') {
          await subService.confirmPendingSubscription(sub._id, {
            txHash: payin.providerReference || orderId,
            adminNote: 'Abonnement Mensuel Robots Forex M5 (iKeePay immédiat)',
          });
          return res.json({
            activated: true,
            subscription: sub,
            amount: monthlyPriceXaf,
            currency: 'XAF',
            message: 'Abonnement mensuel Robots Forex M5 activé !',
          });
        }

        return res.json({
          activated: false,
          pendingValidation: true,
          subscription: sub,
          orderId,
          paymentLink: payin.paymentLink || undefined,
          amount: monthlyPriceXaf,
          currency: 'XAF',
          message: payin.paymentLink
            ? 'Finalisez le paiement via le lien iKeePay.'
            : 'Demande de paiement envoyée sur votre téléphone. Confirmez avec votre code PIN.',
        });
      } catch (err) {
        await Subscription.deleteOne({ _id: sub._id });
        return res.status(502).json({ error: `Erreur iKeePay : ${err.message}` });
      }
    }

    res.json({
      activated: false,
      pendingValidation: true,
      subscription: sub,
      amount: monthlyPriceXaf,
      currency: 'XAF',
      message: 'Demande d\'abonnement enregistrée. En attente de validation par l\'administrateur.',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Poll pending Forex subscription payment status
router.get('/subscribe/status/:id', authenticate, async (req, res) => {
  try {
    const sub = await Subscription.findOne({ _id: req.params.id, user: req.user._id });
    if (!sub) return res.status(404).json({ error: 'Abonnement introuvable' });

    if (sub.paymentStatus === 'pending' && sub.paymentMethod === 'ikeepay' && (sub.ikeepayRef || sub.ikeepayOrderId)) {
      try {
        const st = await ikeepayService.checkStatus(sub.ikeepayRef || sub.ikeepayOrderId);
        const s = String(st?.status || '').toLowerCase();
        if (s === 'completed' || s === 'success') {
          await subService.confirmPendingSubscription(sub._id, {
            txHash: st.providerReference || sub.ikeepayRef || sub.ikeepayOrderId,
            adminNote: 'Confirmé via polling iKeePay (Robots Forex M5)',
          });
        }
      } catch (_) {}
    }

    const updated = await Subscription.findById(sub._id).lean();
    res.json({
      paymentStatus: updated?.paymentStatus || sub.paymentStatus,
      isActive: Boolean(updated?.isActive),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// List user's MT4 / MT5 MetaApi broker accounts
router.get('/accounts', authenticate, async (req, res) => {
  try {
    const accounts = await ForexAccount.find({ user: req.user._id, isActive: true })
      .select('-encryptedPassword')
      .sort({ createdAt: -1 })
      .lean();
    res.json({ accounts });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Create or return user's FREE Live Market Demo Simulator Account ($10,000 USD, no subscription needed)
router.post('/accounts/demo', authenticate, async (req, res) => {
  try {
    let demoAcc = await ForexAccount.findOne({ user: req.user._id, isDemoSimulator: true, isActive: true });
    if (!demoAcc) {
      demoAcc = await ForexAccount.create({
        user: req.user._id,
        platform: 'mt5',
        login: 'DEMO-M5-LIVE',
        encryptedPassword: '',
        server: 'RoyalBot-MarketFeed-M5',
        brokerName: 'Simulateur Marché Réel M5',
        isDemoSimulator: true,
        accountName: 'Compte Démo Live M5 ($10,000)',
        currency: 'USD',
        balance: 10000,
        equity: 10000,
        freeMargin: 10000,
        leverage: 100,
        tradeAllowed: true,
        connectionStatus: 'connected',
        lastSyncAt: new Date(),
        isActive: true,
      });
    }
    const out = demoAcc.toObject();
    delete out.encryptedPassword;
    res.json({ account: out, message: 'Compte Démo Live M5 ($10,000) prêt gratuitement !' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Reset Demo Simulator balance back to $10,000
router.post('/accounts/:id/reset-demo', authenticate, async (req, res) => {
  try {
    const acc = await ForexAccount.findOne({ _id: req.params.id, user: req.user._id, isDemoSimulator: true });
    if (!acc) return res.status(404).json({ error: 'Compte Démo introuvable' });
    acc.balance = 10000;
    acc.equity = 10000;
    acc.freeMargin = 10000;
    acc.lastSyncAt = new Date();
    await acc.save();
    const out = acc.toObject();
    delete out.encryptedPassword;
    res.json({ account: out, message: 'Solde Démo réinitialisé à $10,000.00 USD.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Connect / provision an MT4 or MT5 broker account via MetaApi Cloud Bridge (Option A)
// Requires paid monthly Forex subscription (unless Admin enabled free mode)
router.post('/accounts/connect', authenticate, async (req, res) => {
  try {
    const settings = await fallbackStore.getSettings().catch(() => ({}));
    const freshUser = await User.findById(req.user._id).lean().catch(() => req.user);
    if (!hasForexRobotAccess(freshUser, settings)) {
      return res.status(403).json({
        error: 'Abonnement mensuel Robots Forex requis avant de connecter votre broker MT4/MT5.',
        code: 'FOREX_SUBSCRIPTION_REQUIRED',
      });
    }

    const { platform = 'mt5', login, password, server, brokerName = '' } = req.body;
    const cleanPlatform = String(platform).toLowerCase() === 'mt4' ? 'mt4' : 'mt5';
    const cleanLogin = String(login || '').trim();
    const cleanServer = String(server || '').trim();
    if (!cleanLogin || !password || !cleanServer) {
      return res.status(400).json({ error: 'Plateforme, Login ID, mot de passe de trading et serveur broker requis.' });
    }

    const conn = await metaApi.createOrConnectAccount({
      login: cleanLogin,
      password,
      server: cleanServer,
      platform: cleanPlatform,
      name: `RB_${req.user.email || cleanLogin}`,
    });

    const synced = await metaApi.syncAccountState(conn.metaApiAccountId, conn.region, { waitMs: 18000 });
    const info = synced.accountInfo || {};

    let acc = await ForexAccount.findOne({
      user: req.user._id,
      login: cleanLogin,
      server: cleanServer,
      platform: cleanPlatform,
    });

    const payload = {
      user: req.user._id,
      platform: cleanPlatform,
      login: cleanLogin,
      encryptedPassword: cryptoVault.encrypt(password),
      server: cleanServer,
      brokerName: brokerName || info.broker || cleanServer,
      metaApiAccountId: conn.metaApiAccountId,
      metaApiRegion: synced.region || conn.region || '',
      accountName: info.name || `${cleanPlatform.toUpperCase()} #${cleanLogin}`,
      currency: info.currency || 'USD',
      balance: Number(info.balance || 0),
      equity: Number(info.equity || 0),
      margin: Number(info.margin || 0),
      freeMargin: Number(info.freeMargin || 0),
      leverage: Number(info.leverage || 0),
      tradeAllowed: info.tradeAllowed !== false,
      connectionStatus: synced.connectionStatus || 'deploying',
      lastError: '',
      lastSyncAt: new Date(),
      isActive: true,
    };

    if (acc) {
      Object.assign(acc, payload);
      await acc.save();
    } else {
      acc = await ForexAccount.create(payload);
    }

    const out = acc.toObject();
    delete out.encryptedPassword;
    res.json({
      account: out,
      message: synced.connectionStatus === 'connected'
        ? `Compte ${cleanPlatform.toUpperCase()} #${cleanLogin} connecté via MetaApi !`
        : `Compte ${cleanPlatform.toUpperCase()} #${cleanLogin} en cours de déploiement sur MetaApi. Cliquez sur Synchroniser dans quelques secondes.`,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Sync live MT4/MT5 account info via MetaApi (or return Demo Simulator state)
router.post('/accounts/:id/sync', authenticate, async (req, res) => {
  try {
    const acc = await ForexAccount.findOne({ _id: req.params.id, user: req.user._id });
    if (!acc) return res.status(404).json({ error: 'Compte broker introuvable' });

    if (acc.isDemoSimulator) {
      acc.connectionStatus = 'connected';
      acc.lastSyncAt = new Date();
      await acc.save();
      const out = acc.toObject();
      delete out.encryptedPassword;
      return res.json({ account: out });
    }

    const synced = await metaApi.syncAccountState(acc.metaApiAccountId, acc.metaApiRegion, { waitMs: 12000 });
    if (synced.region) acc.metaApiRegion = synced.region;
    acc.connectionStatus = synced.connectionStatus;
    if (synced.accountInfo) {
      acc.balance = Number(synced.accountInfo.balance ?? acc.balance);
      acc.equity = Number(synced.accountInfo.equity ?? acc.equity);
      acc.margin = Number(synced.accountInfo.margin ?? acc.margin);
      acc.freeMargin = Number(synced.accountInfo.freeMargin ?? acc.freeMargin);
      acc.leverage = Number(synced.accountInfo.leverage ?? acc.leverage);
      acc.currency = synced.accountInfo.currency || acc.currency;
      acc.tradeAllowed = synced.accountInfo.tradeAllowed !== false;
      acc.accountName = synced.accountInfo.name || acc.accountName;
    }
    acc.lastSyncAt = new Date();
    acc.lastError = '';
    await acc.save();

    const out = acc.toObject();
    delete out.encryptedPassword;
    res.json({ account: out });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Disconnect & remove an MT4/MT5 MetaApi account
router.delete('/accounts/:id', authenticate, async (req, res) => {
  try {
    const acc = await ForexAccount.findOne({ _id: req.params.id, user: req.user._id });
    if (!acc) return res.status(404).json({ error: 'Compte introuvable' });
    await ForexSession.updateMany({ user: req.user._id, account: acc._id, status: 'running' }, { status: 'stopped' });
    if (!acc.isDemoSimulator && acc.metaApiAccountId) {
      await metaApi.removeAccount(acc.metaApiAccountId).catch(() => {});
    }
    await ForexAccount.deleteOne({ _id: acc._id });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// List user's Forex M5 sessions
router.get('/sessions', authenticate, async (req, res) => {
  try {
    const sessions = await ForexSession.find({ user: req.user._id })
      .populate('account', 'platform login server balance equity currency connectionStatus isDemoSimulator')
      .sort({ createdAt: -1 })
      .limit(25)
      .lean();
    res.json({ sessions });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Start a Forex M5 scalping robot session
// Free on Demo Simulator account; requires subscription on real/external MT4/MT5 broker accounts
router.post('/sessions/start', authenticate, async (req, res) => {
  try {
    const {
      robotId,
      accountId,
      symbol = 'AUTO',
      pairs,
      lotSize = 0.01,
      maxTradesPerDay = 3,
      autoSlTp = true,
      slPips = 18,
      tpPips = 7,
    } = req.body;
    const robot = await ForexRobot.findOne({ _id: robotId, isActive: true });
    if (!robot) return res.status(404).json({ error: 'Robot Forex introuvable' });

    const account = await ForexAccount.findOne({ _id: accountId, user: req.user._id, isActive: true });
    if (!account) {
      return res.status(400).json({ error: 'Veuillez sélectionner un compte Démo Live gratuit ou connecter votre broker MT4/MT5.' });
    }

    const settings = await fallbackStore.getSettings().catch(() => ({}));
    const freshUser = await User.findById(req.user._id).lean().catch(() => req.user);
    if (!account.isDemoSimulator && !hasForexRobotAccess(freshUser, settings)) {
      return res.status(403).json({
        error: 'Abonnement mensuel Robots Forex requis pour exécuter sur un broker MT4/MT5 réel. Vous pouvez tester gratuitement sur le Compte Démo Live.',
        code: 'FOREX_SUBSCRIPTION_REQUIRED',
      });
    }

    if (!account.isDemoSimulator && !account.metaApiAccountId) {
      return res.status(400).json({ error: 'Veuillez d\'abord connecter votre compte MT4/MT5 via MetaApi.' });
    }
    if (account.tradeAllowed === false) {
      return res.status(400).json({ error: 'Ce compte utilise un mot de passe investisseur (lecture seule). Connectez le mot de passe trading.' });
    }

    const cleanLot = Math.max(0.01, Math.min(50, Number(lotSize || robot.defaultLot || 0.01)));
    const cleanMaxTrades = Math.max(1, Math.min(100, parseInt(maxTradesPerDay || robot.defaultMaxTradesPerDay || 3, 10)));
    const cleanAutoSlTp = autoSlTp !== false && autoSlTp !== 'false';
    const cleanSl = Math.max(3, Math.min(500, Number(slPips || robot.defaultSlPips || 18)));
    const cleanTp = Math.max(2, Math.min(500, Number(tpPips || robot.defaultTpPips || 7)));
    const isSingleAssetRobot = Array.isArray(robot.allowedPairs) && robot.allowedPairs.length === 1;
    const rawSym = isSingleAssetRobot
      ? String(robot.allowedPairs[0]).toUpperCase()
      : String(symbol || robot.defaultPair || 'AUTO').toUpperCase().replace(/[^A-Z0-9._-]/g, '');
    const cleanSymbol = rawSym === 'ALL' ? 'AUTO' : (rawSym || 'AUTO');
    const cleanPairs = isSingleAssetRobot
      ? [cleanSymbol]
      : (Array.isArray(pairs) && pairs.length
        ? pairs.map((p) => String(p).toUpperCase().replace(/[^A-Z0-9._-]/g, '')).filter(Boolean)
        : (robot.allowedPairs?.length ? robot.allowedPairs : forexEngine.ALL_FOREX_PAIRS));
    const isGridStrategy = robot.strategyKey === 'smart_grid_m5' || robot.strategyKey === 'gold_apex_m5';

    const session = await ForexSession.create({
      user: req.user._id,
      account: account._id,
      robot: robot._id,
      robotSlug: robot.slug,
      robotName: robot.name,
      symbol: cleanSymbol,
      pairs: cleanSymbol === 'AUTO' ? cleanPairs : [cleanSymbol],
      timeframe: '5m', // Strictly M5 scalping
      lotSize: cleanLot,
      maxTradesPerDay: cleanMaxTrades,
      autoSlTp: cleanAutoSlTp,
      slPips: cleanSl,
      tpPips: cleanTp,
      gridEnabled: isGridStrategy,
      gridMaxLevels: robot.strategyKey === 'smart_grid_m5' ? 3 : (robot.strategyKey === 'gold_apex_m5' ? 2 : 1),
      status: 'running',
      lastTradeDate: new Date().toISOString().slice(0, 10),
      lastSignal: cleanSymbol === 'AUTO'
        ? `Initialisation Scan Auto M5 (${cleanPairs.length} paires) · SL/TP ${cleanAutoSlTp ? 'Auto ATR' : `${cleanSl}p/${cleanTp}p`}...`
        : `Initialisation ${robot.name} (M5) sur ${cleanSymbol}...`,
      logs: [{
        ts: new Date(),
        level: 'info',
        message: `Démarrage M5 Scalping ${account.isDemoSimulator ? '[DÉMO LIVE GRATUIT]' : '[BROKER MT4/MT5]'} | ${cleanSymbol === 'AUTO' ? `AUTO (${cleanPairs.length} paires)` : cleanSymbol} | Lot ${cleanLot} | ${cleanAutoSlTp ? 'SL/TP Auto ATR' : `SL ${cleanSl}p / TP ${cleanTp}p`} | Objectif ${cleanMaxTrades}/jour`,
      }],
    });

    // Lancer une évaluation initiale immédiate en arrière-plan pour afficher l'analyse M5 du marché réel
    setTimeout(() => { forexEngine.tickSessionById(session._id).catch(() => {}); }, 200);

    res.json({
      session,
      message: `${robot.name} démarré en M5 (${cleanSymbol === 'AUTO' ? `Scan Auto ${cleanPairs.length} paires` : cleanSymbol})${account.isDemoSimulator ? ' — Démo Live Gratuit' : ''} !`,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update running session SL/TP mode (Auto ATR vs Manual), SL/TP pips, lotSize, maxTradesPerDay, or pair mode
router.patch('/sessions/:id/settings', authenticate, async (req, res) => {
  try {
    const session = await ForexSession.findOne({ _id: req.params.id, user: req.user._id });
    if (!session) return res.status(404).json({ error: 'Session introuvable' });

    const { autoSlTp, slPips, tpPips, maxTradesPerDay, lotSize, symbol } = req.body;
    if (autoSlTp !== undefined) session.autoSlTp = Boolean(autoSlTp);
    if (slPips !== undefined) session.slPips = Math.max(3, Math.min(500, Number(slPips)));
    if (tpPips !== undefined) session.tpPips = Math.max(2, Math.min(500, Number(tpPips)));
    if (maxTradesPerDay !== undefined) session.maxTradesPerDay = Math.max(1, Math.min(100, parseInt(maxTradesPerDay, 10)));
    if (lotSize !== undefined) session.lotSize = Math.max(0.01, Math.min(50, Number(lotSize)));
    if (symbol !== undefined && String(symbol).trim()) {
      if (session.robotSlug === 'royal-m5-gold-apex') {
        session.symbol = 'XAUUSD';
        session.pairs = ['XAUUSD'];
      } else {
        const cleanSym = String(symbol).toUpperCase().replace(/[^A-Z0-9._-]/g, '');
        session.symbol = cleanSym === 'ALL' ? 'AUTO' : cleanSym;
      }
    }

    session.logs.unshift({
      ts: new Date(),
      level: 'info',
      message: `Paramètres modifiés : ${session.symbol} | ${session.autoSlTp ? 'SL/TP Auto ATR' : `SL ${session.slPips}p / TP ${session.tpPips}p`} | Max ${session.maxTradesPerDay}/j | Lot ${session.lotSize}`,
    });
    await session.save();
    res.json({ session, message: 'Paramètres SL / TP de la session mis à jour.' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Modify SL / TP directly on an open trade (Demo Simulator or Live MetaApi MT4/MT5)
router.patch('/sessions/:id/trades/:ticket/sltp', authenticate, async (req, res) => {
  try {
    const session = await ForexSession.findOne({ _id: req.params.id, user: req.user._id });
    if (!session) return res.status(404).json({ error: 'Session introuvable' });
    const account = await ForexAccount.findById(session.account);
    if (!account) return res.status(404).json({ error: 'Compte introuvable' });

    const tr = session.trades.find((t) => String(t.ticket) === String(req.params.ticket));
    if (!tr || tr.status !== 'open') {
      return res.status(400).json({ error: 'Position ouverte introuvable ou déjà clôturée.' });
    }

    const tradeSym = String(tr.symbol || 'EURUSD').toUpperCase();
    const digits = forexEngine.priceDigits(tradeSym);
    const pip = forexEngine.pipSize(tradeSym);

    let newSl = req.body.sl !== undefined && req.body.sl !== '' ? Number(req.body.sl) : tr.sl;
    let newTp = req.body.tp !== undefined && req.body.tp !== '' ? Number(req.body.tp) : tr.tp;

    // Also allow passing slPips / tpPips relative to entryPrice
    if (req.body.slPips !== undefined && req.body.slPips !== '') {
      const sp = Math.max(1, Number(req.body.slPips));
      newSl = tr.side === 'BUY' ? tr.entryPrice - sp * pip : tr.entryPrice + sp * pip;
    }
    if (req.body.tpPips !== undefined && req.body.tpPips !== '') {
      const tp = Math.max(1, Number(req.body.tpPips));
      newTp = tr.side === 'BUY' ? tr.entryPrice + tp * pip : tr.entryPrice - tp * pip;
    }

    if (!Number.isFinite(newSl) || !Number.isFinite(newTp) || newSl <= 0 || newTp <= 0) {
      return res.status(400).json({ error: 'Valeurs SL et TP invalides.' });
    }

    newSl = Number(newSl.toFixed(digits));
    newTp = Number(newTp.toFixed(digits));

    const refPrice = Number(tr.currentPrice || tr.entryPrice);
    if (tr.side === 'BUY' && (newSl >= refPrice || newTp <= refPrice)) {
      return res.status(400).json({
        error: `Pour un BUY (${tradeSym} @ ${refPrice}), le Stop Loss doit être inférieur au prix actuel et le Take Profit supérieur.`,
      });
    }
    if (tr.side === 'SELL' && (newSl <= refPrice || newTp >= refPrice)) {
      return res.status(400).json({
        error: `Pour un SELL (${tradeSym} @ ${refPrice}), le Stop Loss doit être supérieur au prix actuel et le Take Profit inférieur.`,
      });
    }

    if (!account.isDemoSimulator) {
      await metaApi.modifyPositionSlTp(account.metaApiAccountId, account.metaApiRegion, tr.ticket, {
        stopLoss: newSl,
        takeProfit: newTp,
      });
    }

    tr.sl = newSl;
    tr.tp = newTp;
    session.logs.unshift({
      ts: new Date(),
      level: 'info',
      message: `SL/TP modifié manuellement sur ${tradeSym} #${tr.ticket} : SL ${newSl} | TP ${newTp}`,
    });
    await session.save();
    res.json({ session, trade: tr, message: `SL (${newSl}) et TP (${newTp}) mis à jour sur #${tr.ticket}.` });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Stop a Forex M5 session
router.post('/sessions/:id/stop', authenticate, async (req, res) => {
  try {
    const session = await ForexSession.findOne({ _id: req.params.id, user: req.user._id });
    if (!session) return res.status(404).json({ error: 'Session introuvable' });
    session.status = 'stopped';
    session.logs.unshift({ ts: new Date(), level: 'info', message: 'Robot arrêté par l\'utilisateur.' });
    await session.save();
    res.json({ session });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Close a live open position (Demo Simulator or MetaApi)
router.post('/sessions/:id/close-position/:ticket', authenticate, async (req, res) => {
  try {
    const session = await ForexSession.findOne({ _id: req.params.id, user: req.user._id });
    if (!session) return res.status(404).json({ error: 'Session introuvable' });
    const account = await ForexAccount.findById(session.account);
    if (!account) return res.status(404).json({ error: 'Compte introuvable' });

    const tr = session.trades.find((t) => String(t.ticket) === String(req.params.ticket));
    if (account.isDemoSimulator) {
      if (tr && tr.status === 'open') {
        const tradeSym = String(tr.symbol || (session.symbol === 'AUTO' ? 'EURUSD' : session.symbol)).toUpperCase();
        const bars = await candleProvider.getCandles(tradeSym, '5m', { count: 10 }).catch(() => []);
        const closePx = Number(bars[bars.length - 1]?.close || tr.currentPrice || tr.entryPrice);
        const pnl = forexEngine.calcUsdPnl(tradeSym, tr.side, tr.entryPrice, closePx, tr.lotSize);
        tr.currentPrice = closePx;
        tr.closePrice = closePx;
        tr.pnl = pnl;
        tr.status = pnl >= 0 ? 'won' : 'lost';
        tr.closedAt = new Date();
        if (pnl >= 0) session.wins += 1; else session.losses += 1;
        session.netPnl = +(Number(session.netPnl || 0) + pnl).toFixed(2);
        session.floatingPnl = 0;
        account.balance = +(Number(account.balance || 0) + pnl).toFixed(2);
        account.equity = account.balance;
        await account.save();
      }
      session.logs.unshift({ ts: new Date(), level: 'info', message: `[DÉMO LIVE] Position #${req.params.ticket} clôturée manuellement.` });
      await session.save();
      return res.json({ session });
    }

    await metaApi.closePosition(account.metaApiAccountId, account.metaApiRegion, req.params.ticket);
    if (tr) {
      tr.status = 'closed';
      tr.closedAt = new Date();
      session.floatingPnl = 0;
    }
    session.logs.unshift({ ts: new Date(), level: 'info', message: `Position #${req.params.ticket} clôturée manuellement.` });
    await session.save();
    res.json({ session });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ─── ADMIN ROUTES ("Gestion des Robots Forex") ─────────────────────────────

router.get('/admin/overview', authenticate, requireAdmin, async (req, res) => {
  try {
    await forexEngine.ensureDefaultRobots();
    const settings = await fallbackStore.getSettings().catch(() => ({}));
    const robots = await ForexRobot.find().select('-robotFileData').sort({ order: 1, createdAt: 1 }).lean();

    const paidSubs = await Subscription.find({ plan: 'forex_robots_monthly' })
      .populate('user', 'firstName lastName email forexSubscription')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    const users = await User.find({ isActive: true })
      .select('firstName lastName email role forexSubscription createdAt')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    const totalRevenueXaf = paidSubs
      .filter((s) => s.paymentStatus === 'confirmed' && s.paymentMethod !== 'admin_grant')
      .reduce((acc, s) => acc + Number(s.amount || 0), 0);

    res.json({
      robots: robots.map((r) => ({ ...r, hasEaFile: Boolean(r.robotFileName) })),
      settings: {
        forexRobotsMonthlyPriceXaf: Number(settings?.forexRobotsMonthlyPriceXaf ?? 15000),
        forexRobotsSubscriptionEnabled: settings?.forexRobotsSubscriptionEnabled !== false,
        forexRobotsFree: Boolean(settings?.forexRobotsFree),
        metaApiConfigured: Boolean(settings?.metaApiToken || process.env.METAAPI_TOKEN),
      },
      paidSubs,
      users,
      totalRevenueXaf,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update Forex robots pricing, subscription toggle, free mode, and optional metaApiToken
router.put('/admin/settings', authenticate, requireAdmin, async (req, res) => {
  try {
    const {
      forexRobotsMonthlyPriceXaf,
      forexRobotsSubscriptionEnabled,
      forexRobotsFree,
      metaApiToken,
    } = req.body;

    const updates = {};
    if (forexRobotsMonthlyPriceXaf !== undefined) {
      updates.forexRobotsMonthlyPriceXaf = Math.max(0, Number(forexRobotsMonthlyPriceXaf || 0));
    }
    if (forexRobotsSubscriptionEnabled !== undefined) {
      updates.forexRobotsSubscriptionEnabled = Boolean(forexRobotsSubscriptionEnabled);
    }
    if (forexRobotsFree !== undefined) {
      updates.forexRobotsFree = Boolean(forexRobotsFree);
    }
    if (typeof metaApiToken === 'string' && metaApiToken.trim()) {
      updates.metaApiToken = metaApiToken.trim();
    }

    await fallbackStore.updateSettings(updates);
    if (fallbackStore.isDbConnected()) {
      await PlatformSettings.findOneAndUpdate({ key: 'main' }, { $set: updates }, { upsert: true });
    }
    res.json({ success: true, updates: { ...updates, metaApiToken: updates.metaApiToken ? '***' : undefined } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Add new Forex M5 robot or upload MT4/MT5 EA file (.ex4/.ex5/.mq4/.mq5)
router.post('/admin/robots', authenticate, requireAdmin, async (req, res) => {
  try {
    const {
      name,
      subtitle = 'Scalping Forex M5 (MT4/MT5)',
      strategyKey = 'ea_file_m5',
      strategyDescription = '',
      strategyLogic = '',
      indicators = [],
      winRate = 82,
      profitFactor = 1.3,
      defaultPair = 'EURUSD',
      allowedPairs,
      defaultLot = 0.01,
      minCapitalUsd = 10,
      defaultSlPips = 18,
      defaultTpPips = 7,
      defaultMaxTradesPerDay = 8,
      platformSupport = 'both',
      robotFileName = '',
      robotFileMime = '',
      robotFileData = '',
    } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Le nom du robot est requis.' });
    }

    const parsedConfig = robotFileName
      ? forexEngine.parseEaFile(robotFileName, robotFileData)
      : {};

    const slugBase = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'forex-robot';
    const slug = `${slugBase}-${Date.now().toString().slice(-5)}`;

    const robot = await ForexRobot.create({
      slug,
      name: String(name).trim(),
      subtitle,
      timeframe: '5m',
      strategyKey: robotFileName ? 'ea_file_m5' : strategyKey,
      strategyDescription,
      strategyLogic,
      indicators: Array.isArray(indicators) && indicators.length
        ? indicators
        : (parsedConfig.detectedIndicators?.length ? parsedConfig.detectedIndicators : ['M5 Scalping', 'Auto SL/TP']),
      winRate: Number(winRate || 82),
      profitFactor: Number(profitFactor || 1.3),
      defaultPair: String(defaultPair || 'EURUSD').toUpperCase(),
      allowedPairs: Array.isArray(allowedPairs) && allowedPairs.length
        ? allowedPairs
        : ['EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCAD', 'USDCHF', 'EURJPY', 'GBPJPY', 'XAUUSD'],
      defaultLot: Number(defaultLot || 0.01),
      minCapitalUsd: Math.max(1, Number(minCapitalUsd || 10)),
      defaultSlPips: Number(defaultSlPips || 18),
      defaultTpPips: Number(defaultTpPips || 7),
      defaultMaxTradesPerDay: Number(defaultMaxTradesPerDay || 8),
      platformSupport: parsedConfig.platform || platformSupport || 'both',
      robotFileName,
      robotFileMime,
      robotFileData,
      parsedConfig,
      isBuiltIn: false,
      isActive: true,
      order: 10,
    });

    const out = robot.toObject();
    delete out.robotFileData;
    res.json({ robot: out, message: 'Robot Forex M5 ajouté avec succès.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Edit integrated strategy / EA file / settings of a Forex robot
router.put('/admin/robots/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const robot = await ForexRobot.findById(req.params.id);
    if (!robot) return res.status(404).json({ error: 'Robot Forex introuvable' });

    const editable = [
      'name', 'subtitle', 'strategyKey', 'strategyDescription', 'strategyLogic',
      'indicators', 'winRate', 'profitFactor', 'backtestSummary',
      'defaultPair', 'allowedPairs', 'defaultLot', 'minCapitalUsd', 'defaultSlPips',
      'defaultTpPips', 'defaultMaxTradesPerDay', 'platformSupport', 'isActive',
    ];
    for (const k of editable) {
      if (req.body[k] !== undefined) robot[k] = req.body[k];
    }
    if (req.body.robotFileName !== undefined) {
      robot.robotFileName = req.body.robotFileName;
      robot.robotFileMime = req.body.robotFileMime || '';
      robot.robotFileData = req.body.robotFileData || '';
      if (robot.robotFileName) {
        robot.parsedConfig = forexEngine.parseEaFile(robot.robotFileName, robot.robotFileData);
      }
    }
    robot.timeframe = '5m';
    await robot.save();
    const out = robot.toObject();
    delete out.robotFileData;
    res.json({ robot: out, message: 'Stratégie du robot mise à jour.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete a Forex robot
router.delete('/admin/robots/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const robot = await ForexRobot.findById(req.params.id);
    if (!robot) return res.status(404).json({ error: 'Robot introuvable' });
    await ForexSession.updateMany({ robot: robot._id, status: 'running' }, { status: 'stopped' });
    await ForexRobot.deleteOne({ _id: robot._id });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Live real-data Yahoo M5 backtest for any robot from Admin Dashboard
router.post('/admin/robots/:id/backtest', authenticate, requireAdmin, async (req, res) => {
  try {
    const robot = await ForexRobot.findById(req.params.id).lean();
    if (!robot) return res.status(404).json({ error: 'Robot introuvable' });
    const pairs = Array.isArray(robot.allowedPairs) && robot.allowedPairs.length === 1
      ? robot.allowedPairs
      : (Array.isArray(req.body?.pairs) && req.body.pairs.length
        ? req.body.pairs
        : ['EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD']);

    let totalTrades = 0, wins = 0, losses = 0, netPips = 0;
    for (const sym of pairs) {
      const bars = await candleProvider.getCandles(sym, '5m', { count: 1500 });
      const pip = sym.includes('JPY') ? 0.01 : sym === 'XAUUSD' ? 0.1 : 0.0001;
      const spread = (sym === 'EURUSD' ? 0.7 : sym === 'XAUUSD' ? 2.0 : 1.0) * pip;
      let pos = null;
      const dayTrades = new Map();
      for (let i = 215; i < bars.length - 1; i++) {
        const b = bars[i];
        const dk = new Date(b.t * 1000).toISOString().slice(0, 10);
        if (pos) {
          if (pos.side === 'BUY') {
            if (b.low <= pos.sl) { const pnl = (pos.sl - pos.entry) / pip; if (pnl >= 0) wins++; else losses++; totalTrades++; netPips += pnl; pos = null; }
            else if (b.high >= pos.tp) { wins++; totalTrades++; netPips += (pos.tp - pos.entry) / pip; pos = null; }
            else if (b.high >= pos.entry + pos.tpDist * 0.55) { const be = pos.entry + 0.5 * pip; if (be > pos.sl) pos.sl = be; }
          } else {
            if (b.high >= pos.sl) { const pnl = (pos.entry - pos.sl) / pip; if (pnl >= 0) wins++; else losses++; totalTrades++; netPips += pnl; pos = null; }
            else if (b.low <= pos.tp) { wins++; totalTrades++; netPips += (pos.entry - pos.tp) / pip; pos = null; }
            else if (b.low <= pos.entry - pos.tpDist * 0.55) { const be = pos.entry - 0.5 * pip; if (be < pos.sl) pos.sl = be; }
          }
          continue;
        }
        const evalRes = forexEngine.evaluateM5Signal(robot, bars.slice(0, i + 2), sym, { tradesToday: dayTrades.get(dk) || 0 });
        if (evalRes.signal) {
          const entry = evalRes.signal === 'BUY' ? bars[i + 1].open + spread * 0.5 : bars[i + 1].open - spread * 0.5;
          const tpDist = Number(evalRes.autoTpPips || robot.defaultTpPips || 7) * pip;
          const slDist = Number(evalRes.autoSlPips || robot.defaultSlPips || 18) * pip;
          dayTrades.set(dk, (dayTrades.get(dk) || 0) + 1);
          pos = {
            side: evalRes.signal,
            entry,
            tpDist,
            sl: evalRes.signal === 'BUY' ? entry - slDist : entry + slDist,
            tp: evalRes.signal === 'BUY' ? entry + tpDist : entry - tpDist,
          };
        }
      }
    }

    const winRate = totalTrades ? +((wins / totalTrades) * 100).toFixed(2) : robot.winRate;
    res.json({ totalTrades, wins, losses, winRate, netPips: +netPips.toFixed(1), pairs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin manually activates or revokes a user's Forex monthly subscription
router.post('/admin/users/:userId/activate-subscription', authenticate, requireAdmin, async (req, res) => {
  try {
    const { days = 30, deactivate = false } = req.body;
    const user = await User.findById(req.params.userId);
    if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });

    if (deactivate) {
      user.forexSubscription = {
        isActive: false,
        startDate: user.forexSubscription?.startDate || null,
        endDate: new Date(),
        paymentMethod: 'admin_revoked',
        grantedByAdmin: false,
      };
      await user.save();
      return res.json({ user: user.toPublicJSON(), message: 'Abonnement Forex désactivé.' });
    }

    const startDate = new Date();
    const endDate = new Date(startDate);
    endDate.setDate(endDate.getDate() + Math.max(1, Number(days || 30)));
    user.forexSubscription = {
      isActive: true,
      startDate,
      endDate,
      paymentMethod: 'admin_grant',
      grantedByAdmin: true,
    };
    await user.save();

    await Subscription.create({
      user: user._id,
      plan: 'forex_robots_monthly',
      billingCycle: 'monthly',
      amount: 0,
      currency: 'XAF',
      paymentMethod: 'admin_grant',
      paymentStatus: 'confirmed',
      isActive: true,
      grantedByAdmin: true,
      grantedBy: req.user._id,
      adminNote: 'Abonnement Robots Forex M5 activé manuellement par administrateur',
      startDate,
      endDate,
    });

    res.json({ user: user.toPublicJSON(), message: `Abonnement Forex activé pour ${days} jours.` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin confirms a pending paid Forex subscription (credits Admin Wallet)
router.post('/admin/subscriptions/:subId/confirm', authenticate, requireAdmin, async (req, res) => {
  try {
    const sub = await subService.confirmPendingSubscription(req.params.subId, {
      txHash: req.body.txHash || `ADMIN_CONFIRMED_${Date.now()}`,
      adminNote: req.body.adminNote || 'Confirmé par administrateur (Abonnement Robots Forex M5)',
      confirmedBy: req.user._id,
    });
    res.json({ subscription: sub, message: 'Paiement confirmé et crédité au portefeuille administrateur.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
