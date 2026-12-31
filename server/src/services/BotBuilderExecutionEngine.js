'use strict';
const DerivService = require('./DerivService');
const DerivAccount = require('../models/DerivAccount');
const UserStrategy = require('../models/UserStrategy');
const BotExecutionSession = require('../models/BotExecutionSession');
const BotTransaction = require('../models/BotTransaction');
const BotPerformance = require('../models/BotPerformance');
const BotExecutionLog = require('../models/BotExecutionLog');
const { compileStrategy } = require('./BotStrategyCompiler');

const MAX_LOOP_ITERATIONS = 500;

function extractLastDigit(quote, pipSize = 2) {
  const num = Number(quote);
  if (!Number.isFinite(num)) return 0;
  const fixed = num.toFixed(Math.max(0, Math.min(8, pipSize)));
  const lastChar = fixed[fixed.length - 1];
  const d = parseInt(lastChar, 10);
  return Number.isFinite(d) ? d : 0;
}

/**
 * Shared Money Management calculator (used by BOTH Live Execution and Historical Backtester).
 */
function computeNextStake(mm, state, lastOutcome) {
  const minStake = Math.max(0.35, Number(mm.minStake || 0.35));
  const maxStake = Math.max(minStake, Number(mm.maxStake || 100));
  const baseStake = Math.max(minStake, Math.min(maxStake, Number(mm.baseStake || 1)));

  let next = baseStake;
  const mode = mm.mode || 'fixed';

  if (mode === 'fixed') {
    next = baseStake;
  } else if (mode === 'percentage') {
    const pct = Math.max(0.1, Math.min(50, Number(mm.percentOfBalance || 2)));
    next = (Math.max(0, Number(state.balance || 0)) * pct) / 100;
  } else if (mode === 'martingale') {
    const mult = Math.max(1.1, Number(mm.multiplier || 2));
    const maxSteps = Math.max(1, Number(mm.maxSteps || 4));
    if (lastOutcome === 'loss') {
      state.mmStep = Math.min(maxSteps, (state.mmStep || 0) + 1);
      next = baseStake * Math.pow(mult, state.mmStep);
    } else if (lastOutcome === 'win') {
      state.mmStep = 0;
      next = baseStake;
    } else {
      next = baseStake;
    }
  } else if (mode === 'reverse_martingale' || mode === 'anti_martingale') {
    const mult = Math.max(1.1, Number(mm.multiplier || (mode === 'anti_martingale' ? 1.5 : 2)));
    const maxSteps = Math.max(1, Number(mm.maxSteps || 3));
    if (lastOutcome === 'win') {
      state.mmStep = Math.min(maxSteps, (state.mmStep || 0) + 1);
      next = baseStake * Math.pow(mult, state.mmStep);
    } else {
      state.mmStep = 0;
      next = baseStake;
    }
  } else if (mode === 'dalembert') {
    const unit = Math.max(0.1, Number(mm.unitStep || 0.5));
    if (lastOutcome === 'loss') {
      state.mmStep = (state.mmStep || 0) + 1;
    } else if (lastOutcome === 'win') {
      state.mmStep = Math.max(0, (state.mmStep || 0) - 1);
    }
    next = baseStake + (state.mmStep || 0) * unit;
  } else if (mode === 'custom') {
    const prog = Array.isArray(mm.customProgression) && mm.customProgression.length ? mm.customProgression : [baseStake];
    if (lastOutcome === 'loss') {
      state.mmStep = Math.min(prog.length - 1, (state.mmStep || 0) + 1);
    } else if (lastOutcome === 'win') {
      state.mmStep = 0;
    }
    next = Number(prog[state.mmStep || 0] || baseStake);
  }

  return +Math.max(minStake, Math.min(maxStake, Number(next || baseStake))).toFixed(2);
}

/**
 * Checks all configured stop/risk guardrails. Returns string reason or null.
 */
