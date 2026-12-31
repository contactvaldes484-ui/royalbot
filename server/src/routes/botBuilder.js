'use strict';
const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const UserStrategy = require('../models/UserStrategy');
const StrategyVersion = require('../models/StrategyVersion');
const BotConfiguration = require('../models/BotConfiguration');
const BotExecutionSession = require('../models/BotExecutionSession');
const BotTransaction = require('../models/BotTransaction');
const BotPerformance = require('../models/BotPerformance');
const BotExecutionLog = require('../models/BotExecutionLog');
const DerivService = require('../services/DerivService');
const fallbackStore = require('../services/RuntimeFallbackStore');
const { compileStrategy, parseBlocklyXml } = require('../services/BotStrategyCompiler');
const executionEngine = require('../services/BotBuilderExecutionEngine');
const { runHistoricalBacktest } = require('../services/BotBacktestService');

function isAdminUser(user) {
  if (!user) return false;
  const email = String(user.email || '').toLowerCase().trim();
  return email === 'valdeslando15@gmail.com' || user.role === 'admin' || user.role === 'super_admin';
}

async function ensureBotBuilderEnabled(req, res, next) {
  try {
    if (isAdminUser(req.user)) return next();
    const settings = await fallbackStore.getSettings().catch(() => ({}));
    if (settings?.derivBotBuilderEnabled === false) {
      return res.status(403).json({ error: 'Le Royalbot Bot Builder est actuellement désactivé par l\'administrateur.' });
    }
    next();
  } catch (err) {
    next();
  }
}

router.use(authenticate, ensureBotBuilderEnabled);

// ── 1. Official Deriv SmartTrader Markets & Contracts Compatibility ───────────

router.get('/markets', async (req, res) => {
  const ds = new DerivService({ token: '' });
  try {
    const raw = await ds.getActiveSymbolsFull();
    // Filter strictly to Deriv SmartTrader-supported markets (Synthetic Indices + supported SmartTrader Forex/Commodities/Indices)
    // Compatible with both legacy v3 (`symbol`) and Deriv Options v1 (`underlying_symbol`) field names
    const allowedMarkets = new Set(['synthetic_index', 'forex', 'indices', 'commodities']);
    const seen = new Set();
    const symbols = [];
    for (const s of raw || []) {
      const symCode = String(s.symbol || s.underlying_symbol || '').trim();
      const mkt = String(s.market || '').trim().toLowerCase();
      if (!symCode || !allowedMarkets.has(mkt) || s.exchange_is_open === 0 || seen.has(symCode)) continue;
      seen.add(symCode);
      symbols.push({
        symbol: symCode,
        displayName: String(s.display_name || s.underlying_symbol_display_name || symCode).trim(),
        market: mkt,
        marketDisplay: String(s.market_display_name || mkt).trim(),
        submarket: String(s.submarket || '').trim(),
        submarketDisplay: String(s.submarket_display_name || s.submarket || '').trim(),
        pip: s.pip,
        isTradingSuspended: Boolean(s.is_trading_suspended),
      });
    }

    // Group markets for dynamic dropdowns
    const grouped = {};
    for (const item of symbols) {
      if (!grouped[item.market]) {
        grouped[item.market] = { market: item.market, label: item.marketDisplay, symbols: [] };
      }
      grouped[item.market].symbols.push(item);
    }

    res.json({ symbols, markets: Object.values(grouped) });
  } catch (err) {
    res.status(502).json({ error: `Impossible de récupérer les marchés Deriv : ${err.message}` });
  } finally {
    ds.close();
  }
});

router.get('/contracts/:symbol', async (req, res) => {
  const ds = new DerivService({ token: '' });
  try {
    const currency = String(req.query.currency || 'USD').toUpperCase();
    const data = await ds.getContractsFor(req.params.symbol, currency);

    // Derive unique supported contract types & metadata for Blockly Purchase/Sell validation
    const byType = {};
    for (const c of data.available || []) {
      const ct = String(c.contract_type || '').toUpperCase();
      if (!ct) continue;
      if (!byType[ct]) {
        byType[ct] = {
          contractType: ct,
          display: c.contract_display || ct,
          category: c.contract_category || '',
          categoryDisplay: c.contract_category_display || '',
          barriers: Number(c.barriers || 0),
          minDuration: c.min_contract_duration || '1t',
          maxDuration: c.max_contract_duration || '365d',
          expiryTypes: new Set(),
        };
      }
      if (c.expiry_type) byType[ct].expiryTypes.add(c.expiry_type);
    }

    const supportedContracts = Object.values(byType).map((item) => ({
      ...item,
      expiryTypes: Array.from(item.expiryTypes),
    }));

    res.json({
      symbol: data.symbol,
      currency: data.currency,
      spot: data.spot,
      supportedContracts,
      rawCount: (data.available || []).length,
    });
  } catch (err) {
    res.status(502).json({ error: `Impossible de récupérer les contrats Deriv pour ${req.params.symbol} : ${err.message}` });
  } finally {
    ds.close();
  }
});

