// Runtime Interpreter executing the user's connected Blockly AST blocks

const CONTROL_SIGNAL = Symbol('CONTROL_SIGNAL')

function isPrime(n) {
  if (!Number.isInteger(n) || n < 2) return false
  for (let i = 2; i * i <= n; i++) {
    if (n % i === 0) return false
  }
  return true
}

function getLastDigit(val) {
  const s = Number(val).toFixed(3).replace('.', '')
  return parseInt(s.charAt(s.length - 1), 10) || 0
}

function buildCandlesFromTicks(ticks, bucketSize = 4) {
  const arr = Array.isArray(ticks) && ticks.length > 0 ? ticks.map(Number) : [1000, 1000.2, 1000.1, 1000.4]
  const size = Math.max(2, bucketSize)
  const candles = []
  for (let i = 0; i < arr.length; i += size) {
    const slice = arr.slice(i, i + size)
    if (slice.length === 0) continue
    candles.push({
      open: slice[0],
      high: Math.max(...slice),
      low: Math.min(...slice),
      close: slice[slice.length - 1],
      epoch: Math.floor(Date.now() / 1000) - (arr.length - i),
    })
  }
  return candles.length > 0 ? candles : [{ open: 1000, high: 1000.5, low: 999.8, close: 1000.3, epoch: Math.floor(Date.now() / 1000) }]
}

function detectPatternsOnCandles(target) {
  const list = Array.isArray(target) ? target : target ? [target] : []
  if (list.length === 0) return { signal: 0, patterns: [], primary: 'None' }
  const curr = list[list.length - 1]
  const prev = list.length >= 2 ? list[list.length - 2] : null
  const range = Math.max(1e-9, curr.high - curr.low)
  const body = Math.abs(curr.close - curr.open)
  const bodyPct = (body / range) * 100
  const upperShadow = curr.high - Math.max(curr.open, curr.close)
  const lowerShadow = Math.min(curr.open, curr.close) - curr.low
  const isBull = curr.close > curr.open
  const isBear = curr.close < curr.open

  const patterns = []
  let signal = 0
  if (bodyPct <= 10) patterns.push('Doji')
  if (bodyPct >= 80 && isBull) { patterns.push('Bullish Marubozu'); signal = 1 }
  if (bodyPct >= 80 && isBear) { patterns.push('Bearish Marubozu'); signal = -1 }
  if (lowerShadow >= body * 2 && upperShadow <= body * 0.5 && body > 0) { patterns.push('Hammer'); signal = 1 }
  if (upperShadow >= body * 2 && lowerShadow <= body * 0.5 && body > 0) {
    if (isBull) { patterns.push('Inverted Hammer'); signal = 1 }
    else { patterns.push('Shooting Star'); signal = -1 }
  }
  if (bodyPct > 10 && bodyPct < 35 && upperShadow > body && lowerShadow > body) patterns.push('Spinning Top')
  if (prev) {
    const prevTop = Math.max(prev.open, prev.close)
    const prevBot = Math.min(prev.open, prev.close)
    const currTop = Math.max(curr.open, curr.close)
    const currBot = Math.min(curr.open, curr.close)
    if (isBull && prev.close < prev.open && currTop >= prevTop && currBot <= prevBot) {
      patterns.push('Bullish Engulfing'); signal = 1
    }
    if (isBear && prev.close > prev.open && currTop >= prevTop && currBot <= prevBot) {
      patterns.push('Bearish Engulfing'); signal = -1
    }
  }
  return { signal, patterns, primary: patterns[0] || 'None' }
}

export class BotBlockInterpreter {
  constructor(ast, callbacks = {}) {
    this.ast = ast
    this.onLog = callbacks.onLog || (() => {})
    this.onNotify = callbacks.onNotify || (() => {})
    this.accountBalance = Number(callbacks.accountBalance ?? 10000)
    this.formFields = { ...(callbacks.formValues || {}) }
    this.vars = {}
    this.functions = new Map()
    this.smartRiskInstances = {}
    this.virtualHook = {
      enabled: false,
      startWhen: 'loss',
      trigger: 1,
      fixedStake: 0.5,
      maxNegativeStreak: 0,
      afterWinTolerance: 0,
      afterWinMaxPosStreak: 0,
      afterWinMaxTrades: 0,
      virtualLossStreak: 0,
      virtualWinStreak: 0,
      realTradesAfterWin: 0,
      activeAccount: 'Main',
      accountChanged: false,
      lastPurchaseMain: true,
    }
    this.tradeOptions = {
      duration: 5,
      durationUnit: 't',
      stake: 1,
      payout: 0,
      barrier: undefined,
      takeProfitOverride: null,
    }
    this.skills = {
      sequential: true,
      multiContract: false,
      formLabel: null,
    }
    this.ticks = []
    this.lastContract = null
    this.currentOpenContract = null
    this.sessionStats = { profit: 0, runs: 0, wins: 0, losses: 0 }

    // Index user-defined functions from floatingBlocks
    const floats = ast?.floatingBlocks || []
    for (const blk of floats) {
      if (blk?.type === 'procedures_defnoreturn' || blk?.type === 'procedures_defreturn') {
        const fnName = String(blk.fields?.NAME || 'do something').trim()
        this.functions.set(fnName, blk)
      }
    }
  }

  _getCandles(interval = 'Default') {
    const bucket = interval === '300' || interval === '5 minutes' ? 8 : interval === '900' ? 12 : 4
    return buildCandlesFromTicks(this.ticks, bucket)
  }

  async runOnceAtStart() {
    const skillBlocks = this.ast?.skills || []
    this.skills.sequential = skillBlocks.some((s) => s.type === 'sequential_skill') || skillBlocks.length === 0
    this.skills.multiContract = skillBlocks.some((s) => s.type === 'multi_contract_skill')

    const ctx = { depth: 0 }
    // Load defaults from any Form Builder blocks
    for (const fb of this.ast?.floatingBlocks || []) {
      if (fb?.type === 'form_builder_container' && Array.isArray(fb.stacks?.FIELDS)) {
        await this.execStack(fb.stacks.FIELDS, ctx)
      }
    }
    await this.execStack(this.ast?.runOnce || [], ctx)
  }

  _ensureSmartRisk(varName = 'smartRisk') {
    if (!this.smartRiskInstances[varName]) {
      this.smartRiskInstances[varName] = {
        mode: 'Martingale',
        investment: 1,
        takeProfit: 5,
        stopLoss: 25,
        compoundLevel: 0,
        factor: 2.2,
        startAfterLoss: 1,
        split: 1,
        maxLevel: 5,
        resetOnMaxLevel: true,
        stopLossGuard: false,
        currentStake: 1,
        martingaleLevel: 0,
        consecutiveLosses: 0,
        consecutiveWins: 0,
        totalProfit: 0,
        shouldContinue: true,
        isTakeProfit: false,
        isStopLoss: false,
      }
    }
    return this.smartRiskInstances[varName]
  }

  async evalTradeOptions(ticks = []) {
    this.ticks = ticks
    const ctx = { depth: 0, restartRequested: false }
    await this.execStack(this.ast?.tradeOptions || [], ctx)
    return { ...this.tradeOptions }
  }

  async evalBeforePurchase(ticks = [], quote = {}) {
    this.ticks = ticks
    const ctx = {
      depth: 0,
      quote,
      purchasedContract: null,
      restartOptions: false,
      stopBot: false,
    }
    await this.execStack(this.ast?.beforePurchase || [], ctx)
    return {
      contractType: ctx.stopBot ? null : ctx.purchasedContract,
      restartOptions: ctx.restartOptions,
      stopBot: ctx.stopBot,
    }
  }

  async evalDuringPurchase(ticks = [], openContract = {}) {
    this.ticks = ticks
    this.currentOpenContract = openContract
    const ctx = {
      depth: 0,
      sellAtMarket: false,
    }
    await this.execStack(this.ast?.duringPurchase || [], ctx)
    return {
      sellAtMarket: ctx.sellAtMarket,
    }
  }