function checkRiskStopConditions(mm, state) {
  if (mm.dailyProfitTarget > 0 && state.netProfit >= mm.dailyProfitTarget) {
    return `Objectif de profit journalier atteint (+$${state.netProfit.toFixed(2)} >= $${mm.dailyProfitTarget}).`;
  }
  if (mm.maxDailyLoss > 0 && state.netProfit <= -Math.abs(mm.maxDailyLoss)) {
    return `Limite de perte journalière atteinte ($${state.netProfit.toFixed(2)} <= -$${mm.maxDailyLoss}).`;
  }
  if (mm.maxConsecutiveLosses > 0 && state.consecutiveLosses >= mm.maxConsecutiveLosses) {
    return `Maximum de pertes consécutives atteint (${state.consecutiveLosses}/${mm.maxConsecutiveLosses}).`;
  }
  if (mm.maxConsecutiveWins > 0 && state.consecutiveWins >= mm.maxConsecutiveWins) {
    return `Maximum de gains consécutifs atteint (${state.consecutiveWins}/${mm.maxConsecutiveWins}).`;
  }
  if (mm.stopAtBalance > 0 && state.balance > 0 && state.balance >= mm.stopAtBalance && state.totalTrades > 0) {
    return `Solde cible atteint ($${state.balance.toFixed(2)} >= $${mm.stopAtBalance}).`;
  }
  if (mm.maxTradesPerSession > 0 && state.totalTrades >= mm.maxTradesPerSession) {
    return `Limite de trades de la session atteinte (${state.totalTrades}/${mm.maxTradesPerSession}).`;
  }
  return null;
}

/**
 * Controlled IR Expression Evaluator (ZERO eval / ZERO Function constructor).
 */
function evalExpr(expr, state) {
  if (!expr || typeof expr !== 'object') return null;
  switch (expr.op) {
    case 'const':
      return expr.value;
    case 'var_get':
      return Object.prototype.hasOwnProperty.call(state.variables, expr.name) ? state.variables[expr.name] : 0;
    case 'not':
      return !evalExpr(expr.value, state);
    case 'ternary':
      return evalExpr(expr.cond, state) ? evalExpr(expr.thenVal, state) : evalExpr(expr.elseVal, state);
    case 'compare': {
      const a = evalExpr(expr.a, state);
      const b = evalExpr(expr.b, state);
      const na = Number(a);
      const nb = Number(b);
      const bothNum = a !== null && b !== null && a !== '' && b !== '' && Number.isFinite(na) && Number.isFinite(nb);
      switch (expr.operator) {
        case 'EQ':  return bothNum ? na === nb : a === b;
        case 'NEQ': return bothNum ? na !== nb : a !== b;
        case 'LT':  return na < nb;
        case 'LTE': return na <= nb;
        case 'GT':  return na > nb;
        case 'GTE': return na >= nb;
        default:    return false;
      }
    }
    case 'logic': {
      const a = Boolean(evalExpr(expr.a, state));
      if (expr.operator === 'AND') return a && Boolean(evalExpr(expr.b, state));
      return a || Boolean(evalExpr(expr.b, state));
    }
    case 'math': {
      const a = Number(evalExpr(expr.a, state) || 0);
      const b = Number(evalExpr(expr.b, state) || 0);
      switch (expr.operator) {
        case 'ADD':      return a + b;
        case 'MINUS':    return a - b;
        case 'MULTIPLY': return a * b;
        case 'DIVIDE':   return b === 0 ? 0 : a / b;
        case 'POWER':    return Math.pow(a, b);
        case 'MOD':      return b === 0 ? 0 : a % b;
        default:         return 0;
      }
    }
    case 'percentage': {
      const pct = Number(evalExpr(expr.percent, state) || 0);
      const of = Number(evalExpr(expr.of, state) || 0);
      return (pct * of) / 100;
    }
    case 'math_single': {
      const v = Number(evalExpr(expr.value, state) || 0);
      switch (expr.operator) {
        case 'ABS':  return Math.abs(v);
        case 'NEG':  return -v;
        case 'ROOT': return v < 0 ? 0 : Math.sqrt(v);
        case 'LN':   return v <= 0 ? 0 : Math.log(v);
        case 'LOG10':return v <= 0 ? 0 : Math.log10(v);
        default:     return v;
      }
    }
    case 'math_round': {
      const v = Number(evalExpr(expr.value, state) || 0);
      if (expr.operator === 'ROUNDUP') return Math.ceil(v);
      if (expr.operator === 'ROUNDDOWN') return Math.floor(v);
      return Math.round(v);
    }
    case 'random_int': {
      const lo = Math.ceil(Number(evalExpr(expr.from, state) || 0));
      const hi = Math.floor(Number(evalExpr(expr.to, state) || 10));
      const min = Math.min(lo, hi);
      const max = Math.max(lo, hi);
      return Math.floor(Math.random() * (max - min + 1)) + min;
    }
    case 'random_float':
      return Math.random();
    case 'min_max': {
      const a = Number(evalExpr(expr.a, state) || 0);
      const b = Number(evalExpr(expr.b, state) || 0);
      return expr.mode === 'MAX' ? Math.max(a, b) : Math.min(a, b);
    }
    case 'constrain': {
      const v = Number(evalExpr(expr.value, state) || 0);
      const lo = Number(evalExpr(expr.low, state) || 0);
      const hi = Number(evalExpr(expr.high, state) || 100);
      return Math.max(lo, Math.min(hi, v));
    }
    case 'check_result':
      return state.lastTradeOutcome === (expr.expected === 'loss' ? 'loss' : 'win');
    case 'metric':
      switch (expr.metric) {
        case 'last_profit':        return state.lastTradeProfit;
        case 'last_loss':          return state.lastTradeProfit < 0 ? Math.abs(state.lastTradeProfit) : 0;
        case 'contract_status':    return state.openContract ? 'open' : (state.lastTradeOutcome || 'none');
        case 'balance':            return state.balance;
        case 'total_profit':       return state.totalProfit;
        case 'total_loss':         return state.totalLoss;
        case 'win_count':          return state.wins;
        case 'loss_count':         return state.losses;
        case 'win_rate':           return state.totalTrades > 0 ? +((state.wins / state.totalTrades) * 100).toFixed(2) : 0;
        case 'consecutive_wins':   return state.consecutiveWins;
        case 'consecutive_losses': return state.consecutiveLosses;
        case 'total_trades':       return state.totalTrades;
        case 'last_tick':          return state.lastTick;
        case 'last_digit':         return state.lastDigit;
        case 'is_valid_to_sell':   return Boolean(state.openContract?.isValidToSell);
        case 'open_profit':        return Number(state.openContract?.profit || 0);
        default:                   return 0;
      }
    default:
      return null;
  }
}

