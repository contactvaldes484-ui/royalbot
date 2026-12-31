'use strict';
const DerivService = require('./DerivService');
const { compileStrategy } = require('./BotStrategyCompiler');
const {
  computeNextStake,
  checkRiskStopConditions,
  execStatements,
  extractLastDigit,
} = require('./BotBuilderExecutionEngine');

// Realistic SmartTrader net payout multipliers (conservative, never inflated)
function estimateSmartTraderPayoutRatio(contractType, barrier) {
  const ct = String(contractType || 'CALL').toUpperCase();
  const b = Number(barrier);
  switch (ct) {
    case 'CALL':
    case 'PUT':
    case 'DIGITEVEN':
    case 'DIGITODD':
      return 0.95;
    case 'DIGITOVER': {
      const winProb = Number.isFinite(b) ? Math.max(0.1, (9 - b) / 10) : 0.5;
      return Math.max(0.08, Math.min(8.5, (0.95 / winProb) - 1));
    }
    case 'DIGITUNDER': {
      const winProb = Number.isFinite(b) ? Math.max(0.1, b / 10) : 0.5;
      return Math.max(0.08, Math.min(8.5, (0.95 / winProb) - 1));
    }
    case 'DIGITMATCH':
      return 7.8;
    case 'DIGITDIFF':
      return 0.09;
    case 'ONETOUCH':
    case 'NOTOUCH':
    case 'EXPIRYRANGE':
    case 'EXPIRYMISS':
    case 'RANGE':
    case 'UPORDOWN':
      return 0.85;
    default:
      return 0.90;
  }
}

function settleHistoricalContract(contractType, entrySpot, tickWindow, barrier, barrier2, pipSize) {
  const exitSpot = tickWindow[tickWindow.length - 1];
  const exitDigit = extractLastDigit(exitSpot, pipSize);
  const ct = String(contractType || 'CALL').toUpperCase();
  const bNum = Number(barrier);
  const b2Num = Number(barrier2);

  switch (ct) {
    case 'CALL': {
      const target = barrier !== '' && barrier !== undefined && Number.isFinite(bNum) ? entrySpot + bNum : entrySpot;
      return { won: exitSpot > target, exitSpot };
    }
    case 'PUT': {
      const target = barrier !== '' && barrier !== undefined && Number.isFinite(bNum) ? entrySpot + bNum : entrySpot;
      return { won: exitSpot < target, exitSpot };
    }
    case 'DIGITEVEN':
      return { won: exitDigit % 2 === 0, exitSpot };
    case 'DIGITODD':
      return { won: exitDigit % 2 === 1, exitSpot };
    case 'DIGITOVER':
      return { won: exitDigit > (Number.isFinite(bNum) ? bNum : 4), exitSpot };
    case 'DIGITUNDER':
      return { won: exitDigit < (Number.isFinite(bNum) ? bNum : 5), exitSpot };
    case 'DIGITMATCH':
      return { won: exitDigit === (Number.isFinite(bNum) ? bNum : 0), exitSpot };
    case 'DIGITDIFF':
      return { won: exitDigit !== (Number.isFinite(bNum) ? bNum : 0), exitSpot };
    case 'ONETOUCH': {
      const target = entrySpot + (Number.isFinite(bNum) ? bNum : 0);
      const touched = tickWindow.some((p) => (bNum >= 0 ? p >= target : p <= target));
      return { won: touched, exitSpot };
    }
    case 'NOTOUCH': {
      const target = entrySpot + (Number.isFinite(bNum) ? bNum : 0);
      const touched = tickWindow.some((p) => (bNum >= 0 ? p >= target : p <= target));
      return { won: !touched, exitSpot };
    }
    case 'EXPIRYRANGE': {
      const hi = entrySpot + (Number.isFinite(bNum) ? Math.abs(bNum) : 0.5);
      const lo = entrySpot - (Number.isFinite(b2Num) ? Math.abs(b2Num) : 0.5);
      return { won: exitSpot >= lo && exitSpot <= hi, exitSpot };
    }
    case 'EXPIRYMISS': {
      const hi = entrySpot + (Number.isFinite(bNum) ? Math.abs(bNum) : 0.5);
      const lo = entrySpot - (Number.isFinite(b2Num) ? Math.abs(b2Num) : 0.5);
      return { won: exitSpot < lo || exitSpot > hi, exitSpot };
    }
    case 'RANGE': {
      const hi = entrySpot + (Number.isFinite(bNum) ? Math.abs(bNum) : 0.5);
      const lo = entrySpot - (Number.isFinite(b2Num) ? Math.abs(b2Num) : 0.5);
      return { won: tickWindow.every((p) => p >= lo && p <= hi), exitSpot };
    }
    case 'UPORDOWN': {
      const hi = entrySpot + (Number.isFinite(bNum) ? Math.abs(bNum) : 0.5);
      const lo = entrySpot - (Number.isFinite(b2Num) ? Math.abs(b2Num) : 0.5);
      return { won: tickWindow.some((p) => p < lo || p > hi), exitSpot };
    }
    default:
      return { won: exitSpot > entrySpot, exitSpot };
  }
}