// ── 2. Strategy CRUD, Versioning, Duplicate, Strict Validate & XML Import/Export ──

router.get('/strategies', async (req, res) => {
  try {
    const strategies = await UserStrategy.find({ user: req.user._id, isDeleted: { $ne: true } })
      .sort({ updatedAt: -1 })
      .lean();

    const strategyIds = strategies.map((s) => s._id);
    const [perfs, activeSessions] = await Promise.all([
      BotPerformance.find({ user: req.user._id, strategy: { $in: strategyIds } }).lean(),
      BotExecutionSession.find({ user: req.user._id, strategy: { $in: strategyIds }, status: 'running' }).lean(),
    ]);

    const perfByStrat = new Map();
    for (const p of perfs) {
      const k = String(p.strategy);
      if (!perfByStrat.has(k)) perfByStrat.set(k, {});
      perfByStrat.get(k)[p.mode] = p;
    }
    const activeByStrat = new Map(activeSessions.map((s) => [String(s.strategy), s]));

    const enriched = strategies.map((s) => {
      const id = String(s._id);
      const activeSess = activeByStrat.get(id) || null;
      return {
        ...s,
        performance: perfByStrat.get(id) || {},
        activeSession: activeSess,
        status: activeSess ? 'running' : s.status,
      };
    });

    res.json({ strategies: enriched });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/strategies/:id', async (req, res) => {
  try {
    const strategy = await UserStrategy.findOne({ _id: req.params.id, user: req.user._id, isDeleted: { $ne: true } }).lean();
    if (!strategy) return res.status(404).json({ error: 'Stratégie introuvable ou accès refusé.' });
    const [config, versions, performance] = await Promise.all([
      BotConfiguration.findOne({ strategy: strategy._id, user: req.user._id }).lean(),
      StrategyVersion.find({ strategy: strategy._id, user: req.user._id }).sort({ version: -1 }).limit(20).lean(),
      BotPerformance.find({ strategy: strategy._id, user: req.user._id }).lean(),
    ]);
    res.json({ strategy, config, versions, performance });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/strategies', async (req, res) => {
  try {
    const {
      name,
      description = '',
      blocklyXml = '',
      blocklyJson = null,
      mode = 'demo',
      visibility = 'private',
      config = {},
    } = req.body || {};

    const cleanName = String(name || '').trim();
    if (!cleanName) return res.status(400).json({ error: 'Le nom de la stratégie est requis.' });

    const compiled = compileStrategy({ blocklyJson, blocklyXml });
    const tp = compiled.ir?.tradeParams || {};

    const strategy = await UserStrategy.create({
      user: req.user._id,
      name: cleanName,
      description: String(description || ''),
      blocklyXml: String(blocklyXml || ''),
      blocklyJson: blocklyJson || (blocklyXml ? parseBlocklyXml(blocklyXml) : null),
      compiledIr: compiled.valid ? compiled.ir : null,
      market: tp.market || 'synthetic_index',
      symbol: tp.symbol || 'R_100',
      contractType: tp.contractType || 'CALL',
      currency: tp.currency || 'USD',
      stake: Number(tp.stake || 1),
      duration: Number(tp.duration || 5),
      durationUnit: tp.durationUnit || 't',
      mode: mode === 'real' ? 'real' : 'demo',
      status: compiled.valid ? 'ready' : 'draft',
      visibility: visibility === 'template' ? 'template' : 'private',
      currentVersion: 1,
      lastValidation: {
        valid: compiled.valid,
        errors: compiled.errors,
        warnings: compiled.warnings,
        unsupportedBlocks: compiled.unsupportedBlocks,
      },
    });

    await StrategyVersion.create({
      user: req.user._id,
      strategy: strategy._id,
      version: 1,
      name: strategy.name,
      blocklyXml: strategy.blocklyXml,
      blocklyJson: strategy.blocklyJson,
      changelog: 'Création initiale',
    });

    await BotConfiguration.create({
      user: req.user._id,
      strategy: strategy._id,
      mode: strategy.mode,
      ...(config && typeof config === 'object' ? config : {}),
    });

    res.status(201).json({ strategy, validation: strategy.lastValidation });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/strategies/:id', async (req, res) => {
  try {
    const strategy = await UserStrategy.findOne({ _id: req.params.id, user: req.user._id, isDeleted: { $ne: true } });
    if (!strategy) return res.status(404).json({ error: 'Stratégie introuvable ou accès refusé.' });

    const { name, description, blocklyXml, blocklyJson, mode, changelog = 'Mise à jour', config } = req.body || {};
    if (name !== undefined) {
      const cleanName = String(name).trim();
      if (!cleanName) return res.status(400).json({ error: 'Le nom ne peut pas être vide.' });
      strategy.name = cleanName;
    }
    if (description !== undefined) strategy.description = String(description);
    if (mode === 'demo' || mode === 'real') strategy.mode = mode;

    const nextXml = blocklyXml !== undefined ? String(blocklyXml) : strategy.blocklyXml;
    const nextJson = blocklyJson !== undefined ? blocklyJson : strategy.blocklyJson;
    const compiled = compileStrategy({ blocklyJson: nextJson, blocklyXml: nextXml });

    strategy.blocklyXml = nextXml;
    strategy.blocklyJson = nextJson;
    strategy.compiledIr = compiled.valid ? compiled.ir : null;
    if (compiled.ir?.tradeParams) {
      const tp = compiled.ir.tradeParams;
      strategy.market = tp.market || strategy.market;
      strategy.symbol = tp.symbol || strategy.symbol;
      strategy.contractType = tp.contractType || strategy.contractType;
      strategy.currency = tp.currency || strategy.currency;
      strategy.stake = Number(tp.stake || strategy.stake);
      strategy.duration = Number(tp.duration || strategy.duration);
      strategy.durationUnit = tp.durationUnit || strategy.durationUnit;
    }
    if (strategy.status !== 'running') {
      strategy.status = compiled.valid ? 'ready' : 'draft';
    }
    strategy.currentVersion = (strategy.currentVersion || 1) + 1;
    strategy.lastValidation = {
      valid: compiled.valid,
      errors: compiled.errors,
      warnings: compiled.warnings,
      unsupportedBlocks: compiled.unsupportedBlocks,
    };
    await strategy.save();

    await StrategyVersion.create({
      user: req.user._id,
      strategy: strategy._id,
      version: strategy.currentVersion,
      name: strategy.name,
      blocklyXml: strategy.blocklyXml,
      blocklyJson: strategy.blocklyJson,
      changelog: String(changelog || 'Mise à jour'),
    });

    if (config && typeof config === 'object') {
      await BotConfiguration.findOneAndUpdate(
        { strategy: strategy._id, user: req.user._id },
        { $set: { ...config, mode: strategy.mode } },
        { upsert: true }
      );
    }

    res.json({ strategy, validation: strategy.lastValidation });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/strategies/:id/duplicate', async (req, res) => {
  try {
    const src = await UserStrategy.findOne({ _id: req.params.id, user: req.user._id, isDeleted: { $ne: true } }).lean();
    if (!src) return res.status(404).json({ error: 'Stratégie introuvable ou accès refusé.' });

    const copy = await UserStrategy.create({
      user: req.user._id,
      name: `${src.name} (Copie)`,
      description: src.description,
      blocklyXml: src.blocklyXml,
      blocklyJson: src.blocklyJson,
      compiledIr: src.compiledIr,
      market: src.market,
      symbol: src.symbol,
      contractType: src.contractType,
      currency: src.currency,
      stake: src.stake,
      duration: src.duration,
      durationUnit: src.durationUnit,
      mode: 'demo', // Always start duplicates safely in Demo mode
      status: src.compiledIr ? 'ready' : 'draft',
      visibility: 'private',
      currentVersion: 1,
      lastValidation: src.lastValidation,
    });

    await StrategyVersion.create({
      user: req.user._id,
      strategy: copy._id,
      version: 1,
      name: copy.name,
      blocklyXml: copy.blocklyXml,
      blocklyJson: copy.blocklyJson,
      changelog: `Dupliquée depuis ${src.name}`,
    });

    res.status(201).json({ strategy: copy });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/strategies/:id', async (req, res) => {
  try {
    const strategy = await UserStrategy.findOne({ _id: req.params.id, user: req.user._id, isDeleted: { $ne: true } });
    if (!strategy) return res.status(404).json({ error: 'Stratégie introuvable ou accès refusé.' });

    // Stop any running session for this strategy first
    const running = await BotExecutionSession.find({ user: req.user._id, strategy: strategy._id, status: 'running' });
    for (const s of running) {
      await executionEngine.stopSession(s._id, req.user._id, { reason: 'Stratégie supprimée par l\'utilisateur.' }).catch(() => {});
    }

    strategy.isDeleted = true;
    strategy.status = 'stopped';
    await strategy.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Strict Validation & DBot XML Import (never silently discards unsupported blocks!)
router.post('/strategies/validate', async (req, res) => {
  try {
    const { blocklyJson = null, blocklyXml = '', checkLiveContracts = false } = req.body || {};
    let contractsFor = null;

    const firstPass = compileStrategy({ blocklyJson, blocklyXml });
    if (checkLiveContracts && firstPass.valid && firstPass.ir?.tradeParams?.symbol) {
      const ds = new DerivService({ token: '' });
      try {
        contractsFor = await ds.getContractsFor(firstPass.ir.tradeParams.symbol, firstPass.ir.tradeParams.currency || 'USD');
      } catch (_) {
      } finally {
        ds.close();
      }
    }

    const result = contractsFor
      ? compileStrategy({ blocklyJson, blocklyXml, contractsFor })
      : firstPass;

    res.json(result);
  } catch (err) {
    res.status(400).json({ valid: false, errors: [err.message], unsupportedBlocks: [] });
  }
});

router.post('/strategies/import-xml', async (req, res) => {
  try {
    const { xml } = req.body || {};
    if (!xml || !String(xml).trim()) {
      return res.status(400).json({ valid: false, errors: ['Fichier XML vide.'] });
    }
    const parsedJson = parseBlocklyXml(xml);
    const compiled = compileStrategy({ blocklyJson: parsedJson, blocklyXml: xml });
    if (!compiled.valid && compiled.unsupportedBlocks.length > 0) {
      return res.status(400).json({
        valid: false,
        errors: compiled.errors,
        unsupportedBlocks: compiled.unsupportedBlocks,
      });
    }
    res.json({
      valid: compiled.valid,
      errors: compiled.errors,
      warnings: compiled.warnings,
      unsupportedBlocks: compiled.unsupportedBlocks,
      blocklyJson: parsedJson,
      ir: compiled.ir,
    });
  } catch (err) {
    res.status(400).json({ valid: false, errors: [`Import XML impossible : ${err.message}`], unsupportedBlocks: [] });
  }
});

// ── 3. Historical Backtesting & Simulation (Real Deriv ticks_history) ────────

router.post('/backtest', async (req, res) => {
  try {
    const { blocklyJson = null, blocklyXml = '', tickCount = 500, initialBalance = 1000 } = req.body || {};
    const report = await runHistoricalBacktest({ blocklyJson, blocklyXml, tickCount, initialBalance });
    if (!report.success) {
      return res.status(400).json(report);
    }
    res.json(report);
  } catch (err) {
    res.status(400).json({ success: false, errors: [err.message] });
  }
});

// ── 4. Live Execution (Demo & Real Modes) + Emergency STOP + Monitoring ──────

router.post('/sessions/start', async (req, res) => {
  try {
    const { strategyId, derivAccountId, mode = 'demo', realModeConfirmed = false, riskOverrides = {} } = req.body || {};
    if (!strategyId || !derivAccountId) {
      return res.status(400).json({ error: 'strategyId et derivAccountId sont requis.' });
    }

    const strategyDoc = await UserStrategy.findOne({ _id: strategyId, user: req.user._id, isDeleted: { $ne: true } });
    if (!strategyDoc) {
      return res.status(404).json({ error: 'Stratégie introuvable ou accès refusé.' });
    }

    const session = await executionEngine.startSession({
      userId: req.user._id,
      strategyDoc,
      derivAccountId,
      mode,
      realModeConfirmed: Boolean(realModeConfirmed),
      riskOverrides,
    });

    res.json({ success: true, session });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/sessions/:id/stop', async (req, res) => {
  try {
    const emergency = Boolean(req.body?.emergency);
    const session = await executionEngine.stopSession(req.params.id, req.user._id, {
      emergency,
      reason: req.body?.reason || '',
    });
    res.json({ success: true, session });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/sessions', async (req, res) => {
  try {
    const sessions = await BotExecutionSession.find({ user: req.user._id })
      .sort({ startedAt: -1 })
      .limit(30)
      .lean();
    res.json({ sessions });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/sessions/:id/activity', async (req, res) => {
  try {
    const session = await BotExecutionSession.findOne({ _id: req.params.id, user: req.user._id }).lean();
    if (!session) return res.status(404).json({ error: 'Session introuvable ou accès refusé.' });

    const [transactions, logs] = await Promise.all([
      BotTransaction.find({ session: session._id, user: req.user._id }).sort({ openedAt: -1 }).limit(100).lean(),
      BotExecutionLog.find({ session: session._id, user: req.user._id }).sort({ ts: -1 }).limit(150).lean(),
    ]);

    res.json({ session, transactions, logs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