/**
 * Controlled IR Statement Executor with strict loop-step limit.
 * Returns { action: null | 'purchase' | 'sell' | 'trade_again' | 'break' | 'continue', payload, notifications }
 */
function execStatements(statements, state, budget = { steps: 0 }) {
  const notifications = [];
  let stopSellingTriggered = false;

  for (const stmt of statements || []) {
    budget.steps += 1;
    if (budget.steps > MAX_LOOP_ITERATIONS) {
      notifications.push({ level: 'warn', message: 'Protection anti-boucle infinie déclenchée (limite de 500 opérations/tick atteinte).' });
      return { action: 'break', notifications };
    }

    switch (stmt.type) {
      case 'var_set':
        state.variables[stmt.name] = evalExpr(stmt.value, state);
        break;
      case 'var_change': {
        const cur = Number(state.variables[stmt.name] || 0);
        const d = Number(evalExpr(stmt.delta, state) || 0);
        state.variables[stmt.name] = cur + d;
        break;
      }
      case 'notify': {
        const msg = evalExpr(stmt.message, state);
        notifications.push({ level: stmt.level || 'info', message: String(msg ?? '') });
        break;
      }
      case 'purchase':
        return {
          action: 'purchase',
          payload: {
            contractType: stmt.contractType,
            barrier: stmt.barrier,
            barrier2: stmt.barrier2,
          },
          notifications,
        };
      case 'sell':
        if (!stopSellingTriggered) return { action: 'sell', notifications };
        break;
      case 'sell_if_profit': {
        const target = Number(evalExpr(stmt.amount, state) ?? stmt.fallbackAmount ?? 0);
        if (!stopSellingTriggered && state.openContract?.isValidToSell && Number(state.openContract.profit || 0) >= target) {
          return { action: 'sell', payload: { reason: `Profit >= ${target}` }, notifications };
        }
        break;
      }
      case 'sell_if_loss': {
        const limit = Math.abs(Number(evalExpr(stmt.amount, state) ?? stmt.fallbackAmount ?? 0));
        if (!stopSellingTriggered && state.openContract?.isValidToSell && Number(state.openContract.profit || 0) <= -limit) {
          return { action: 'sell', payload: { reason: `Perte >= ${limit}` }, notifications };
        }
        break;
      }
      case 'sell_if_condition': {
        if (!stopSellingTriggered && state.openContract?.isValidToSell && Boolean(evalExpr(stmt.cond, state))) {
          return { action: 'sell', payload: { reason: 'Condition personnalisée satisfaite' }, notifications };
        }
        break;
      }
      case 'stop_selling_if': {
        if (Boolean(evalExpr(stmt.cond, state))) {
          stopSellingTriggered = true;
        }
        break;
      }
      case 'trade_again':
        return { action: 'trade_again', notifications };
      case 'loop_flow':
        return { action: stmt.flow === 'CONTINUE' ? 'continue' : 'break', notifications };
      case 'if': {
        let matched = false;
        for (const br of stmt.branches || []) {
          if (Boolean(evalExpr(br.cond, state))) {
            matched = true;
            const res = execStatements(br.body, state, budget);
            notifications.push(...res.notifications);
            if (res.action) return { ...res, notifications };
            break;
          }
        }
        if (!matched && stmt.elseBody?.length) {
          const res = execStatements(stmt.elseBody, state, budget);
          notifications.push(...res.notifications);
          if (res.action) return { ...res, notifications };
        }
        break;
      }
      case 'repeat': {
        const times = Math.max(0, Math.min(50, Math.floor(Number(evalExpr(stmt.times, state) || 0))));
        for (let k = 0; k < times; k++) {
          const res = execStatements(stmt.body, state, budget);
          notifications.push(...res.notifications);
          if (res.action === 'break') break;
          if (res.action === 'continue') continue;
          if (res.action) return { ...res, notifications };
        }
        break;
      }
      case 'while_until': {
        let iter = 0;
        while (iter < 50 && budget.steps <= MAX_LOOP_ITERATIONS) {
          const cond = Boolean(evalExpr(stmt.cond, state));
          const shouldRun = stmt.mode === 'UNTIL' ? !cond : cond;
          if (!shouldRun) break;
          iter += 1;
          const res = execStatements(stmt.body, state, budget);
          notifications.push(...res.notifications);
          if (res.action === 'break') break;
          if (res.action === 'continue') continue;
          if (res.action) return { ...res, notifications };
        }
        break;
      }
      case 'for': {
        const from = Number(evalExpr(stmt.from, state) || 1);
        const to = Number(evalExpr(stmt.to, state) || 1);
        const step = Math.abs(Number(evalExpr(stmt.by, state) || 1)) || 1;
        const dir = from <= to ? 1 : -1;
        let iter = 0;
        for (let v = from; dir > 0 ? v <= to : v >= to; v += dir * step) {
          if (++iter > 50 || budget.steps > MAX_LOOP_ITERATIONS) break;
          state.variables[stmt.varName] = v;
          const res = execStatements(stmt.body, state, budget);
          notifications.push(...res.notifications);
          if (res.action === 'break') break;
          if (res.action === 'continue') continue;
          if (res.action) return { ...res, notifications };
        }
        break;
      }
      default:
        break;
    }
  }

  return { action: null, notifications };
}