  async evalAfterPurchase(contractResult, ticks = []) {
    this.ticks = ticks
    this.lastContract = contractResult
    this.sessionStats.runs += 1
    if (contractResult.isWin) this.sessionStats.wins += 1
    else this.sessionStats.losses += 1
    this.sessionStats.profit = +(this.sessionStats.profit + Number(contractResult.profit || 0)).toFixed(2)

    const ctx = {
      depth: 0,
      tradeAgain: false,
      stopBot: false,
    }
    await this.execStack(this.ast?.afterPurchase || [], ctx)
    return {
      tradeAgain: ctx.stopBot ? false : ctx.tradeAgain,
      stopBot: ctx.stopBot,
    }
  }

  async execStack(stack, ctx) {
    if (!Array.isArray(stack)) return null
    for (const blk of stack) {
      const res = await this.execStatement(blk, ctx)
      if (res && res[CONTROL_SIGNAL]) return res
    }
    return null
  }

  async execStatement(blk, ctx) {
    if (!blk || ctx.depth > 40) return null
    const f = blk.fields || {}
    const inp = blk.inputs || {}
    const st = blk.stacks || {}

    switch (blk.type) {
      case 'controls_if': {
        if (await this.evalValue(inp.IF0, ctx)) {
          return await this.execStack(st.DO0, ctx)
        }
        if (f.hasElseIf && (await this.evalValue(inp.ELSEIF0, ctx))) {
          return await this.execStack(st.DO_ELSEIF0, ctx)
        }
        if (f.hasElse) {
          return await this.execStack(st.ELSE, ctx)
        }
        return null
      }

      case 'controls_repeat_ext': {
        const times = Math.min(5000, Math.max(0, Number(await this.evalValue(inp.TIMES, ctx)) || 0))
        for (let k = 0; k < times; k++) {
          const sig = await this.execStack(st.DO, ctx)
          if (sig?.type === 'BREAK') break
          if (sig?.[CONTROL_SIGNAL] && sig.type !== 'CONTINUE') return sig
        }
        return null
      }

      case 'controls_repeat': {
        const times = Math.min(5000, Math.max(0, Number(f.TIMES) || 10))
        for (let k = 0; k < times; k++) {
          const sig = await this.execStack(st.DO, ctx)
          if (sig?.type === 'BREAK') break
          if (sig?.[CONTROL_SIGNAL] && sig.type !== 'CONTINUE') return sig
        }
        return null
      }

      case 'controls_whileUntil': {
        const isUntil = f.MODE === 'UNTIL'
        let guard = 0
        while (guard < 5000) {
          const cond = Boolean(await this.evalValue(inp.BOOL, ctx))
          if (isUntil ? cond : !cond) break
          const sig = await this.execStack(st.DO, ctx)
          if (sig?.type === 'BREAK') break
          if (sig?.[CONTROL_SIGNAL] && sig.type !== 'CONTINUE') return sig
          guard += 1
        }
        return null
      }

      case 'controls_for': {
        const varName = f.VAR || 'i'
        const from = Number(await this.evalValue(inp.FROM, ctx)) || 1
        const to = Number(await this.evalValue(inp.TO, ctx)) || 10
        const step = Math.abs(Number(await this.evalValue(inp.BY, ctx)) || 1) || 1
        let guard = 0
        if (from <= to) {
          for (let v = from; v <= to && guard < 5000; v += step, guard++) {
            this.vars[varName] = v
            const sig = await this.execStack(st.DO, ctx)
            if (sig?.type === 'BREAK') break
            if (sig?.[CONTROL_SIGNAL] && sig.type !== 'CONTINUE') return sig
          }
        } else {
          for (let v = from; v >= to && guard < 5000; v -= step, guard++) {
            this.vars[varName] = v
            const sig = await this.execStack(st.DO, ctx)
            if (sig?.type === 'BREAK') break
            if (sig?.[CONTROL_SIGNAL] && sig.type !== 'CONTINUE') return sig
          }
        }
        return null
      }

      case 'controls_forEach': {
        const varName = f.VAR || 'i'
        const arr = await this.evalValue(inp.LIST, ctx)
        if (Array.isArray(arr)) {
          for (const item of arr.slice(0, 5000)) {
            this.vars[varName] = item
            const sig = await this.execStack(st.DO, ctx)
            if (sig?.type === 'BREAK') break
            if (sig?.[CONTROL_SIGNAL] && sig.type !== 'CONTINUE') return sig
          }
        }
        return null
      }

      case 'controls_flow_statements':
        return { [CONTROL_SIGNAL]: true, type: f.FLOW === 'CONTINUE' ? 'CONTINUE' : 'BREAK' }

      case 'variables_set': {
        const varName = f.VAR || 'smartRisk'
        const val = await this.evalValue(inp.VALUE, ctx)
        this.vars[varName] = val
        if (val && typeof val === 'object' && val.__isSmartRisk) {
          this.smartRiskInstances[varName] = val
        }
        return null
      }

      case 'math_change': {
        const varName = f.VAR || 'item'
        const delta = Number(await this.evalValue(inp.DELTA, ctx)) || 0
        this.vars[varName] = (Number(this.vars[varName]) || 0) + delta
        return null
      }

      case 'form_input_field': {
        const varName = f.VAR || 'customStake'
        if (this.vars[varName] === undefined) {
          this.vars[varName] = await this.evalValue(inp.DEFAULT, ctx)
        }
        return null
      }

      case 'text_append': {
        const varName = f.VAR || 'item'
        const addition = String((await this.evalValue(inp.TEXT, ctx)) ?? '')
        this.vars[varName] = String(this.vars[varName] ?? '') + addition
        return null
      }

      case 'lists_setIndex': {
        const arr = await this.evalValue(inp.LIST, ctx)
        if (!Array.isArray(arr)) return null
        const val = await this.evalValue(inp.TO, ctx)
        const at = Number(await this.evalValue(inp.AT, ctx)) || 1
        const where = f.WHERE || 'FROM_START'
        let idx = 0
        if (where === 'FROM_START') idx = Math.max(0, at - 1)
        else if (where === 'FROM_END') idx = Math.max(0, arr.length - at)
        else if (where === 'FIRST') idx = 0
        else if (where === 'LAST') idx = Math.max(0, arr.length - 1)
        else if (where === 'RANDOM') idx = Math.floor(Math.random() * arr.length)

        if (f.MODE === 'INSERT') {
          arr.splice(where === 'LAST' ? arr.length : idx, 0, val)
        } else {
          arr[idx] = val
        }
        return null
      }

      case 'procedures_ifreturn': {
        if (await this.evalValue(inp.CONDITION, ctx)) {
          const val = await this.evalValue(inp.VALUE, ctx)
          return { [CONTROL_SIGNAL]: true, type: 'RETURN', value: val }
        }
        return null
      }

      case 'procedures_call': {
        const fnName = String(f.NAME || '').trim()
        const fnBlk = this.functions.get(fnName)
        if (!fnBlk) return null
        const fnCtx = { ...ctx, depth: ctx.depth + 1 }
        const paramList = String(fnBlk.fields?.PARAMS || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
        if (paramList.length > 0 && inp.ARG0) {
          this.vars[paramList[0]] = await this.evalValue(inp.ARG0, ctx)
        }
        const sig = await this.execStack(fnBlk.stacks?.STACK || [], fnCtx)
        if (sig?.type === 'RETURN') return sig
        return null
      }

      case 'trade_definition_tradeoptions': {
        const dur = Math.max(1, Number(await this.evalValue(inp.DURATION, ctx)) || 5)
        const amt = Math.max(0.35, Number(await this.evalValue(inp.AMOUNT, ctx)) || 1)
        this.tradeOptions.duration = dur
        this.tradeOptions.durationUnit = f.DURATIONTYPE || 't'
        this.tradeOptions.stake = +amt.toFixed(2)
        if (inp.PREDICTION) {
          const pred = Number(await this.evalValue(inp.PREDICTION, ctx))
          if (!Number.isNaN(pred)) this.tradeOptions.barrier = String(pred)
        }
        return null
      }

      case 'trade_definition_tradeoptions_payout': {
        const dur = Math.max(1, Number(await this.evalValue(inp.DURATION, ctx)) || 5)
        const pay = Math.max(0.5, Number(await this.evalValue(inp.PAYOUT, ctx)) || 10)
        this.tradeOptions.duration = dur
        this.tradeOptions.durationUnit = f.DURATIONTYPE || 't'
        this.tradeOptions.payout = +pay.toFixed(2)
        this.tradeOptions.stake = Math.max(0.35, +(pay * 0.52).toFixed(2))
        return null
      }

      case 'take_profit_usd': {
        const amt = Number(await this.evalValue(inp.AMOUNT, ctx))
        if (!Number.isNaN(amt) && amt > 0) {
          this.tradeOptions.takeProfitOverride = amt
        }
        return null
      }

      case 'virtual_hook': {
        this.virtualHook.enabled = f.STATE !== 'disabled'
        this.virtualHook.startWhen = f.START_WHEN === 'win' ? 'win' : 'loss'
        this.virtualHook.trigger = Math.max(0, Number(await this.evalValue(inp.TRIGGER, ctx)) || 1)
        this.virtualHook.fixedStake = Math.max(0.35, Number(await this.evalValue(inp.FIXED_STAKE, ctx)) || 0.5)
        this.virtualHook.maxNegativeStreak = Math.max(0, Number(await this.evalValue(inp.MAX_NEGATIVE_STREAK, ctx)) || 0)
        this.virtualHook.afterWinTolerance = Math.max(0, Number(await this.evalValue(inp.AFTER_WIN_TOLERANCE, ctx)) || 0)
        this.virtualHook.afterWinMaxPosStreak = Math.max(0, Number(await this.evalValue(inp.AFTER_WIN_MAX_POS_STREAK, ctx)) || 0)
        this.virtualHook.afterWinMaxTrades = Math.max(0, Number(await this.evalValue(inp.AFTER_WIN_MAX_TRADES, ctx)) || 0)
        return null
      }

      case 'purchase': {
        ctx.purchasedContract = f.PURCHASE_LIST || 'CALL'
        return null
      }

      case 'restart_trade_options': {
        ctx.restartOptions = true
        return null
      }

      case 'sell_at_market': {
        ctx.sellAtMarket = true
        return null
      }

      case 'smart_risk_result': {
        const varName = f.VAR || 'smartRisk'
        const sr = this._ensureSmartRisk(varName)
        const tol = Number(await this.evalValue(inp.TOLERANCE, ctx)) || 0
        const profit = Number(this.lastContract?.profit || 0)
        const isWin = Boolean(this.lastContract?.isWin)
        const usedStake = Number(this.lastContract?.stake || sr.currentStake)

        sr.totalProfit = +(sr.totalProfit + profit).toFixed(2)
        const effectiveTp = this.tradeOptions.takeProfitOverride || sr.takeProfit

        if (sr.isMasaniello) {
          sr.masRemainingTrades = Math.max(1, (sr.masRemainingTrades || sr.numTrades || 10) - 1)
          if (isWin) {
            sr.consecutiveLosses = 0
            sr.consecutiveWins += 1
            sr.masRemainingWins = Math.max(0, (sr.masRemainingWins || sr.expectedWins || 5) - 1)
          } else {
            sr.consecutiveWins = 0
            sr.consecutiveLosses += 1
          }
          sr.masCurrentCap = Math.max(sr.investment, +(sr.masCurrentCap + profit).toFixed(2))
          const ratio = Math.max(0.1, sr.masRemainingWins / sr.masRemainingTrades)
          sr.currentStake = Math.max(0.35, +(sr.masCurrentCap * ratio * (1 / Math.max(0.2, sr.riskRatio || 0.95)) * 0.25).toFixed(2))
          if (sr.masRemainingWins === 0) {
            sr.isTakeProfit = true
            sr.shouldContinue = false
            return null
          }
        } else if (isWin) {
          sr.consecutiveLosses = 0
          sr.consecutiveWins += 1
          sr.martingaleLevel = 0
          if (sr.compoundLevel > 0 && sr.consecutiveWins <= sr.compoundLevel) {
            sr.currentStake = +(usedStake + Math.max(0, profit)).toFixed(2)
          } else {
            sr.currentStake = sr.investment
            if (sr.compoundLevel > 0) sr.consecutiveWins = 0
          }
        } else {
          sr.consecutiveWins = 0
          sr.consecutiveLosses += 1
          if (sr.consecutiveLosses >= sr.startAfterLoss) {
            sr.martingaleLevel += 1
            if (sr.maxLevel > 0 && sr.martingaleLevel > sr.maxLevel) {
              if (sr.stopLossGuard) {
                sr.shouldContinue = false
                this.onLog('Smart Risk: Stop Loss Guard déclenché au niveau max.', 'error')
                return null
              } else if (sr.resetOnMaxLevel) {
                sr.martingaleLevel = 0
                sr.currentStake = sr.investment
              } else {
                sr.martingaleLevel = sr.maxLevel
                sr.currentStake = +((sr.investment * Math.pow(sr.factor, sr.maxLevel)) / Math.max(1, sr.split)).toFixed(2)
              }
            } else {
              sr.currentStake = +((sr.investment * Math.pow(sr.factor, sr.martingaleLevel)) / Math.max(1, sr.split)).toFixed(2)
            }
          }
        }

        if (sr.totalProfit + tol >= effectiveTp) {
          sr.isTakeProfit = true
          sr.shouldContinue = false
        } else if (sr.totalProfit <= -sr.stopLoss) {
          sr.isStopLoss = true
          sr.shouldContinue = false
        } else {
          sr.shouldContinue = true
        }
        return null
      }

      case 'trade_again': {
        ctx.tradeAgain = true
        return null
      }

      case 'notify': {
        const msg = String((await this.evalValue(inp.MESSAGE, ctx)) ?? '')
        this.onNotify({ color: f.NOTIFICATION_TYPE || 'yellow', sound: f.NOTIFICATION_SOUND || 'Silent', text: msg })
        return null
      }

      case 'text_print': {
        const msg = String((await this.evalValue(inp.TEXT, ctx)) ?? '')
        this.onLog(msg, 'info')
        this.onNotify({ color: 'blue', sound: 'Silent', text: msg })
        return null
      }

      // ── FORM BUILDER STATEMENTS ──
      case 'form_field': {
        const label = String((await this.evalValue(inp.LABEL, ctx)) ?? '').trim()
        const rawVal = await this.evalValue(inp.VALUE, ctx)
        if (label && this.formFields[label] === undefined) {
          this.formFields[label] = f.FIELD_TYPE === 'Number' ? Number(rawVal) || 0 : rawVal
        }
        return null
      }
      case 'form_alert': {
        const title = String((await this.evalValue(inp.TITLE, ctx)) ?? '')
        const msg = String((await this.evalValue(inp.MESSAGE, ctx)) ?? '')
        const colorMap = { Warning: 'yellow', Info: 'blue', Error: 'red', Success: 'green' }
        this.onNotify({ color: colorMap[f.ALERT_TYPE] || 'yellow', sound: 'Silent', text: `${title}: ${msg}` })
        return null
      }

      // ── VIRTUAL HOOK STATEMENTS ──
      case 'vh_reset': {
        this.virtualHook.virtualLossStreak = 0
        this.virtualHook.virtualWinStreak = 0
        this.virtualHook.realTradesAfterWin = 0
        this.onLog(`Virtual Hook (${f.VAR || 'virtualHook'}) réinitialisé.`, 'info')
        return null
      }
      case 'vh_change_state': {
        this.virtualHook.enabled = f.STATE !== 'Disabled'
        return null
      }
      case 'vh_change_active_account': {
        const nextAcc = f.ACCOUNT === 'Virtual' ? 'Virtual' : 'Main'
        this.virtualHook.accountChanged = this.virtualHook.activeAccount !== nextAcc
        this.virtualHook.activeAccount = nextAcc
        return null
      }
      case 'vh_change_by': {
        const val = await this.evalValue(inp.VALUE, ctx)
        const fld = f.FIELD || 'Trigger'
        if (fld === 'Trigger') this.virtualHook.trigger = Math.max(0, Number(this.virtualHook.trigger || 0) + (Number(val) || 0))
        else if (fld === 'Fixed Stake') this.virtualHook.fixedStake = Math.max(0.35, Number(this.virtualHook.fixedStake || 0.5) + (Number(val) || 0))
        else if (fld === 'Max. Negative Streak') this.virtualHook.maxNegativeStreak = Math.max(0, Number(this.virtualHook.maxNegativeStreak || 0) + (Number(val) || 0))
        else if (fld === 'Start When' && (val === 'Loss' || val === 'Win' || val === 'loss' || val === 'win')) {
          this.virtualHook.startWhen = String(val).toLowerCase()
        }
        return null
      }

      // ── TOOLS > TIME & MISC STATEMENTS ──
      case 'time_run_after': {
        const secs = Math.min(30, Math.max(0, Number(await this.evalValue(inp.SECONDS, ctx)) || 0))
        if (secs > 0) await new Promise((r) => setTimeout(r, Math.min(secs * 1000, 1500)))
        return await this.execStack(st.DO || [], ctx)
      }
      case 'notify_telegram': {
        const msg = String((await this.evalValue(inp.MESSAGE, ctx)) ?? '')
        const token = String((await this.evalValue(inp.TOKEN, ctx)) ?? '').trim()
        const chatId = String((await this.evalValue(inp.CHAT_ID, ctx)) ?? '').trim()
        this.onLog(`Telegram Alert: ${msg}`, 'info')
        if (token && chatId && typeof fetch === 'function') {
          fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: chatId, text: msg }),
          }).catch(() => {})
        }
        return null
      }
      case 'misc_debug': {
        const msg = String((await this.evalValue(inp.MESSAGE, ctx)) ?? '')
        this.onLog(`[DEBUG:${String(f.LEVEL || 'info').toUpperCase()}] ${msg}`, f.LEVEL === 'error' ? 'error' : 'info')
        return null
      }
      case 'misc_ignore_blocks':
        return null

      // ── CONTROL > STOP BOT & LABS BETA STATEMENTS ──
      case 'control_stop_bot': {
        const reason = String((await this.evalValue(inp.REASON, ctx)) ?? 'Bot Stopped')
        const status = f.STATUS || 'Success'
        ctx.stopBot = true
        ctx.tradeAgain = false
        this.onLog(`Stop bot [${status}]: ${reason}`, status === 'Error' || status === 'Stop Loss' ? 'error' : 'success')
        this.onNotify({ color: status === 'Error' || status === 'Stop Loss' ? 'red' : 'green', sound: 'Silent', text: reason })
        return { [CONTROL_SIGNAL]: true, type: 'STOP_BOT' }
      }
      case 'labs_trade_setup': {
        const dur = Math.max(1, Number(await this.evalValue(inp.DURATION, ctx)) || 5)
        this.labsSetup = {
          symbol: f.SYMBOL && f.SYMBOL !== 'Use default' ? f.SYMBOL : (this.ast?.tradeDef?.symbol || 'R_10'),
          contract: f.CONTRACT && f.CONTRACT !== 'Use default' ? f.CONTRACT : 'CALL',
          duration: dur,
          durationUnit: f.DURATION_UNIT === 'minutes' ? 'm' : 't',
        }
        this.tradeOptions.duration = dur
        this.tradeOptions.durationUnit = this.labsSetup.durationUnit
        return null
      }
      case 'labs_purchase': {
        const st = Math.max(0.35, Number(await this.evalValue(inp.STAKE, ctx)) || this.tradeOptions.stake || 1)
        this.tradeOptions.stake = +st.toFixed(2)
        ctx.purchasedContract = f.CONTRACT || this.labsSetup?.contract || 'CALL'
        return null
      }
      case 'labs_back_to_engine': {
        ctx.tradeAgain = true
        for (const fb of this.ast?.floatingBlocks || []) {
          if (fb?.type === 'labs_engine' && Array.isArray(fb.stacks?.DO)) {
            await this.execStack(fb.stacks.DO, { ...ctx, depth: ctx.depth + 1 })
          }
        }
        return null
      }

      default:
        return null
    }
  }

  async evalValue(blk, ctx = { depth: 0 }) {
    if (!blk) return null
    if (ctx.depth > 40) return null
    const f = blk.fields || {}
    const inp = blk.inputs || {}

    switch (blk.type) {
      // ── LOGIC ──
      case 'logic_boolean':
        return f.BOOL !== 'FALSE'
      case 'logic_null':
        return null
      case 'logic_negate':
        return !Boolean(await this.evalValue(inp.BOOL, ctx))
      case 'logic_compare': {
        const a = await this.evalValue(inp.A, ctx)
        const b = await this.evalValue(inp.B, ctx)
        switch (f.OP) {
          case 'NEQ': return a != b
          case 'LT': return Number(a) < Number(b)
          case 'LTE': return Number(a) <= Number(b)
          case 'GT': return Number(a) > Number(b)
          case 'GTE': return Number(a) >= Number(b)
          default: return a == b
        }
      }
      case 'logic_operation': {
        const a = Boolean(await this.evalValue(inp.A, ctx))
        if (f.OP === 'OR') return a || Boolean(await this.evalValue(inp.B, ctx))
        return a && Boolean(await this.evalValue(inp.B, ctx))
      }
      case 'logic_ternary': {
        return (await this.evalValue(inp.IF, ctx))
          ? await this.evalValue(inp.THEN, ctx)
          : await this.evalValue(inp.ELSE, ctx)
      }

      // ── MATH ──
      case 'math_number':
        return Number(f.NUM ?? 0)
      case 'math_arithmetic': {
        const a = Number(await this.evalValue(inp.A, ctx)) || 0
        const b = Number(await this.evalValue(inp.B, ctx)) || 0
        switch (f.OP) {
          case 'MINUS': return a - b
          case 'MULTIPLY': return a * b
          case 'DIVIDE': return b !== 0 ? a / b : 0
          case 'POWER': return Math.pow(a, b)
          default: return a + b
        }
      }
      case 'math_single': {
        const n = Number(await this.evalValue(inp.NUM, ctx)) || 0
        switch (f.OP) {
          case 'ABS': return Math.abs(n)
          case 'NEG': return -n
          case 'LN': return Math.log(Math.max(1e-9, n))
          case 'LOG10': return Math.log10(Math.max(1e-9, n))
          case 'EXP': return Math.exp(n)
          case 'POW10': return Math.pow(10, n)
          default: return Math.sqrt(Math.max(0, n))
        }
      }
      case 'math_trig': {
        const n = Number(await this.evalValue(inp.NUM, ctx)) || 0
        const rad = (n * Math.PI) / 180
        switch (f.OP) {
          case 'COS': return Math.cos(rad)
          case 'TAN': return Math.tan(rad)
          case 'ASIN': return (Math.asin(Math.max(-1, Math.min(1, n))) * 180) / Math.PI
          case 'ACOS': return (Math.acos(Math.max(-1, Math.min(1, n))) * 180) / Math.PI
          case 'ATAN': return (Math.atan(n) * 180) / Math.PI
          default: return Math.sin(rad)
        }
      }
      case 'math_constant': {
        switch (f.CONSTANT) {
          case 'E': return Math.E
          case 'GOLDEN_RATIO': return (1 + Math.sqrt(5)) / 2
          case 'SQRT2': return Math.SQRT2
          case 'SQRT1_2': return Math.SQRT1_2
          case 'INFINITY': return Infinity
          default: return Math.PI
        }
      }
      case 'math_number_property': {
        const n = Number(await this.evalValue(inp.NUMBER_TO_CHECK, ctx)) || 0
        switch (f.PROPERTY) {
          case 'ODD': return Math.abs(Math.trunc(n)) % 2 === 1
          case 'PRIME': return isPrime(n)
          case 'WHOLE': return Number.isInteger(n)
          case 'POSITIVE': return n > 0
          case 'NEGATIVE': return n < 0
          case 'DIVISIBLE_BY': {
            const d = Number(await this.evalValue(inp.DIVISOR, ctx)) || 1
            return d !== 0 && n % d === 0
          }
          default: return Math.abs(Math.trunc(n)) % 2 === 0
        }
      }
      case 'math_round': {
        const n = Number(await this.evalValue(inp.NUM, ctx)) || 0
        if (f.OP === 'ROUNDUP') return Math.ceil(n)
        if (f.OP === 'ROUNDDOWN') return Math.floor(n)
        return Math.round(n)
      }
      case 'math_on_list': {
        const arr = (await this.evalValue(inp.LIST, ctx)) || []
        const nums = Array.isArray(arr) ? arr.map(Number).filter((x) => !Number.isNaN(x)) : []
        if (nums.length === 0) return 0
        switch (f.OP) {
          case 'MIN': return Math.min(...nums)
          case 'MAX': return Math.max(...nums)
          case 'AVERAGE': return nums.reduce((s, v) => s + v, 0) / nums.length
          case 'MEDIAN': {
            const sorted = [...nums].sort((a, b) => a - b)
            const mid = Math.floor(sorted.length / 2)
            return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
          }
          case 'STD_DEV': {
            const avg = nums.reduce((s, v) => s + v, 0) / nums.length
            return Math.sqrt(nums.reduce((s, v) => s + Math.pow(v - avg, 2), 0) / nums.length)
          }
          case 'RANDOM': return nums[Math.floor(Math.random() * nums.length)]
          default: return nums.reduce((s, v) => s + v, 0)
        }
      }
      case 'math_modulo': {
        const a = Number(await this.evalValue(inp.DIVIDEND, ctx)) || 0
        const b = Number(await this.evalValue(inp.DIVISOR, ctx)) || 1
        return b !== 0 ? a % b : 0
      }
      case 'math_constrain': {
        const v = Number(await this.evalValue(inp.VALUE, ctx)) || 0
        const lo = Number(await this.evalValue(inp.LOW, ctx)) || 0
        const hi = Number(await this.evalValue(inp.HIGH, ctx)) ?? 100
        return Math.min(Math.max(v, lo), hi)
      }
      case 'math_random_int': {
        const a = Math.ceil(Number(await this.evalValue(inp.FROM, ctx)) || 0)
        const b = Math.floor(Number(await this.evalValue(inp.TO, ctx)) ?? 9)
        const min = Math.min(a, b)
        const max = Math.max(a, b)
        return Math.floor(Math.random() * (max - min + 1)) + min
      }
      case 'math_random_float':
        return Math.random()

      // ── TEXT ──
      case 'text':
        return String(f.TEXT ?? '')
      case 'text_join': {
        const count = Number(f.ITEM_COUNT || 2)
        const parts = []
        for (let k = 0; k < count; k++) {
          const v = await this.evalValue(inp[`ADD${k}`], ctx)
          parts.push(v === null || v === undefined ? '' : String(v))
        }
        return parts.join('')
      }
      case 'text_length': {
        const s = String((await this.evalValue(inp.VALUE, ctx)) ?? '')
        return s.length
      }
      case 'text_isEmpty': {
        const v = await this.evalValue(inp.VALUE, ctx)
        return !v || String(v).length === 0
      }
      case 'text_indexOf': {
        const str = String((await this.evalValue(inp.VALUE, ctx)) ?? '')
        const sub = String((await this.evalValue(inp.FIND, ctx)) ?? '')
        const idx = f.END === 'LAST' ? str.lastIndexOf(sub) : str.indexOf(sub)
        return idx === -1 ? 0 : idx + 1
      }
      case 'text_charAt': {
        const str = String((await this.evalValue(inp.VALUE, ctx)) ?? '')
        if (!str.length) return ''
        const at = Number(await this.evalValue(inp.AT, ctx)) || 1
        if (f.WHERE === 'FIRST') return str[0]
        if (f.WHERE === 'LAST') return str[str.length - 1]
        if (f.WHERE === 'RANDOM') return str[Math.floor(Math.random() * str.length)]
        if (f.WHERE === 'FROM_END') return str[Math.max(0, str.length - at)] || ''
        return str[Math.max(0, at - 1)] || ''
      }
      case 'text_getSubstring': {
        const str = String((await this.evalValue(inp.STRING, ctx)) ?? '')
        const at1 = Number(await this.evalValue(inp.AT1, ctx)) || 1
        const at2 = Number(await this.evalValue(inp.AT2, ctx)) || str.length
        const start = f.WHERE1 === 'FROM_END' ? Math.max(0, str.length - at1) : f.WHERE1 === 'FIRST' ? 0 : Math.max(0, at1 - 1)
        const end = f.WHERE2 === 'FROM_END' ? Math.max(0, str.length - at2 + 1) : f.WHERE2 === 'LAST' ? str.length : at2
        return str.slice(start, end)
      }
      case 'text_changeCase': {
        const s = String((await this.evalValue(inp.TEXT, ctx)) ?? '')
        if (f.CASE === 'LOWERCASE') return s.toLowerCase()
        if (f.CASE === 'TITLECASE') return s.replace(/\w\S*/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
        return s.toUpperCase()
      }

      // ── LIST ──
      case 'lists_create_with': {
        const count = Number(f.ITEM_COUNT || 3)
        const arr = []
        for (let k = 0; k < count; k++) {
          if (inp[`ADD${k}`]) arr.push(await this.evalValue(inp[`ADD${k}`], ctx))
        }
        return arr
      }
      case 'lists_repeat': {
        const item = await this.evalValue(inp.ITEM, ctx)
        const count = Math.min(2000, Math.max(0, Number(await this.evalValue(inp.NUM, ctx)) || 0))
        return Array.from({ length: count }, () => item)
      }
      case 'lists_length': {
        const v = await this.evalValue(inp.VALUE, ctx)
        return Array.isArray(v) ? v.length : 0
      }
      case 'lists_isEmpty': {
        const v = await this.evalValue(inp.VALUE, ctx)
        return !Array.isArray(v) || v.length === 0
      }
      case 'lists_indexOf': {
        const arr = await this.evalValue(inp.VALUE, ctx)
        const item = await this.evalValue(inp.FIND, ctx)
        if (!Array.isArray(arr)) return 0
        const idx = f.END === 'LAST' ? arr.lastIndexOf(item) : arr.indexOf(item)
        return idx === -1 ? 0 : idx + 1
      }
      case 'lists_getIndex': {
        const arr = await this.evalValue(inp.VALUE, ctx)
        if (!Array.isArray(arr) || arr.length === 0) return null
        const at = Number(await this.evalValue(inp.AT, ctx)) || 1
        let idx = 0
        if (f.WHERE === 'FROM_END') idx = Math.max(0, arr.length - at)
        else if (f.WHERE === 'LAST') idx = arr.length - 1
        else if (f.WHERE === 'RANDOM') idx = Math.floor(Math.random() * arr.length)
        else if (f.WHERE === 'FROM_START') idx = Math.max(0, at - 1)
        if (f.MODE === 'GET_REMOVE' || f.MODE === 'REMOVE') {
          const [removed] = arr.splice(idx, 1)
          return f.MODE === 'REMOVE' ? null : removed
        }
        return arr[idx]
      }
      case 'lists_getSublist': {
        const arr = await this.evalValue(inp.LIST, ctx)
        if (!Array.isArray(arr)) return []
        const at1 = Number(await this.evalValue(inp.AT1, ctx)) || 1
        const at2 = Number(await this.evalValue(inp.AT2, ctx)) || arr.length
        const start = f.WHERE1 === 'FROM_END' ? Math.max(0, arr.length - at1) : f.WHERE1 === 'FIRST' ? 0 : Math.max(0, at1 - 1)
        const end = f.WHERE2 === 'FROM_END' ? Math.max(0, arr.length - at2 + 1) : f.WHERE2 === 'LAST' ? arr.length : at2
        return arr.slice(start, end)
      }
      case 'lists_sort': {
        const arr = await this.evalValue(inp.LIST, ctx)
        if (!Array.isArray(arr)) return []
        const dir = f.DIRECTION === '-1' ? -1 : 1
        return [...arr].sort((a, b) => (f.TYPE === 'NUMERIC' ? (Number(a) - Number(b)) * dir : String(a).localeCompare(String(b)) * dir))
      }
      case 'lists_split': {
        const inputVal = await this.evalValue(inp.INPUT, ctx)
        const delim = String((await this.evalValue(inp.DELIM, ctx)) ?? ',')
        if (f.MODE === 'JOIN') return Array.isArray(inputVal) ? inputVal.join(delim) : String(inputVal ?? '')
        return String(inputVal ?? '').split(delim)
      }

      // ── VARIABLES & FUNCTIONS ──
      case 'variables_get':
        return this.vars[f.VAR || 'smartRisk'] ?? 0

      case 'procedures_call': {
        const fnName = String(f.NAME || '').trim()
        const fnBlk = this.functions.get(fnName)
        if (!fnBlk) return null
        const fnCtx = { ...ctx, depth: ctx.depth + 1 }
        const paramList = String(fnBlk.fields?.PARAMS || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
        if (paramList.length > 0 && inp.ARG0) {
          this.vars[paramList[0]] = await this.evalValue(inp.ARG0, ctx)
        }
        const sig = await this.execStack(fnBlk.stacks?.STACK || [], fnCtx)
        if (sig?.type === 'RETURN') return sig.value
        if (fnBlk.inputs?.RETURN) return await this.evalValue(fnBlk.inputs.RETURN, fnCtx)
        return null
      }

      // ── SMART RISK ──
      case 'smart_risk_params': {
        return {
          __isSmartRiskParams: true,
          compoundLevel: Math.max(0, Number(await this.evalValue(inp.COMPOUND_LEVEL, ctx)) || 0),
          factor: Math.max(1, Number(await this.evalValue(inp.FACTOR, ctx)) || 2.2),
          startAfterLoss: Math.max(1, Number(await this.evalValue(inp.START_AFTER_LOSS, ctx)) || 1),
          split: Math.max(1, Number(await this.evalValue(inp.SPLIT, ctx)) || 1),
          maxLevel: Math.max(0, Number(await this.evalValue(inp.MAX_LEVEL, ctx)) || 5),
          resetOnMaxLevel: Boolean(f.RESET_ON_MAX_LEVEL),
          stopLossGuard: Boolean(f.STOP_LOSS_GUARD),
        }
      }
      case 'smart_risk_masaniello': {
        const cap = Math.max(1, Number(await this.evalValue(inp.INITIAL_CAPITAL, ctx)) || 100)
        const numTr = Math.max(1, Number(await this.evalValue(inp.NUM_TRADES, ctx)) || 10)
        const expWins = Math.max(1, Math.min(numTr, Number(await this.evalValue(inp.EXPECTED_WINS, ctx)) || 5))
        const riskRatio = Math.max(0.1, Number(await this.evalValue(inp.RISK_RATIO, ctx)) || 0.95)
        return {
          __isSmartRiskParams: true,
          isMasaniello: true,
          initialCapital: cap,
          numTrades: numTr,
          expectedWins: expWins,
          riskRatio,
        }
      }
      case 'smart_risk_settings': {
        const p = (await this.evalValue(inp.PARAMETERS, ctx)) || {}
        const inv = Math.max(0.35, Number(await this.evalValue(inp.INVESTMENT, ctx)) || 1)
        const tp = Math.max(0.5, Number(await this.evalValue(inp.TAKE_PROFIT, ctx)) || 5)
        const sl = Math.max(0.5, Number(await this.evalValue(inp.STOP_LOSS, ctx)) || 25)
        return {
          __isSmartRisk: true,
          mode: f.MODE || 'Martingale',
          investment: inv,
          takeProfit: tp,
          stopLoss: sl,
          isMasaniello: Boolean(p.isMasaniello || f.MODE === 'Masaniello'),
          initialCapital: p.initialCapital ?? 100,
          masCurrentCap: p.initialCapital ?? 100,
          numTrades: p.numTrades ?? 10,
          masRemainingTrades: p.numTrades ?? 10,
          expectedWins: p.expectedWins ?? 5,
          masRemainingWins: p.expectedWins ?? 5,
          riskRatio: p.riskRatio ?? 0.95,
          compoundLevel: p.compoundLevel ?? 0,
          factor: p.factor ?? 2.2,
          startAfterLoss: p.startAfterLoss ?? 1,
          split: p.split ?? 1,
          maxLevel: p.maxLevel ?? 5,
          resetOnMaxLevel: p.resetOnMaxLevel ?? true,
          stopLossGuard: p.stopLossGuard ?? false,
          currentStake: p.isMasaniello ? Math.max(0.35, +((p.initialCapital || 100) * 0.05).toFixed(2)) : inv,
          martingaleLevel: 0,
          consecutiveLosses: 0,
          consecutiveWins: 0,
          totalProfit: 0,
          shouldContinue: true,
          isTakeProfit: false,
          isStopLoss: false,
        }
      }
      case 'smart_risk_query': {
        const sr = this._ensureSmartRisk(f.VAR || 'smartRisk')
        switch (f.QUERY) {
          case 'Continue Trade': return Boolean(sr.shouldContinue)
          case 'Level': return Number(sr.martingaleLevel || 0)
          case 'Is Take Profit': return Boolean(sr.isTakeProfit)
          case 'Is Stop Loss': return Boolean(sr.isStopLoss)
          default: return Number(sr.currentStake || sr.investment || 1)
        }
      }

      // ── BEFORE / DURING / ACCUMULATOR / AFTER PURCHASE ──
      case 'payout':
        return Number(ctx.quote?.payout ?? +(this.tradeOptions.stake * 1.95).toFixed(2))
      case 'ask_price':
        return Number(ctx.quote?.askPrice ?? this.tradeOptions.stake)
      case 'sell_is_available':
        return Boolean(this.currentOpenContract?.sellAvailable ?? true)
      case 'sell_pl':
        return Number(this.currentOpenContract?.unrealizedPl ?? 0)
      case 'accu_current_payout':
        return Number(this.currentOpenContract?.accuPayout ?? this.tradeOptions.stake * 1.15)
      case 'accu_payout_multiple':
        return Number(this.currentOpenContract?.accuMultiple ?? 1.15)
      case 'accu_tick_count':
        return Number(this.currentOpenContract?.accuTicks ?? 1)
      case 'accu_dist_high_barrier':
        return Number(this.currentOpenContract?.distHigh ?? 0.45)
      case 'accu_dist_low_barrier':
        return Number(this.currentOpenContract?.distLow ?? 0.45)
      case 'accu_barrier_width':
        return Number(this.currentOpenContract?.barrierWidth ?? 0.9)
      case 'contract_check_result':
        return f.CHECK_RESULT === 'loss' ? !this.lastContract?.isWin : Boolean(this.lastContract?.isWin)
      case 'read_details': {
        const c = this.lastContract || {}
        switch (String(f.DETAIL_INDEX || '1')) {
          case '2': return Boolean(c.isWin)
          case '3': return Number(c.stake || 0)
          case '4': return Number(c.payout || 0)
          case '5': return Number(c.profit || 0)
          case '6': return String(c.contractType || '')
          case '7': return c.entry || ''
          case '8': return c.exit || ''
          default: return String(c.contractId || c.id || '0')
        }
      }

      // ── ANALYSIS & NEURONAL ──
      case 'last_tick':
        return this.ticks.length ? Number(this.ticks[this.ticks.length - 1]) : 1000
      case 'last_digit':
        return this.ticks.length ? getLastDigit(this.ticks[this.ticks.length - 1]) : 5
      case 'tick_history_list': {
        const cnt = Math.max(1, Number(await this.evalValue(inp.COUNT, ctx)) || 10)
        return this.ticks.slice(-cnt)
      }
      case 'check_direction': {
        if (this.ticks.length < 2) return true
        const prev = this.ticks[this.ticks.length - 2]
        const cur = this.ticks[this.ticks.length - 1]
        return f.DIRECTION === 'fall' ? cur < prev : cur > prev
      }
      case 'last_4_pattern':
        return this.ticks.slice(-4).map(getLastDigit).join('')
      case 'confidence_score': {
        const last = this.ticks.slice(-20).map(getLastDigit)
        if (!last.length) return 75
        const evens = last.filter((d) => d % 2 === 0).length
        return Math.round(50 + Math.abs(evens - last.length / 2) * 3)
      }

      // ── FORM BUILDER QUERIES ──
      case 'form_query': {
        const key = String(f.FIELD || 'Field Name').trim()
        return this.formFields[key] ?? 0
      }

      // ── ANALYSIS > TICKS ADVANCED ──
      case 'ticks_list':
        return this.ticks.slice()
      case 'ticks_string_list':
        return this.ticks.map((t) => Number(t).toFixed(3))
      case 'last_color_ticks':
        return this.ticks.map((t, i) => (i === 0 ? 'gray' : t > this.ticks[i - 1] ? 'green' : t < this.ticks[i - 1] ? 'red' : 'gray'))
      case 'last_digit_list':
        return this.ticks.map(getLastDigit)
      case 'last_color_digits':
        return this.ticks.map((t, i) => {
          const d = getLastDigit(t)
          return i === 0 ? 'gray' : t > this.ticks[i - 1] ? `green:${d}` : `red:${d}`
        })
      case 'check_digit_color_pattern': {
        const inList = (await this.evalValue(inp.INPUT_LIST, ctx)) || []
        const pat = (await this.evalValue(inp.DIGIT_COLOR_LIST, ctx)) || []
        if (!Array.isArray(inList) || !Array.isArray(pat) || pat.length === 0 || inList.length < pat.length) return false
        const tail = inList.slice(-pat.length)
        return pat.every((p, idx) => String(tail[idx]) === String(p))
      }

      // ── ANALYSIS > CANDLES ──
      case 'candles_list':
        return this._getCandles(f.INTERVAL || 'Default')
      case 'candles_make_list': {
        const cs = this._getCandles(f.INTERVAL || 'Default')
        const fld = String(f.FIELD || 'Open').toLowerCase()
        return cs.map((c) => Number(c[fld] ?? c.open))
      }
      case 'candles_get_from_end': {
        const cs = this._getCandles(f.INTERVAL || 'Default')
        const idxFromEnd = Math.max(1, Number(await this.evalValue(inp.INDEX, ctx)) || 1)
        return cs[Math.max(0, cs.length - idxFromEnd)] || cs[cs.length - 1]
      }
      case 'candles_read_field': {
        const cs = this._getCandles(f.INTERVAL || 'Default')
        const idxFromEnd = Math.max(1, Number(await this.evalValue(inp.INDEX, ctx)) || 1)
        const candle = cs[Math.max(0, cs.length - idxFromEnd)] || cs[cs.length - 1]
        const fld = String(f.FIELD || 'Open').toLowerCase()
        return Number(candle?.[fld] ?? candle?.open ?? 0)
      }
      case 'candle_colors':
        return this._getCandles(f.INTERVAL || 'Default').map((c) => (c.close >= c.open ? 'green' : 'red'))
      case 'is_candle_black': {
        const candle = (await this.evalValue(inp.CANDLE, ctx)) || this._getCandles('Default').slice(-1)[0]
        return Boolean(candle && candle.close < candle.open)
      }

      // ── ANALYSIS > CANDLE PATTERNS BETA ──
      case 'candle_pattern_signal': {
        const t = (await this.evalValue(inp.TARGET, ctx)) || this._getCandles('Default')
        return detectPatternsOnCandles(t).signal
      }
      case 'candle_detected_pattern': {
        const t = (await this.evalValue(inp.TARGET, ctx)) || this._getCandles('Default')
        return detectPatternsOnCandles(t).primary
      }
      case 'candle_all_patterns': {
        const t = (await this.evalValue(inp.TARGET, ctx)) || this._getCandles('Default')
        return detectPatternsOnCandles(t).patterns
      }
      case 'candle_is_pattern': {
        const t = (await this.evalValue(inp.TARGET, ctx)) || this._getCandles('Default')
        return detectPatternsOnCandles(t).patterns.includes(f.PATTERN || 'Bullish Marubozu')
      }
      case 'candle_body_size':
      case 'candle_range':
      case 'candle_upper_shadow':
      case 'candle_lower_shadow':
      case 'candle_body_pct':
      case 'candle_midpoint':
      case 'candle_body_top':
      case 'candle_body_bottom': {
        const raw = (await this.evalValue(inp.TARGET, ctx)) || this._getCandles('Default').slice(-1)[0]
        const c = Array.isArray(raw) ? raw[raw.length - 1] : raw
        if (!c) return 0
        const body = Math.abs(c.close - c.open)
        const range = Math.max(1e-9, c.high - c.low)
        switch (blk.type) {
          case 'candle_body_size': return +body.toFixed(5)
          case 'candle_range': return +(c.high - c.low).toFixed(5)
          case 'candle_upper_shadow': return +(c.high - Math.max(c.open, c.close)).toFixed(5)
          case 'candle_lower_shadow': return +(Math.min(c.open, c.close) - c.low).toFixed(5)
          case 'candle_body_pct': return +((body / range) * 100).toFixed(2)
          case 'candle_midpoint': return +((c.high + c.low) / 2).toFixed(5)
          case 'candle_body_top': return Math.max(c.open, c.close)
          case 'candle_body_bottom': return Math.min(c.open, c.close)
          default: return 0
        }
      }
      case 'candle_is_doji': {
        const raw = (await this.evalValue(inp.CANDLE, ctx)) || this._getCandles('Default').slice(-1)[0]
        const c = Array.isArray(raw) ? raw[raw.length - 1] : raw
        const thresh = Number(await this.evalValue(inp.THRESHOLD, ctx)) || 10
        if (!c) return false
        const pct = (Math.abs(c.close - c.open) / Math.max(1e-9, c.high - c.low)) * 100
        return pct <= thresh
      }
      case 'candle_trend_direction': {
        const raw = (await this.evalValue(inp.TARGET, ctx)) || this._getCandles('Default')
        const cs = Array.isArray(raw) ? raw : [raw]
        if (cs.length < 2) return 'sideways'
        const last = cs[cs.length - 1], prev = cs[cs.length - 2]
        return last.close > prev.close ? 'up' : last.close < prev.close ? 'down' : 'sideways'
      }
      case 'candle_consec_bullish':
      case 'candle_consec_bearish': {
        const raw = (await this.evalValue(inp.TARGET, ctx)) || this._getCandles('Default')
        const cs = Array.isArray(raw) ? raw : [raw]
        let count = 0
        const wantBull = blk.type === 'candle_consec_bullish'
        for (let idx = cs.length - 1; idx >= 0; idx--) {
          const ok = wantBull ? cs[idx].close > cs[idx].open : cs[idx].close < cs[idx].open
          if (!ok) break
          count += 1
        }
        return count
      }
      case 'candle_has_gap_up':
      case 'candle_has_gap_down': {
        const prev = await this.evalValue(inp.PREV, ctx)
        const curr = await this.evalValue(inp.CURR, ctx)
        if (!prev || !curr) return false
        return blk.type === 'candle_has_gap_up' ? curr.low > prev.high : curr.high < prev.low
      }
      case 'candle_engulfs':
      case 'candle_contains': {
        const outer = await this.evalValue(inp.OUTER, ctx)
        const inner = await this.evalValue(inp.INNER, ctx)
        if (!outer || !inner) return false
        if (blk.type === 'candle_contains') return outer.high >= inner.high && outer.low <= inner.low
        return Math.max(outer.open, outer.close) >= Math.max(inner.open, inner.close) && Math.min(outer.open, outer.close) <= Math.min(inner.open, inner.close)
      }
      case 'candle_avg_body_size':
      case 'candle_avg_range':
      case 'candle_highest_high':
      case 'candle_lowest_low': {
        const raw = (await this.evalValue(inp.TARGET, ctx)) || this._getCandles('Default')
        const cs = Array.isArray(raw) ? raw : [raw]
        if (!cs.length) return 0
        if (blk.type === 'candle_highest_high') return Math.max(...cs.map((c) => c.high))
        if (blk.type === 'candle_lowest_low') return Math.min(...cs.map((c) => c.low))
        if (blk.type === 'candle_avg_range') return +(cs.reduce((s, c) => s + (c.high - c.low), 0) / cs.length).toFixed(5)
        return +(cs.reduce((s, c) => s + Math.abs(c.close - c.open), 0) / cs.length).toFixed(5)
      }

      // ── ANALYSIS > INDICATORS (Momentum, Volatility, Moving Averages, Other) & TREND ──
      case 'ind_sma':
      case 'ind_ema':
      case 'ind_rsi':
      case 'ind_bollinger':
      case 'indicator_sma':
      case 'indicator_ema':
      case 'indicator_rsi':
      case 'indicator_bb': {
        const raw = (await this.evalValue(inp.INPUT, ctx)) || this.ticks
        const nums = Array.isArray(raw) ? raw.map(Number).filter((x) => !Number.isNaN(x)) : this.ticks
        const period = Math.max(2, Number(await this.evalValue(inp.PERIOD_VAL, ctx)) || Number(f.PERIOD) || 14)
        const slice = nums.slice(-period)
        if (!slice.length) return 0
        const sma = slice.reduce((s, v) => s + v, 0) / slice.length
        if (blk.type === 'ind_sma' || blk.type === 'indicator_sma') return +sma.toFixed(4)
        if (blk.type === 'ind_ema' || blk.type === 'indicator_ema') {
          const k = 2 / (period + 1)
          let ema = slice[0]
          for (let j = 1; j < slice.length; j++) ema = slice[j] * k + ema * (1 - k)
          return +ema.toFixed(4)
        }
        if (blk.type === 'ind_rsi' || blk.type === 'indicator_rsi') {
          let gains = 0, losses = 0
          for (let j = 1; j < slice.length; j++) {
            const diff = slice[j] - slice[j - 1]
            if (diff > 0) gains += diff
            else losses += Math.abs(diff)
          }
          if (losses === 0) return 100
          return +(100 - 100 / (1 + gains / losses)).toFixed(2)
        }
        const std = Math.sqrt(slice.reduce((s, v) => s + Math.pow(v - sma, 2), 0) / slice.length)
        if (f.BAND === 'Upper') return +(sma + 2 * std).toFixed(4)
        if (f.BAND === 'Lower') return +(sma - 2 * std).toFixed(4)
        return +sma.toFixed(4)
      }
      case 'ind_macd': {
        const nums = this.ticks.length ? this.ticks : [1000]
        const ema = (arr, p) => {
          const k = 2 / (p + 1)
          let e = arr[0]
          for (let j = 1; j < arr.length; j++) e = arr[j] * k + e * (1 - k)
          return e
        }
        return +(ema(nums.slice(-12), 12) - ema(nums.slice(-26), 26)).toFixed(4)
      }
      case 'ind_williams_r': {
        const slice = this.ticks.slice(-14)
        if (!slice.length) return -50
        const hi = Math.max(...slice), lo = Math.min(...slice), cl = slice[slice.length - 1]
        if (hi === lo) return -50
        return +(((hi - cl) / (hi - lo)) * -100).toFixed(2)
      }
      case 'ind_aroon': {
        const slice = this.ticks.slice(-14)
        if (!slice.length) return 50
        const hiIdx = slice.indexOf(Math.max(...slice))
        const loIdx = slice.indexOf(Math.min(...slice))
        const idx = f.MODE === 'Down' ? loIdx : hiIdx
        return +(((idx + 1) / slice.length) * 100).toFixed(2)
      }
      case 'ind_atr': {
        const cs = this._getCandles('Default').slice(-14)
        if (!cs.length) return 0
        return +(cs.reduce((s, c) => s + (c.high - c.low), 0) / cs.length).toFixed(5)
      }
      case 'ind_donchian': {
        const slice = this.ticks.slice(-20)
        if (!slice.length) return 0
        const hi = Math.max(...slice), lo = Math.min(...slice)
        if (f.BAND === 'Lower') return lo
        if (f.BAND === 'Middle') return +((hi + lo) / 2).toFixed(4)
        return hi
      }
      case 'ind_cross_detector': {
        const a = Number(await this.evalValue(inp.A, ctx)) || 0
        const b = Number(await this.evalValue(inp.B, ctx)) || 0
        return f.MODE === 'Below' ? a < b : a > b
      }
      case 'ind_digit_stats': {
        const counts = Array(10).fill(0)
        const digits = this.ticks.slice(-(Number(f.COUNT) || 50)).map(getLastDigit)
        digits.forEach((d) => { counts[d] = (counts[d] || 0) + 1 })
        return counts
      }
      case 'ind_digit_stats_query': {
        const counts = Array(10).fill(0)
        const digits = this.ticks.slice(-50).map(getLastDigit)
        digits.forEach((d) => { counts[d] = (counts[d] || 0) + 1 })
        if (f.MODE === 'Most Frequent') return counts.indexOf(Math.max(...counts))
        if (f.MODE === 'Frequency %') {
          const maxC = Math.max(...counts)
          return digits.length ? +((maxC / digits.length) * 100).toFixed(1) : 10
        }
        return counts.indexOf(Math.min(...counts))
      }
      case 'ind_pivot_points': {
        const cs = this._getCandles('Default')
        const c = cs[cs.length - 1]
        if (!c) return 0
        const pp = (c.high + c.low + c.close) / 3
        if (f.LEVEL === 'R1') return +(2 * pp - c.low).toFixed(4)
        if (f.LEVEL === 'S1') return +(2 * pp - c.high).toFixed(4)
        return +pp.toFixed(4)
      }
      case 'ind_worm':
      case 'ind_worm_query': {
        const last = this.ticks.slice(-5)
        if (last.length < 2) return 'blue'
        const up = last[last.length - 1] > last[0]
        return up ? 'blue' : 'red'
      }
      case 'ind_fractal_chaos': {
        const cs = this._getCandles('Default').slice(-5)
        if (!cs.length) return 0
        return f.BAND === 'Low' ? Math.min(...cs.map((c) => c.low)) : Math.max(...cs.map((c) => c.high))
      }
      case 'trend_strength': {
        const last = this.ticks.slice(-10)
        if (last.length < 2) return 50
        let up = 0
        for (let j = 1; j < last.length; j++) if (last[j] > last[j - 1]) up += 1
        return Math.round((up / (last.length - 1)) * 100)
      }

      // ── LABS BETA QUERIES ──
      case 'labs_market_symbols':
        return this.ast?.tradeDef?.symbol || 'R_10'
      case 'labs_trade_setup_query': {
        const setup = this.labsSetup || { symbol: this.ast?.tradeDef?.symbol || 'R_10', contract: 'CALL', duration: this.tradeOptions.duration }
        if (f.QUERY === 'Contract') return setup.contract
        if (f.QUERY === 'Duration') return setup.duration
        if (f.QUERY === 'Stake') return this.tradeOptions.stake
        return setup.symbol
      }

      // ── VIRTUAL HOOK QUERIES ──
      case 'vh_start_when_val':
        return f.START_WHEN === 'Win' ? 'win' : 'loss'
      case 'vh_query': {
        switch (f.QUERY) {
          case 'Trigger': return Number(this.virtualHook.trigger || 1)
          case 'Fixed Stake': return Number(this.virtualHook.fixedStake || 0.5)
          case 'State': return this.virtualHook.enabled ? 'Enabled' : 'Disabled'
          case 'Active Account': return this.virtualHook.activeAccount || 'Main'
          default: return this.virtualHook.startWhen || 'loss'
        }
      }
      case 'vh_active_account':
        return this.virtualHook.activeAccount || 'Main'
      case 'vh_account_changed':
        return Boolean(this.virtualHook.accountChanged)
      case 'vh_last_purchase_main':
        return Boolean(this.virtualHook.lastPurchaseMain)

      // ── TOOLS > TIME & MISC VALUES ──
      case 'time_epoch':
        return Math.floor(Date.now() / 1000)
      case 'time_to_timestamp': {
        const str = String((await this.evalValue(inp.DATE_STR, ctx)) ?? '').trim()
        const ms = Date.parse(str.replace(' ', 'T'))
        return Number.isNaN(ms) ? Math.floor(Date.now() / 1000) : Math.floor(ms / 1000)
      }
      case 'time_to_datetime': {
        const ep = Number(await this.evalValue(inp.EPOCH, ctx)) || Math.floor(Date.now() / 1000)
        return new Date(ep * 1000).toISOString().replace('T', ' ').slice(0, 19)
      }
      case 'misc_balance':
        return f.TYPE === 'number' ? Number(this.accountBalance) : Number(this.accountBalance).toFixed(2)
      case 'misc_total_profit':
        return Number(this.sessionStats.profit || 0)
      case 'misc_num_runs':
        return Number(this.sessionStats.runs || 0)

      default:
        return null
    }
  }
}
