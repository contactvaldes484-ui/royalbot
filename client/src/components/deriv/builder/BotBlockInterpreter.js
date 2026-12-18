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

export class BotBlockInterpreter {
  constructor(ast, callbacks = {}) {
    this.ast = ast
    this.onLog = callbacks.onLog || (() => {})
    this.onNotify = callbacks.onNotify || (() => {})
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

  async runOnceAtStart() {
    // Parse Skills
    const skillBlocks = this.ast?.skills || []
    this.skills.sequential = skillBlocks.some((s) => s.type === 'sequential_skill') || skillBlocks.length === 0
    this.skills.multiContract = skillBlocks.some((s) => s.type === 'multi_contract_skill')

    const ctx = { depth: 0 }
    await this.execStack(this.ast?.runOnce || [], ctx)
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
    }
    await this.execStack(this.ast?.beforePurchase || [], ctx)
    return {
      contractType: ctx.purchasedContract,
      restartOptions: ctx.restartOptions,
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
    }
    await this.execStack(this.ast?.afterPurchase || [], ctx)
    return {
      tradeAgain: ctx.tradeAgain,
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

        if (isWin) {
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
          compoundLevel: p.compoundLevel ?? 0,
          factor: p.factor ?? 2.2,
          startAfterLoss: p.startAfterLoss ?? 1,
          split: p.split ?? 1,
          maxLevel: p.maxLevel ?? 5,
          resetOnMaxLevel: p.resetOnMaxLevel ?? true,
          stopLossGuard: p.stopLossGuard ?? false,
          currentStake: inv,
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

      default:
        return null
    }
  }
}