/**
 * Isolated per-robot execution runtime (1 session = 1 isolated state, variables, lock, and Deriv WS).
 */
class IsolatedBotRuntime {
  constructor({ sessionDoc, strategyDoc, ir, derivAccount, derivServiceFactory }) {
    this.sessionId = String(sessionDoc._id);
    this.userId = String(sessionDoc.user);
    this.strategyId = String(strategyDoc._id);
    this.mode = sessionDoc.mode; // 'demo' | 'real' (NEVER auto-switched)
    this.ir = ir;
    this.derivAccount = derivAccount;
    this.derivServiceFactory = derivServiceFactory;

    this.stopping = false;
    this.purchaseLock = false; // Prevents duplicate purchases from repeated WS ticks
    this.inFlightContractId = null;
    this.timer = null;
    this.ds = null;
    this.pipSize = 2;

    this.state = {
      variables: {},
      balance: Number(sessionDoc.startBalance || derivAccount.balance || 0),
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
      lastTradeProfit: 0,
      lastTradeOutcome: null,
      currentStake: Number(ir.moneyManagement?.baseStake || ir.tradeParams?.stake || 1),
      mmStep: 0,
      lastTick: 0,
      lastDigit: 0,
      openContract: null,
    };
  }

  async log(level, message, metadata = null) {
    try {
      await BotExecutionLog.create({
        user: this.userId,
        strategy: this.strategyId,
        session: this.sessionId,
        level,
        message,
        metadata,
      });
    } catch (_) {}
  }

  async syncSessionState(extra = {}) {
    try {
      await BotExecutionSession.findByIdAndUpdate(this.sessionId, {
        currentBalance: this.state.balance,
        openContract: this.state.openContract,
        stats: {
          totalTrades: this.state.totalTrades,
          wins: this.state.wins,
          losses: this.state.losses,
          totalProfit: +this.state.totalProfit.toFixed(2),
          totalLoss: +this.state.totalLoss.toFixed(2),
          netProfit: +this.state.netProfit.toFixed(2),
          winRate: this.state.totalTrades > 0 ? +((this.state.wins / this.state.totalTrades) * 100).toFixed(2) : 0,
          currentStake: this.state.currentStake,
          consecutiveWins: this.state.consecutiveWins,
          consecutiveLosses: this.state.consecutiveLosses,
          maxDrawdown: +this.state.maxDrawdown.toFixed(2),
          peakProfit: +this.state.peakProfit.toFixed(2),
        },
        ...extra,
      });
    } catch (_) {}
  }