/**
 * Run a deterministic historical simulation using real Deriv `ticks_history` data.
 * Never fabricates historical quotes: if ticks cannot be retrieved, returns an explicit error.
 */
async function runHistoricalBacktest({
  blocklyJson = null,
  blocklyXml = '',
  tickCount = 500,
  initialBalance = 1000,
  historicalTicks = null, // Optional injected ticks for unit tests
  pipSizeOverride = null,
} = {}) {
  const compiled = compileStrategy({ blocklyJson, blocklyXml });
  if (!compiled.valid) {
    return {
      success: false,
      errors: compiled.errors,
      unsupportedBlocks: compiled.unsupportedBlocks,
    };
  }

  const ir = compiled.ir;
  const tp = ir.tradeParams;
  const mm = ir.moneyManagement;
  const count = Math.max(50, Math.min(2000, Number(tickCount || 500)));

  let prices = [];
  let times = [];
  let pipSize = pipSizeOverride !== null ? Number(pipSizeOverride) : 2;
  let dataSource = 'Deriv API (ticks_history réel)';

  if (Array.isArray(historicalTicks) && historicalTicks.length >= 20) {
    prices = historicalTicks.map((t) => Number(typeof t === 'object' ? t.price : t));
    times = historicalTicks.map((t, idx) => (typeof t === 'object' && t.time ? t.time : Math.floor(Date.now() / 1000) - (historicalTicks.length - idx)));
    dataSource = 'Série historique fournie';
  } else {
    const ds = new DerivService({ token: '' });
    try {
      const res = await ds.getTicksHistoryRange(tp.symbol, { count, style: 'ticks' });
      prices = (res?.history?.prices || []).map(Number);
      times = (res?.history?.times || []).map(Number);
      if (res?.pip_size !== undefined) pipSize = Number(res.pip_size);
    } finally {
      ds.close();
    }
  }

  if (prices.length < 20) {
    throw new Error(`Données historiques Deriv indisponibles ou insuffisantes pour ${tp.symbol}.`);
  }

  const durationTicks = tp.durationUnit === 't'
    ? Math.max(1, Math.min(10, Number(tp.duration || 5)))
    : Math.max(5, Math.min(30, Number(tp.duration || 5)));

  const state = {
    variables: {},
    balance: Number(initialBalance || 1000),
    totalTrades: 0,
    wins: 0,
    losses: 0,
    totalProfit: 0,
    totalLoss: 0,
    netProfit: 0,
    peakProfit: 0,
    maxDrawdown: 0,
    consecutiveWins: 0,
    consecutiveLosses: 0,
    maxConsecutiveWins: 0,
    maxConsecutiveLosses: 0,
    lastTradeProfit: 0,
    lastTradeOutcome: null,
    currentStake: Number(mm.baseStake || tp.stake || 1),
    mmStep: 0,
    lastTick: prices[0],
    lastDigit: extractLastDigit(prices[0], pipSize),
    openContract: null,
  };

  const trades = [];
  const logs = [];
  const pushLog = (level, message, ts) => {
    if (logs.length < 250) logs.push({ level, message, ts });
  };

  const initRes = execStatements(ir.initialization, state);
  for (const n of initRes.notifications) pushLog(n.level, n.message, times[0]);
  state.currentStake = computeNextStake(mm, state, null);

  let stopReason = 'Fin de la fenêtre historique Deriv.';
  let i = 0;

  while (i + durationTicks < prices.length && trades.length < 500) {
    const riskStop = checkRiskStopConditions(mm, state);
    if (riskStop) {
      stopReason = riskStop;
      pushLog('warn', riskStop, times[i]);
      break;
    }

    state.lastTick = prices[i];
    state.lastDigit = extractLastDigit(prices[i], pipSize);

    const beforeRes = execStatements(ir.beforePurchase, state);
    for (const n of beforeRes.notifications) pushLog(n.level, n.message, times[i]);

    if (beforeRes.action !== 'purchase') {
      i += 1;
      continue;
    }

    const contractType = beforeRes.payload?.contractType || tp.contractType;
    const barrier = beforeRes.payload?.barrier ?? tp.barrier;
    const barrier2 = beforeRes.payload?.barrier2 ?? tp.barrier2;
    const stake = state.currentStake;

    if (stake > state.balance) {
      stopReason = `Solde simulé insuffisant ($${state.balance.toFixed(2)} < $${stake.toFixed(2)}).`;
      pushLog('warn', stopReason, times[i]);
      break;
    }

    const entrySpot = prices[i];
    const windowTicks = prices.slice(i + 1, i + 1 + durationTicks);
    const { won, exitSpot } = settleHistoricalContract(contractType, entrySpot, windowTicks, barrier, barrier2, pipSize);
    const payoutRatio = estimateSmartTraderPayoutRatio(contractType, barrier);
    const profit = won ? +(stake * payoutRatio).toFixed(2) : -stake;
    const outcome = won ? 'win' : 'loss';

    state.totalTrades += 1;
    state.lastTradeProfit = profit;
    state.lastTradeOutcome = outcome;
    state.netProfit = +(state.netProfit + profit).toFixed(2);
    state.balance = +(state.balance + profit).toFixed(2);

    if (won) {
      state.wins += 1;
      state.totalProfit = +(state.totalProfit + profit).toFixed(2);
      state.consecutiveWins += 1;
      state.consecutiveLosses = 0;
      if (state.consecutiveWins > state.maxConsecutiveWins) state.maxConsecutiveWins = state.consecutiveWins;
    } else {
      state.losses += 1;
      state.totalLoss = +(state.totalLoss + Math.abs(profit)).toFixed(2);
      state.consecutiveLosses += 1;
      state.consecutiveWins = 0;
      if (state.consecutiveLosses > state.maxConsecutiveLosses) state.maxConsecutiveLosses = state.consecutiveLosses;
    }

    if (state.netProfit > state.peakProfit) state.peakProfit = state.netProfit;
    const dd = state.peakProfit - state.netProfit;
    if (dd > state.maxDrawdown) state.maxDrawdown = dd;

    trades.push({
      index: trades.length + 1,
      time: times[i],
      symbol: tp.symbol,
      contractType,
      stake,
      entrySpot,
      exitSpot,
      profit,
      balanceAfter: state.balance,
      status: won ? 'won' : 'lost',
    });

    pushLog(
      'trade',
      `#${trades.length} ${contractType} (${tp.symbol}) | Mise $${stake.toFixed(2)} | ${entrySpot} → ${exitSpot} | ${won ? 'GAGNÉ' : 'PERDU'} (${profit >= 0 ? '+' : ''}$${profit.toFixed(2)})`,
      times[i]
    );

    state.currentStake = computeNextStake(mm, state, outcome);

    if (ir.afterPurchase?.length > 0) {
      const afterRes = execStatements(ir.afterPurchase, state);
      for (const n of afterRes.notifications) pushLog(n.level, n.message, times[i]);
      if (afterRes.action !== 'trade_again') {
        stopReason = 'Condition After Purchase : arrêt demandé par la stratégie.';
        break;
      }
    }

    i += durationTicks + 1;
  }

  return {
    success: true,
    mode: 'historical_simulation',
    dataSource,
    symbol: tp.symbol,
    ticksAnalyzed: prices.length,
    disclaimer: 'Simulation historique basée sur les ticks passés Deriv. Les résultats passés ne garantissent jamais les performances futures.',
    warnings: compiled.warnings,
    stopReason,
    summary: {
      initialBalance: Number(initialBalance || 1000),
      finalBalance: state.balance,
      totalTrades: state.totalTrades,
      winningTrades: state.wins,
      losingTrades: state.losses,
      winRate: state.totalTrades > 0 ? +((state.wins / state.totalTrades) * 100).toFixed(2) : 0,
      totalProfit: +state.totalProfit.toFixed(2),
      totalLoss: +state.totalLoss.toFixed(2),
      netProfit: +state.netProfit.toFixed(2),
      maxDrawdown: +state.maxDrawdown.toFixed(2),
      maxConsecutiveWins: state.maxConsecutiveWins,
      maxConsecutiveLosses: state.maxConsecutiveLosses,
    },
    trades,
    logs,
  };
}

module.exports = { runHistoricalBacktest, estimateSmartTraderPayoutRatio, settleHistoricalContract };