  async start() {
    this.ds = this.derivServiceFactory
      ? this.derivServiceFactory(this.derivAccount)
      : new DerivService({
          token: this.derivAccount.getToken(),
          refreshToken: this.derivAccount.getRefreshToken ? this.derivAccount.getRefreshToken() : '',
          loginId: this.derivAccount.loginId,
          persistent: true,
        });

    // Run initialization statements once
    const initRes = execStatements(this.ir.initialization, this.state);
    for (const n of initRes.notifications) await this.log(n.level, n.message);

    this.state.currentStake = computeNextStake(this.ir.moneyManagement, this.state, null);
    await this.log(
      'info',
      `Session démarrée en mode ${this.mode.toUpperCase()} sur ${this.ir.tradeParams.symbol} (mise initiale: ${this.state.currentStake} ${this.ir.tradeParams.currency}).`
    );
    await this.syncSessionState();

    // Controlled poll loop (2.2s tick evaluation & open-contract monitoring)
    const loop = async () => {
      if (this.stopping) return;
      try {
        await this.step();
      } catch (err) {
        await this.log('error', `Erreur moteur : ${err.message}`);
        await BotExecutionSession.findByIdAndUpdate(this.sessionId, { lastError: err.message }).catch(() => {});
      }
      if (!this.stopping) {
        this.timer = setTimeout(loop, 2200);
      }
    };
    this.timer = setTimeout(loop, 400);
  }

  async step() {
    if (this.stopping) return;
    const tp = this.ir.tradeParams;
    const mm = this.ir.moneyManagement;

    // 1. If a contract is open, monitor it and evaluate During Purchase (early sell)
    if (this.inFlightContractId) {
      const poc = await this.ds.getContractStatus(this.inFlightContractId);
      if (!poc) return;

      const profit = Number(poc.profit || 0);
      const isValidToSell = Number(poc.is_valid_to_sell) === 1;
      const isSold = Number(poc.is_sold) === 1 || Number(poc.is_expired) === 1 || ['won', 'lost', 'sold'].includes(poc.status);

      this.state.openContract = {
        contractId: String(this.inFlightContractId),
        symbol: tp.symbol,
        contractType: poc.contract_type || tp.contractType,
        buyPrice: Number(poc.buy_price || this.state.currentStake),
        payout: Number(poc.payout || 0),
        currentSpot: poc.current_spot ?? null,
        profit,
        isValidToSell,
        status: poc.status || 'open',
      };

      if (!isSold && !this.stopping && this.ir.duringPurchase?.length > 0) {
        const duringRes = execStatements(this.ir.duringPurchase, this.state);
        for (const n of duringRes.notifications) await this.log(n.level, n.message);
        if (duringRes.action === 'sell') {
          if (isValidToSell) {
            try {
              const sold = await this.ds.sellContract(this.inFlightContractId, 0);
              await this.log('trade', `Vente anticipée exécutée sur #${this.inFlightContractId} (prix: ${sold?.sold_for ?? 'marché'}).`);
            } catch (sellErr) {
              await this.log('warn', `Vente anticipée refusée par Deriv : ${sellErr.message}`);
            }
          } else {
            await this.log('warn', 'Vente anticipée ignorée : non supportée pour ce contrat par Deriv.');
          }
        }
      }

      if (isSold) {
        await this._settleContract(poc);
      } else {
        await this.syncSessionState();
      }
      return;
    }

    // 2. Prevent duplicate purchases while a buy is in flight or stopping
    if (this.purchaseLock || this.stopping) return;

    // 3. Check risk stop conditions before new purchase
    const stopReason = checkRiskStopConditions(mm, this.state);
    if (stopReason) {
      await this.stop(stopReason, false);
      return;
    }

    // 4. Fetch latest tick & last digit for Before Purchase conditions
    const hist = await this.ds.getTicksHistoryRange(tp.symbol, { count: 20, style: 'ticks' });
    const prices = hist?.history?.prices || [];
    if (hist?.pip_size !== undefined) this.pipSize = Number(hist.pip_size);
    if (prices.length > 0) {
      const last = Number(prices[prices.length - 1]);
      this.state.lastTick = last;
      this.state.lastDigit = extractLastDigit(last, this.pipSize);
    }

    // 5. Evaluate Before Purchase branch
    const beforeRes = execStatements(this.ir.beforePurchase, this.state);
    for (const n of beforeRes.notifications) await this.log(n.level, n.message);

    if (beforeRes.action === 'purchase' && !this.stopping && !this.purchaseLock) {
      this.purchaseLock = true;
      try {
        const contractType = beforeRes.payload?.contractType || tp.contractType;
        const barrier = beforeRes.payload?.barrier ?? tp.barrier;
        const barrier2 = beforeRes.payload?.barrier2 ?? tp.barrier2;
        const stake = this.state.currentStake;

        if (this.state.balance > 0 && stake > this.state.balance) {
          await this.stop(`Solde insuffisant (${this.state.balance.toFixed(2)}) pour la mise requise (${stake.toFixed(2)}).`, false);
          return;
        }

        const proposal = await this.ds.getProposal({
          symbol: tp.symbol,
          contractType,
          amount: stake,
          duration: tp.duration,
          durationUnit: tp.durationUnit,
          barrier,
          barrier2,
          currency: tp.currency || this.derivAccount.currency || 'USD',
        });

        if (this.stopping) return;

        const buyRes = await this.ds.buyContract(proposal.id, proposal.ask_price);
        this.inFlightContractId = String(buyRes.contract_id);
        this.state.openContract = {
          contractId: this.inFlightContractId,
          symbol: tp.symbol,
          contractType,
          buyPrice: Number(buyRes.buy_price || stake),
          payout: Number(proposal.payout || 0),
          profit: 0,
          isValidToSell: false,
          status: 'open',
        };

        await BotTransaction.create({
          user: this.userId,
          strategy: this.strategyId,
          session: this.sessionId,
          derivAccount: this.derivAccount._id,
          mode: this.mode,
          contractId: this.inFlightContractId,
          proposalId: String(proposal.id || ''),
          symbol: tp.symbol,
          contractType,
          duration: tp.duration,
          durationUnit: tp.durationUnit,
          barrier: String(barrier || ''),
          barrier2: String(barrier2 || ''),
          buyPrice: Number(buyRes.buy_price || stake),
          payout: Number(proposal.payout || 0),
          status: 'open',
        });

        await this.log(
          'trade',
          `Achat ${contractType} sur ${tp.symbol} | Mise: ${Number(buyRes.buy_price || stake).toFixed(2)} | Payout: ${Number(proposal.payout || 0).toFixed(2)} (#${this.inFlightContractId})`
        );
        await this.syncSessionState();
      } finally {
        // Release purchaseLock only if buy failed before opening a contract; otherwise released at settlement
        if (!this.inFlightContractId) this.purchaseLock = false;
      }
    }
  }

  async _settleContract(poc) {
    const cid = String(this.inFlightContractId);
    const profit = Number(poc.profit || 0);
    const isWin = poc.status === 'won' || profit > 0;
    const outcome = isWin ? 'win' : 'loss';

    this.state.totalTrades += 1;
    this.state.lastTradeProfit = profit;
    this.state.lastTradeOutcome = outcome;
    this.state.netProfit = +(this.state.netProfit + profit).toFixed(2);
    if (isWin) {
      this.state.wins += 1;
      this.state.totalProfit = +(this.state.totalProfit + Math.abs(profit)).toFixed(2);
      this.state.consecutiveWins += 1;
      this.state.consecutiveLosses = 0;
    } else {
      this.state.losses += 1;
      this.state.totalLoss = +(this.state.totalLoss + Math.abs(profit)).toFixed(2);
      this.state.consecutiveLosses += 1;
      this.state.consecutiveWins = 0;
    }
    if (this.state.netProfit > this.state.peakProfit) this.state.peakProfit = this.state.netProfit;
    const dd = this.state.peakProfit - this.state.netProfit;
    if (dd > this.state.maxDrawdown) this.state.maxDrawdown = dd;

    this.state.balance = +(this.state.balance + profit).toFixed(2);
    this.state.openContract = null;
    this.inFlightContractId = null;

    await BotTransaction.findOneAndUpdate(
      { session: this.sessionId, contractId: cid },
      {
        sellPrice: Number(poc.sell_price || 0),
        profit,
        isSoldEarly: poc.status === 'sold',
        entrySpot: poc.entry_spot ?? null,
        exitSpot: poc.exit_tick ?? poc.exit_spot ?? null,
        status: isWin ? 'won' : 'lost',
        closedAt: new Date(),
      }
    ).catch(() => {});

    // Update aggregate BotPerformance
    try {
      const perf = await BotPerformance.findOneAndUpdate(
        { user: this.userId, strategy: this.strategyId, mode: this.mode },
        {
          $inc: {
            totalTrades: 1,
            winningTrades: isWin ? 1 : 0,
            losingTrades: isWin ? 0 : 1,
            totalProfit: isWin ? Math.abs(profit) : 0,
            totalLoss: isWin ? 0 : Math.abs(profit),
            netProfit: profit,
          },
          $set: { lastTradeAt: new Date() },
        },
        { upsert: true, new: true }
      );
      if (perf) {
        perf.winRate = perf.totalTrades > 0 ? +((perf.winningTrades / perf.totalTrades) * 100).toFixed(2) : 0;
        perf.maxDrawdown = Math.max(perf.maxDrawdown || 0, this.state.maxDrawdown);
        perf.maxConsecutiveWins = Math.max(perf.maxConsecutiveWins || 0, this.state.consecutiveWins);
        perf.maxConsecutiveLosses = Math.max(perf.maxConsecutiveLosses || 0, this.state.consecutiveLosses);
        await perf.save();
      }
    } catch (_) {}

    await this.log(
      'trade',
      `Contrat #${cid} clôturé (${isWin ? 'GAGNÉ' : 'PERDU'}) | Profit: ${profit >= 0 ? '+' : ''}$${profit.toFixed(2)} | Net: ${this.state.netProfit >= 0 ? '+' : ''}$${this.state.netProfit.toFixed(2)}`
    );

    // Recompute next stake via Money Management
    this.state.currentStake = computeNextStake(this.ir.moneyManagement, this.state, outcome);

    // Evaluate After Purchase branch
    let shouldContinue = true;
    if (this.ir.afterPurchase?.length > 0) {
      const afterRes = execStatements(this.ir.afterPurchase, this.state);
      for (const n of afterRes.notifications) await this.log(n.level, n.message);
      shouldContinue = afterRes.action === 'trade_again';
    }

    const stopReason = checkRiskStopConditions(this.ir.moneyManagement, this.state);
    this.purchaseLock = false;

    if (stopReason) {
      await this.stop(stopReason, false);
    } else if (!shouldContinue) {
      await this.stop('Séquence terminée selon les conditions After Purchase.', false);
    } else {
      await this.syncSessionState();
    }
  }

  async stop(reason = 'Arrêt demandé par l\'utilisateur.', emergency = false) {
    if (this.stopping) return;
    this.stopping = true;
    this.purchaseLock = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    // Safely attempt early sell if emergency stop and open contract supports early sell
    if (emergency && this.inFlightContractId && this.ds && this.state.openContract?.isValidToSell) {
      try {
        await this.ds.sellContract(this.inFlightContractId, 0);
        await this.log('warn', `STOP D'URGENCE : vente anticipée demandée sur le contrat ouvert #${this.inFlightContractId}.`);
      } catch (_) {}
    }

    if (this.ds) {
      try { this.ds.close(); } catch (_) {}
      this.ds = null;
    }

    await this.log(emergency ? 'warn' : 'info', `${emergency ? '[EMERGENCY STOP] ' : ''}${reason}`);
    await this.syncSessionState({
      status: 'stopped',
      stopReason: reason,
      stoppedAt: new Date(),
      ...(emergency ? { emergencyStoppedAt: new Date() } : {}),
    });
    await UserStrategy.findByIdAndUpdate(this.strategyId, { status: 'stopped' }).catch(() => {});
  }
}

class BotBuilderExecutionEngine {
  constructor() {
    this.runtimes = new Map(); // sessionId -> IsolatedBotRuntime
  }

  getActiveSessionIds() {
    return Array.from(this.runtimes.keys());
  }

  async startSession({
    userId,
    strategyDoc,
    derivAccountId,
    mode = 'demo',
    realModeConfirmed = false,
    riskOverrides = {},
    derivServiceFactory = null,
  }) {
    const cleanMode = mode === 'real' ? 'real' : 'demo';

    // 1. Verify Deriv account belongs to user and matches Demo/Real mode strictly
    const acc = await DerivAccount.findOne({ _id: derivAccountId, user: userId }).select('+tokenEnc +refreshTokenEnc');
    if (!acc) throw new Error('Compte Deriv introuvable ou non autorisé.');
    if (cleanMode === 'demo' && !acc.isDemo) {
      throw new Error('Le mode Démo exige un compte Deriv Démo (virtuel).');
    }
    if (cleanMode === 'real' && acc.isDemo) {
      throw new Error('Le mode Réel exige un compte Deriv Réel autorisé. Aucune bascule automatique n\'est permise.');
    }
    if (cleanMode === 'real' && realModeConfirmed !== true) {
      throw new Error('Autorisation explicite de risque requise avant de démarrer un robot en Mode Réel.');
    }

    // 2. Compile & strictly validate strategy
    const compiled = compileStrategy({
      blocklyJson: strategyDoc.blocklyJson,
      blocklyXml: strategyDoc.blocklyXml,
    });
    if (!compiled.valid) {
      throw new Error(`Stratégie invalide : ${compiled.errors.join(' ')}`);
    }

    // Apply user session risk overrides if provided
    const ir = JSON.parse(JSON.stringify(compiled.ir));
    if (riskOverrides && typeof riskOverrides === 'object') {
      for (const k of ['minStake', 'maxStake', 'maxDailyLoss', 'dailyProfitTarget', 'maxConsecutiveLosses', 'maxConsecutiveWins', 'stopAtBalance', 'maxTradesPerSession']) {
        if (riskOverrides[k] !== undefined && Number.isFinite(Number(riskOverrides[k]))) {
          ir.moneyManagement[k] = Number(riskOverrides[k]);
        }
      }
    }

    // 3. Verify live Deriv connection & balance before starting
    let liveBalance = Number(acc.balance || 0);
    const checkDs = derivServiceFactory
      ? derivServiceFactory(acc)
      : new DerivService({
          token: acc.getToken(),
          refreshToken: acc.getRefreshToken ? acc.getRefreshToken() : '',
          loginId: acc.loginId,
        });
    try {
      const authInfo = await checkDs.authorize();
      if (authInfo?.balance !== undefined) liveBalance = Number(authInfo.balance);
      if (liveBalance < Number(ir.tradeParams.stake || 0.35)) {
        throw new Error(`Solde disponible insuffisant (${liveBalance.toFixed(2)} ${acc.currency}) pour la mise de ${ir.tradeParams.stake}.`);
      }
    } finally {
      try { checkDs.close(); } catch (_) {}
    }

    // 4. Create isolated execution session document
    const sessionDoc = await BotExecutionSession.create({
      user: userId,
      strategy: strategyDoc._id,
      strategyName: strategyDoc.name,
      derivAccount: acc._id,
      loginId: acc.loginId,
      currency: acc.currency || ir.tradeParams.currency || 'USD',
      mode: cleanMode,
      symbol: ir.tradeParams.symbol,
      contractType: ir.tradeParams.contractType,
      status: 'running',
      startBalance: liveBalance,
      currentBalance: liveBalance,
      realModeConfirmed: cleanMode === 'real' ? true : false,
      stats: { currentStake: Number(ir.moneyManagement.baseStake || ir.tradeParams.stake || 1) },
    });

    await UserStrategy.findByIdAndUpdate(strategyDoc._id, { status: 'running', mode: cleanMode }).catch(() => {});

    const runtime = new IsolatedBotRuntime({
      sessionDoc,
      strategyDoc,
      ir,
      derivAccount: acc,
      derivServiceFactory,
    });
    this.runtimes.set(String(sessionDoc._id), runtime);
    await runtime.start();

    return sessionDoc;
  }

  async stopSession(sessionId, userId, { emergency = false, reason = '' } = {}) {
    const session = await BotExecutionSession.findOne({ _id: sessionId, user: userId });
    if (!session) throw new Error('Session introuvable ou accès refusé.');

    const rt = this.runtimes.get(String(session._id));
    if (rt) {
      await rt.stop(reason || (emergency ? 'Arrêt d\'urgence déclenché par l\'utilisateur.' : 'Robot arrêté par l\'utilisateur.'), emergency);
      this.runtimes.delete(String(session._id));
    } else {
      session.status = 'stopped';
      session.stopReason = reason || 'Session arrêtée.';
      session.stoppedAt = new Date();
      if (emergency) session.emergencyStoppedAt = new Date();
      await session.save();
      await UserStrategy.findByIdAndUpdate(session.strategy, { status: 'stopped' }).catch(() => {});
    }
    return BotExecutionSession.findById(session._id).lean();
  }
}

const engine = new BotBuilderExecutionEngine();

module.exports = engine;
module.exports.IsolatedBotRuntime = IsolatedBotRuntime;
module.exports.computeNextStake = computeNextStake;
module.exports.checkRiskStopConditions = checkRiskStopConditions;
module.exports.evalExpr = evalExpr;
module.exports.execStatements = execStatements;
module.exports.extractLastDigit = extractLastDigit;
