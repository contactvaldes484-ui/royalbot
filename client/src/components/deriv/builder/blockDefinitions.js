// Complete DBot / Blockly block catalog matching all 15 reference screenshots
// Kinds: 'statement' (connects inside stacks), 'value' (connects into value puzzle sockets),
//        'skill' (connects into Skills slot), 'floating' (procedure/workspace top-level)

let _uid = 1
export function uid(prefix = 'blk') {
  _uid += 1
  return `${prefix}_${Date.now().toString(36)}_${_uid}`
}

export function cloneBlock(block) {
  const copy = JSON.parse(JSON.stringify(block))
  const reId = (node) => {
    if (!node || typeof node !== 'object') return node
    if (node.id) node.id = uid(node.type || 'b')
    if (node.inputs) {
      Object.keys(node.inputs).forEach((k) => {
        if (node.inputs[k]) reId(node.inputs[k])
      })
    }
    if (node.stacks) {
      Object.keys(node.stacks).forEach((k) => {
        if (Array.isArray(node.stacks[k])) node.stacks[k].forEach(reId)
      })
    }
    return node
  }
  return reId(copy)
}

export const BLOCK_COLORS = {
  root: { bg: '#262b33', border: '#171a20', pill: '#aab4c0', text: '#ffffff' },
  logic: { bg: '#0c7cd5', border: '#085b9e', pill: '#9ed0f7', text: '#ffffff' },
  math: { bg: '#0984a3', border: '#066078', pill: '#9ad8e8', text: '#ffffff' },
  text: { bg: '#5a6878', border: '#414c59', pill: '#c4cdd6', text: '#ffffff' },
  list: { bg: '#009688', border: '#006e63', pill: '#95ded6', text: '#ffffff' },
  variable: { bg: '#4b596b', border: '#343e4d', pill: '#bcc7d4', text: '#ffffff' },
  function: { bg: '#7c3aed', border: '#5b21b6', pill: '#d8b4fe', text: '#ffffff' },
  loop: { bg: '#1572d6', border: '#0e529c', pill: '#a6d0fa', text: '#ffffff' },
  trade_options: { bg: '#4e6d7a', border: '#38505a', pill: '#b8ccd4', text: '#ffffff' },
  virtual_hook: { bg: '#64748b', border: '#d97706', pill: '#cbd5e1', text: '#ffffff' },
  before_purchase: { bg: '#2b8ae2', border: '#1b64a8', pill: '#a9d3fa', text: '#ffffff' },
  during_purchase: { bg: '#2c9b46', border: '#1e7031', pill: '#a3e6b3', text: '#ffffff' },
  after_purchase: { bg: '#f97316', border: '#c2410c', pill: '#fed7aa', text: '#ffffff' },
  smart_risk: { bg: '#0f7063', border: '#094c43', pill: '#9ed4cc', text: '#ffffff' },
  smart_risk_dark: { bg: '#09554b', border: '#063d35', pill: '#9ed4cc', text: '#ffffff' },
  skill: { bg: '#1f2937', border: '#b45309', pill: '#374151', text: '#fbbf24' },
  notify: { bg: '#79828f', border: '#5a616b', pill: '#cbd2da', text: '#ffffff' },
  analysis: { bg: '#0284c7', border: '#0369a1', pill: '#bae6fd', text: '#ffffff' },
  neuronal: { bg: '#6d28d9', border: '#4c1d95', pill: '#ddd6fe', text: '#ffffff' },
  slate_analysis: { bg: '#6d7b8c', border: '#4d5866', pill: '#cdd6e0', text: '#ffffff' },
  form_dark: { bg: '#262b33', border: '#171a20', pill: '#aab4c0', text: '#ffffff' },
  form_field: { bg: '#4e5d70', border: '#384454', pill: '#c0cad6', text: '#ffffff' },
  indicator_green: { bg: '#47a447', border: '#357a38', pill: '#dcfce7', text: '#ffffff' },
  control_stop: { bg: '#10b981', border: '#047857', pill: '#d1fae5', text: '#ffffff' },
}

export const TOOLBOX_TREE = [
  { id: 'logic', label: 'Logic' },
  { id: 'math', label: 'Math' },
  { id: 'text', label: 'Text' },
  {
    id: 'advanced',
    label: 'Advanced',
    children: [
      { id: 'adv_list', label: 'List' },
      { id: 'adv_variable', label: 'Variable' },
      { id: 'adv_functions', label: 'Functions' },
      { id: 'adv_loop', label: 'Loop' },
    ],
  },
  {
    id: 'elements',
    label: 'Elements',
    children: [
      { id: 'el_trade_def', label: 'Trade Definition' },
      { id: 'el_before', label: 'Before Purchase' },
      {
        id: 'el_during',
        label: 'During Purchase',
        children: [{ id: 'el_accumulator', label: 'Accumulator' }],
      },
      { id: 'el_after', label: 'After Purchase' },
    ],
  },
  { id: 'skills', label: 'Skills' },
  { id: 'form_builder', label: 'Form Builder' },
  {
    id: 'analysis',
    label: 'Analysis',
    children: [
      {
        id: 'ana_ticks',
        label: 'Ticks',
        children: [{ id: 'ana_ticks_adv', label: 'Advanced' }],
      },
      { id: 'ana_candles', label: 'Candles' },
      {
        id: 'ana_patterns',
        label: 'Candle Patterns',
        badge: 'BETA',
        children: [
          { id: 'cp_detection', label: 'Detection' },
          { id: 'cp_geometry', label: 'Geometry' },
          { id: 'cp_trend', label: 'Trend' },
          { id: 'cp_gap', label: 'Gap & Relationship' },
          { id: 'cp_stats', label: 'Stats' },
        ],
      },
      {
        id: 'ana_indicators',
        label: 'Indicators',
        children: [
          { id: 'ind_momentum', label: 'Momentum' },
          { id: 'ind_volatility', label: 'Volatility' },
          { id: 'ind_ma', label: 'Moving Averages' },
          { id: 'ind_other', label: 'Other' },
        ],
      },
      { id: 'ana_trend', label: 'Trend' },
    ],
  },
  {
    id: 'neuronal',
    label: 'Neuronal',
    children: [
      { id: 'neu_mm', label: 'Money Management' },
      { id: 'neu_queries', label: 'Queries' },
      {
        id: 'neu_vh',
        label: 'Virtual Hook',
        children: [{ id: 'neu_vh_adv', label: 'Advanced' }],
      },
    ],
  },
  { id: 'divider_1', divider: true },
  {
    id: 'tools',
    label: 'Tools',
    children: [
      { id: 'tools_time', label: 'Time' },
      { id: 'tools_misc', label: 'Misc.' },
    ],
  },
  { id: 'divider_2', divider: true },
  { id: 'control', label: 'Control' },
  { id: 'labs', label: 'Labs', badge: 'BETA' },
]

// Factory creating fresh block instances by type
export function createBlock(type, overrides = {}) {
  const base = (kind, colorGroup, fields = {}, inputs = {}, stacks = {}, extra = {}) => {
    const mergedFields = { ...fields, ...(overrides.fields || {}) }
    for (const k of Object.keys(fields)) {
      if (overrides[k] !== undefined) mergedFields[k] = overrides[k]
    }
    return {
      id: uid(type),
      type,
      kind,
      colorGroup,
      fields: mergedFields,
      inputs: { ...inputs, ...(overrides.inputs || {}) },
      stacks: { ...stacks, ...(overrides.stacks || {}) },
      ...extra,
    }
  }

  switch (type) {
    // ── LOGIC (Capture 1) ──
    case 'controls_if':
      return base('statement', 'logic', { hasElseIf: false, hasElse: false }, { IF0: null, ELSEIF0: null }, { DO0: [], DO_ELSEIF0: [], ELSE: [] })
    case 'logic_compare':
      return base('value', 'logic', { OP: 'EQ' }, { A: null, B: null })
    case 'logic_operation':
      return base('value', 'logic', { OP: 'AND' }, { A: null, B: null })
    case 'logic_negate':
      return base('value', 'logic', {}, { BOOL: null })
    case 'logic_boolean':
      return base('value', 'logic', { BOOL: 'TRUE' })
    case 'logic_null':
      return base('value', 'logic')
    case 'logic_ternary':
      return base('value', 'logic', {}, { IF: null, THEN: null, ELSE: null })

    // ── MATH (Captures 2 & 3) ──
    case 'math_number':
      return base('value', 'math', { NUM: overrides.NUM ?? 1 })
    case 'math_arithmetic':
      return base('value', 'math', { OP: 'ADD' }, { A: null, B: null })
    case 'math_single':
      return base('value', 'math', { OP: 'ROOT' }, { NUM: null })
    case 'math_trig':
      return base('value', 'math', { OP: 'SIN' }, { NUM: null })
    case 'math_constant':
      return base('value', 'math', { CONSTANT: 'PI' })
    case 'math_number_property':
      return base('value', 'math', { PROPERTY: 'EVEN' }, { NUMBER_TO_CHECK: null, DIVISOR: null })
    case 'math_change':
      return base('statement', 'variable', { VAR: 'item' }, { DELTA: createBlock('math_number', { NUM: 1 }) })
    case 'math_round':
      return base('value', 'math', { OP: 'ROUND' }, { NUM: null })
    case 'math_on_list':
      return base('value', 'math', { OP: 'SUM' }, { LIST: null })
    case 'math_modulo':
      return base('value', 'math', {}, { DIVIDEND: null, DIVISOR: null })
    case 'math_constrain':
      return base('value', 'math', {}, { VALUE: null, LOW: null, HIGH: null })
    case 'math_random_int':
      return base('value', 'math', {}, { FROM: null, TO: null })
    case 'math_random_float':
      return base('value', 'math')

    // ── TEXT (Capture 4) ──
    case 'text':
      return base('value', 'text', { TEXT: overrides.TEXT ?? '' })
    case 'text_join':
      return base('value', 'text', { ITEM_COUNT: 2 }, { ADD0: null, ADD1: null })
    case 'text_append':
      return base('statement', 'text', { VAR: 'item' }, { TEXT: null })
    case 'text_length':
      return base('value', 'text', {}, { VALUE: null })
    case 'text_isEmpty':
      return base('value', 'text', {}, { VALUE: null })
    case 'text_indexOf':
      return base('value', 'text', { END: 'FIRST' }, { VALUE: null, FIND: null })
    case 'text_charAt':
      return base('value', 'text', { WHERE: 'FROM_START' }, { VALUE: null, AT: null })
    case 'text_getSubstring':
      return base('value', 'text', { WHERE1: 'FROM_START', WHERE2: 'FROM_START' }, { STRING: null, AT1: null, AT2: null })
    case 'text_changeCase':
      return base('value', 'text', { CASE: 'UPPERCASE' }, { TEXT: null })
    case 'text_print':
      return base('statement', 'notify', {}, { TEXT: createBlock('text', { TEXT: overrides.TEXT ?? 'Bot Stopped' }) })

    // ── ADVANCED > LIST (Capture 5) ──
    case 'lists_create_with':
      return base('value', 'list', { ITEM_COUNT: 3 }, { ADD0: null, ADD1: null, ADD2: null })
    case 'lists_repeat':
      return base('value', 'list', {}, { ITEM: null, NUM: null })
    case 'lists_length':
      return base('value', 'list', {}, { VALUE: null })
    case 'lists_isEmpty':
      return base('value', 'list', {}, { VALUE: null })
    case 'lists_indexOf':
      return base('value', 'list', { END: 'FIRST' }, { VALUE: null, FIND: null })
    case 'lists_getIndex':
      return base('value', 'list', { MODE: 'GET', WHERE: 'FROM_START' }, { VALUE: null, AT: null })
    case 'lists_setIndex':
      return base('statement', 'list', { MODE: 'SET', WHERE: 'FROM_START' }, { LIST: null, AT: null, TO: null })
    case 'lists_getSublist':
      return base('value', 'list', { WHERE1: 'FROM_START', WHERE2: 'FROM_START' }, { LIST: null, AT1: null, AT2: null })
    case 'lists_sort':
      return base('value', 'list', { TYPE: 'NUMERIC', DIRECTION: '1' }, { LIST: null })
    case 'lists_split':
      return base('value', 'list', { MODE: 'SPLIT' }, { INPUT: null, DELIM: createBlock('text', { TEXT: ',' }) })

    // ── ADVANCED > VARIABLE (Capture 6) ──
    case 'variables_set':
      return base('statement', 'variable', { VAR: overrides.VAR ?? 'smartRisk' }, { VALUE: overrides.VALUE ?? null })
    case 'variables_get':
      return base('value', 'variable', { VAR: overrides.VAR ?? 'smartRisk' })

    // ── ADVANCED > FUNCTIONS (Capture 7) ──
    case 'procedures_defnoreturn':
      return base('floating', 'function', { NAME: overrides.NAME ?? 'do something', PARAMS: '' }, {}, { STACK: [] })
    case 'procedures_defreturn':
      return base('floating', 'function', { NAME: overrides.NAME ?? 'do something', PARAMS: '' }, { RETURN: null }, { STACK: [] })
    case 'procedures_ifreturn':
      return base('statement', 'function', {}, { CONDITION: null, VALUE: null })
    case 'procedures_call':
      return base(overrides.hasReturn ? 'value' : 'statement', 'function', { NAME: overrides.NAME ?? 'do something' }, { ARG0: null })

    // ── ADVANCED > LOOP (Capture 8) ──
    case 'controls_repeat_ext':
      return base('statement', 'loop', {}, { TIMES: null }, { DO: [] })
    case 'controls_repeat':
      return base('statement', 'loop', { TIMES: 10 }, {}, { DO: [] })
    case 'controls_whileUntil':
      return base('statement', 'loop', { MODE: 'WHILE' }, { BOOL: null }, { DO: [] })
    case 'controls_for':
      return base('statement', 'loop', { VAR: 'i' }, { FROM: null, TO: null, BY: null }, { DO: [] })
    case 'controls_forEach':
      return base('statement', 'loop', { VAR: 'i' }, { LIST: null }, { DO: [] })
    case 'controls_flow_statements':
      return base('statement', 'loop', { FLOW: 'BREAK' })

    // ── ELEMENTS > TRADE DEFINITION (Captures 9 & 10) ──
    case 'trade_definition_tradeoptions':
      return base('statement', 'trade_options', { DURATIONTYPE: overrides.DURATIONTYPE ?? 't' }, {
        DURATION: overrides.DURATION ?? createBlock('math_number', { NUM: 5 }),
        AMOUNT: overrides.AMOUNT ?? null,
        PREDICTION: null,
      })
    case 'trade_definition_tradeoptions_payout':
      return base('statement', 'trade_options', { DURATIONTYPE: 't' }, {
        DURATION: createBlock('math_number', { NUM: 5 }),
        PAYOUT: createBlock('math_number', { NUM: 10 }),
      })
    case 'take_profit_usd':
      return base('statement', 'trade_options', {}, { AMOUNT: createBlock('math_number', { NUM: 5 }) })
    case 'virtual_hook':
      return base('statement', 'virtual_hook', {
        START_WHEN: 'loss',
        STATE: 'enabled',
      }, {
        TRIGGER: createBlock('math_number', { NUM: 1 }),
        FIXED_STAKE: createBlock('math_number', { NUM: 0.5 }),
        MAX_NEGATIVE_STREAK: createBlock('math_number', { NUM: 0 }),
        AFTER_WIN_TOLERANCE: createBlock('math_number', { NUM: 0 }),
        AFTER_WIN_MAX_POS_STREAK: createBlock('math_number', { NUM: 0 }),
        AFTER_WIN_MAX_TRADES: createBlock('math_number', { NUM: 0 }),
      })

    // ── ELEMENTS > BEFORE PURCHASE (Capture 11) ──
    case 'purchase':
      return base('statement', 'before_purchase', { PURCHASE_LIST: overrides.PURCHASE_LIST ?? 'CALL' })
    case 'payout':
      return base('value', 'before_purchase', { TYPE: 'CALL' })
    case 'ask_price':
      return base('value', 'before_purchase', { TYPE: 'CALL' })
    case 'restart_trade_options':
      return base('statement', 'before_purchase')

    // ── ELEMENTS > DURING PURCHASE (Capture 12) ──
    case 'sell_is_available':
      return base('value', 'during_purchase')
    case 'sell_pl':
      return base('value', 'during_purchase')
    case 'sell_at_market':
      return base('statement', 'during_purchase')

    // ── ELEMENTS > DURING PURCHASE > ACCUMULATOR (Capture 13) ──
    case 'accu_current_payout':
      return base('value', 'during_purchase')
    case 'accu_payout_multiple':
      return base('value', 'during_purchase')
    case 'accu_tick_count':
      return base('value', 'during_purchase')
    case 'accu_dist_high_barrier':
      return base('value', 'during_purchase')
    case 'accu_dist_low_barrier':
      return base('value', 'during_purchase')
    case 'accu_barrier_width':
      return base('value', 'during_purchase')

    // ── ELEMENTS > AFTER PURCHASE (Capture 14) ──
    case 'contract_check_result':
      return base('value', 'after_purchase', { CHECK_RESULT: 'win' })
    case 'read_details':
      return base('value', 'after_purchase', { DETAIL_INDEX: '1' }) // deal reference id / profit / stake / ...
    case 'smart_risk_result':
      return base('statement', 'smart_risk', { VAR: overrides.VAR ?? 'smartRisk' }, {
        TOLERANCE: createBlock('math_number', { NUM: 0.1 }),
      })
    case 'trade_again':
      return base('statement', 'after_purchase')

    // ── SKILLS (Capture 15) ──
    case 'sequential_skill':
      return base('skill', 'skill', { MODE: 'sequential' })
    case 'multi_contract_skill':
      return base('skill', 'skill', { MODE: 'multi_contract', BETA: true })
    case 'form_skill':
      return base('skill', 'skill', { MODE: 'form', LABEL: 'Custom Form' })

    // ── TOOLS: SMART RISK & NOTIFY ──
    case 'smart_risk_settings':
      return base('value', 'smart_risk', { MODE: 'Martingale' }, {
        INVESTMENT: createBlock('math_number', { NUM: 1 }),
        TAKE_PROFIT: createBlock('math_number', { NUM: 5 }),
        STOP_LOSS: createBlock('math_number', { NUM: 25 }),
        PARAMETERS: createBlock('smart_risk_params'),
      })
    case 'smart_risk_params':
      return base('value', 'smart_risk_dark', {
        RESET_ON_MAX_LEVEL: true,
        STOP_LOSS_GUARD: false,
      }, {
        COMPOUND_LEVEL: createBlock('math_number', { NUM: 0 }),
        FACTOR: createBlock('math_number', { NUM: 2.2 }),
        START_AFTER_LOSS: createBlock('math_number', { NUM: 1 }),
        SPLIT: createBlock('math_number', { NUM: 1 }),
        MAX_LEVEL: createBlock('math_number', { NUM: 5 }),
      })
    case 'smart_risk_query':
      return base('value', 'smart_risk', {
        QUERY: overrides.QUERY ?? 'Stake',
        VAR: overrides.VAR ?? 'smartRisk',
      })
    case 'notify':
      return base('statement', 'notify', {
        NOTIFICATION_TYPE: overrides.NOTIFICATION_TYPE ?? 'yellow',
        NOTIFICATION_SOUND: overrides.NOTIFICATION_SOUND ?? 'Silent',
      }, {
        MESSAGE: createBlock('text', { TEXT: overrides.TEXT ?? 'Waiting Result' }),
      })

    // ── ANALYSIS & NEURONAL & FORM BUILDER & TOOLS ──
    case 'last_digit':
      return base('value', 'analysis')
    case 'last_tick':
      return base('value', 'analysis')
    case 'tick_history_list':
      return base('value', 'analysis', {}, { COUNT: createBlock('math_number', { NUM: 10 }) })
    case 'check_direction':
      return base('value', 'analysis', { DIRECTION: 'rise' })
    case 'last_4_pattern':
      return base('value', 'neuronal')
    case 'confidence_score':
      return base('value', 'neuronal')

    // ── FORM BUILDER (Images 16-17) ──
    case 'form_builder_container':
      return base('floating', 'form_dark', { FORM_ID: '#U800', BETA: true }, {
        TITLE: createBlock('text', { TEXT: 'Mi bot' }),
        DESCRIPTION: createBlock('text', { TEXT: 'Descripción breve del bot' }),
      }, { FIELDS: [] })
    case 'form_field':
      return base('statement', 'form_field', { FIELD_TYPE: 'Number', BETA: true }, {
        LABEL: createBlock('text', { TEXT: 'Field Name' }),
        VALUE: createBlock('text', { TEXT: '0' }),
      })
    case 'form_separator':
      return base('statement', 'form_field', { TITLE: 'Sección', BETA: true })
    case 'form_text':
      return base('statement', 'form_field', { TEXT: '', BETA: true })
    case 'form_alert':
      return base('statement', 'form_field', { ALERT_TYPE: 'Warning', BETA: true }, {
        TITLE: createBlock('text', { TEXT: 'Alert title' }),
        MESSAGE: createBlock('text', { TEXT: 'Alert message' }),
      })
    case 'form_query':
      return base('value', 'form_field', { FIELD: 'Field Name', FORM: 'Active form', BETA: true })
    case 'form_input_field':
      return base('statement', 'variable', { VAR: 'customStake', LABEL: 'Stake Override ($)' }, { DEFAULT: createBlock('math_number', { NUM: 1 }) })

    // ── ANALYSIS > TICKS ADVANCED (Image 18) ──
    case 'ticks_list':
      return base('value', 'slate_analysis')
    case 'ticks_string_list':
      return base('value', 'slate_analysis')
    case 'last_color_ticks':
      return base('value', 'slate_analysis')
    case 'last_digit_list':
      return base('value', 'slate_analysis')
    case 'last_color_digits':
      return base('value', 'slate_analysis')
    case 'check_digit_color_pattern':
      return base('value', 'slate_analysis', {}, { INPUT_LIST: null, DIGIT_COLOR_LIST: null })

    // ── ANALYSIS > CANDLES (Image 19) ──
    case 'candles_list':
      return base('value', 'slate_analysis', { INTERVAL: 'Default' })
    case 'candles_make_list':
      return base('value', 'slate_analysis', { FIELD: 'Open', INTERVAL: 'Default' })
    case 'candles_get_from_end':
      return base('value', 'slate_analysis', { INTERVAL: 'Default' }, { INDEX: null })
    case 'candles_read_field':
      return base('value', 'slate_analysis', { FIELD: 'Open', INTERVAL: 'Default' }, { INDEX: null })
    case 'candle_colors':
      return base('value', 'slate_analysis', { INTERVAL: 'Default' })
    case 'is_candle_black':
      return base('value', 'slate_analysis', {}, { CANDLE: null })

    // ── ANALYSIS > CANDLE PATTERNS BETA (Images 20-24) ──
    case 'candle_pattern_signal':
    case 'candle_detected_pattern':
    case 'candle_all_patterns':
    case 'candle_body_size':
    case 'candle_range':
    case 'candle_upper_shadow':
    case 'candle_lower_shadow':
    case 'candle_body_pct':
    case 'candle_midpoint':
    case 'candle_body_top':
    case 'candle_body_bottom':
    case 'candle_trend_direction':
    case 'candle_consec_bullish':
    case 'candle_consec_bearish':
    case 'candle_avg_body_size':
    case 'candle_avg_range':
    case 'candle_highest_high':
    case 'candle_lowest_low':
      return base('value', 'slate_analysis', { BETA: true }, { TARGET: null })
    case 'candle_is_pattern':
      return base('value', 'slate_analysis', { PATTERN: 'Bullish Marubozu', BETA: true }, { TARGET: null })
    case 'candle_is_doji':
      return base('value', 'slate_analysis', { BETA: true }, { CANDLE: null, THRESHOLD: null })
    case 'candle_has_gap_up':
    case 'candle_has_gap_down':
      return base('value', 'slate_analysis', { BETA: true }, { PREV: null, CURR: null })
    case 'candle_engulfs':
    case 'candle_contains':
      return base('value', 'slate_analysis', { BETA: true }, { OUTER: null, INNER: null })

    // ── ANALYSIS > INDICATORS (Momentum, Volatility, Moving Averages, Other) & TREND ──
    case 'ind_rsi':
    case 'indicator_rsi':
      return base('value', 'indicator_green', { PERIOD: 14 }, { INPUT: null, PERIOD_VAL: createBlock('math_number', { NUM: 14 }) })
    case 'ind_macd':
      return base('value', 'indicator_green', { LINE: 'MACD' }, { INPUT: null })
    case 'ind_williams_r':
      return base('value', 'indicator_green', { PERIOD: 14 }, { INPUT: null })
    case 'ind_aroon':
      return base('value', 'indicator_green', { MODE: 'Up', PERIOD: 14 }, { INPUT: null })
    case 'ind_bollinger':
    case 'indicator_bb':
      return base('value', 'indicator_green', { BAND: 'Middle' }, { INPUT: null, PERIOD_VAL: createBlock('math_number', { NUM: 20 }) })
    case 'ind_atr':
      return base('value', 'indicator_green', { PERIOD: 14 }, { INPUT: null })
    case 'ind_donchian':
      return base('value', 'indicator_green', { BAND: 'Upper', PERIOD: 20 }, { INPUT: null })
    case 'ind_sma':
    case 'indicator_sma':
      return base('value', 'indicator_green', { PERIOD: 14 }, { INPUT: null, PERIOD_VAL: createBlock('math_number', { NUM: 14 }) })
    case 'ind_ema':
    case 'indicator_ema':
      return base('value', 'indicator_green', { PERIOD: 14 }, { INPUT: null, PERIOD_VAL: createBlock('math_number', { NUM: 14 }) })
    case 'ind_cross_detector':
      return base('value', 'indicator_green', { MODE: 'Above' }, { A: null, B: null })
    case 'ind_digit_stats':
      return base('value', 'indicator_green', { COUNT: 50 })
    case 'ind_digit_stats_query':
      return base('value', 'indicator_green', { MODE: 'Less Frequent' }, { INSTANCE: null, PARAMETERS: null })
    case 'ind_pivot_points':
      return base('value', 'indicator_green', { LEVEL: 'PP' })
    case 'ind_worm':
      return base('value', 'indicator_green', { PERIOD: 5 })
    case 'ind_worm_query':
      return base('value', 'indicator_green', { QUERY: 'Color' })
    case 'ind_fractal_chaos':
      return base('value', 'indicator_green', { BAND: 'High' })
    case 'trend_strength':
      return base('value', 'analysis')

    // ── CONTROL & LABS BETA (Images 5 & 6) ──
    case 'control_stop_bot':
      return base('statement', 'control_stop', { STATUS: 'Success' }, {
        REASON: createBlock('text', { TEXT: 'Bot Stopped' }),
      })
    case 'labs_trade_setup':
      return base('statement', 'form_dark', { SYMBOL: 'Use default', CONTRACT: 'Use default', DURATION_UNIT: 'ticks', BETA: true }, {
        DURATION: createBlock('math_number', { NUM: 5 }),
      })
    case 'labs_market_symbols':
      return base('value', 'form_dark', { CATEGORY: 'Synthetic Indices', SUBCATEGORY: 'Continuous Indices', BETA: true })
    case 'labs_trade_setup_query':
      return base('value', 'form_dark', { QUERY: 'Symbol', BETA: true }, { INSTANCE: null })
    case 'labs_engine':
      return base('floating', 'form_dark', { BETA: true }, {}, { DO: [] })
    case 'labs_purchase':
      return base('statement', 'before_purchase', { CONTRACT: 'CALL', BETA: true }, {
        STAKE: createBlock('math_number', { NUM: 1 }),
        TRADE: null,
      })
    case 'labs_back_to_engine':
      return base('statement', 'after_purchase', { BETA: true })

    // ── NEURONAL > MONEY MANAGEMENT MASANIELLO (Image 25) ──
    case 'smart_risk_masaniello':
      return base('value', 'smart_risk_dark', {}, {
        INITIAL_CAPITAL: createBlock('math_number', { NUM: 100 }),
        NUM_TRADES: createBlock('math_number', { NUM: 10 }),
        EXPECTED_WINS: createBlock('math_number', { NUM: 5 }),
        RISK_RATIO: createBlock('math_number', { NUM: 0.95 }),
      })

    // ── NEURONAL > VIRTUAL HOOK & ADVANCED (Images 27-28) ──
    case 'vh_reset':
      return base('statement', 'slate_analysis', { VAR: 'virtualHook' })
    case 'vh_start_when_val':
      return base('value', 'slate_analysis', { START_WHEN: 'Loss' })
    case 'vh_query':
      return base('value', 'slate_analysis', { QUERY: 'Start When', VAR: 'virtualHook' })
    case 'vh_change_by':
      return base('statement', 'slate_analysis', { FIELD: 'Start When', VAR: 'virtualHook' }, { VALUE: null })
    case 'vh_change_state':
      return base('statement', 'slate_analysis', { STATE: 'Enabled', VAR: 'virtualHook' })
    case 'vh_active_account':
    case 'vh_account_changed':
    case 'vh_last_purchase_main':
      return base('value', 'slate_analysis')
    case 'vh_change_active_account':
      return base('statement', 'slate_analysis', { ACCOUNT: 'Main', VAR: 'virtualHook' })
    case 'vh_account_wrap':
      return base('statement', 'slate_analysis', {}, { ACCOUNT: null })

    // ── TOOLS > TIME & MISC (Images 29-30) ──
    case 'time_epoch':
      return base('value', 'slate_analysis')
    case 'time_to_timestamp':
      return base('value', 'slate_analysis', {}, { DATE_STR: createBlock('text', { TEXT: 'yyyy-mm-dd hh:mm:ss' }) })
    case 'time_to_datetime':
      return base('value', 'slate_analysis', {}, { EPOCH: createBlock('time_epoch') })
    case 'time_run_after':
      return base('statement', 'slate_analysis', {}, { SECONDS: createBlock('math_number', { NUM: 1 }) }, { DO: [] })
    case 'misc_balance':
      return base('value', 'slate_analysis', { TYPE: 'string' })
    case 'misc_total_profit':
    case 'misc_num_runs':
      return base('value', 'slate_analysis')
    case 'notify_telegram':
      return base('statement', 'slate_analysis', {}, {
        TOKEN: createBlock('text', { TEXT: '' }),
        CHAT_ID: createBlock('text', { TEXT: '' }),
        MESSAGE: createBlock('text', { TEXT: '' }),
      })
    case 'misc_debug':
      return base('statement', 'slate_analysis', { LEVEL: 'info' }, {
        MESSAGE: createBlock('text', { TEXT: 'debug message' }),
        CHANNEL: null,
      })
    case 'misc_ignore_blocks':
      return base('statement', 'trade_options', {}, {}, { STACK: [] })

    default:
      return base('statement', 'notify')
  }
}

// Catalog entries shown in each Toolbox Flyout (matches all 30 screenshots in exact order)
export function getFlyoutBlocks(categoryId, customFunctions = []) {
  switch (categoryId) {
    case 'logic':
      return [
        { type: 'controls_if', label: 'if / do' },
        { type: 'logic_compare', label: '[ ] = [ ]' },
        { type: 'logic_operation', label: '[ ] and [ ]' },
        { type: 'logic_negate', label: 'not [ ]' },
        { type: 'logic_boolean', label: 'true / false' },
        { type: 'logic_null', label: 'null' },
        { type: 'logic_ternary', label: 'test / if true / if false' },
      ]
    case 'math':
      return [
        { type: 'math_number', label: '1' },
        { type: 'math_arithmetic', label: '[ ] + [ ]' },
        { type: 'math_single', label: 'square root [ ]' },
        { type: 'math_trig', label: 'sin [ ]' },
        { type: 'math_constant', label: 'π' },
        { type: 'math_number_property', label: '[ ] is even' },
        { type: 'math_change', label: 'change item by [ ]' },
        { type: 'math_round', label: 'round [ ]' },
        { type: 'math_on_list', label: 'sum of list [ ]' },
        { type: 'math_modulo', label: 'remainder of [ ] ÷ [ ]' },
        { type: 'math_constrain', label: 'constrain [ ] low [ ] high [ ]' },
        { type: 'math_random_int', label: 'random integer from [ ] to [ ]' },
        { type: 'math_random_float', label: 'random fraction' },
      ]
    case 'text':
      return [
        { type: 'text', label: '“ ”' },
        { type: 'text_join', label: 'create text with' },
        { type: 'text_append', label: 'to [item] append text' },
        { type: 'text_length', label: 'length of' },
        { type: 'text_isEmpty', label: '[ ] is empty' },
        { type: 'text_indexOf', label: 'in text [ ] find occurrence of text [ ]' },
        { type: 'text_charAt', label: 'in text [ ] get letter #' },
        { type: 'text_getSubstring', label: 'in text [ ] get substring from ... to ...' },
        { type: 'text_changeCase', label: 'to UPPER CASE' },
        { type: 'text_print', label: 'print “...”' },
      ]
    case 'adv_list':
      return [
        { type: 'lists_create_with', label: 'create list with' },
        { type: 'lists_repeat', label: 'create list with item [ ] repeated [ ] times' },
        { type: 'lists_length', label: 'length of' },
        { type: 'lists_isEmpty', label: '[ ] is empty' },
        { type: 'lists_indexOf', label: 'in list [ ] find occurrence of item [ ]' },
        { type: 'lists_getIndex', label: 'in list [ ] get # [ ]' },
        { type: 'lists_setIndex', label: 'in list [ ] set # [ ] as [ ]' },
        { type: 'lists_getSublist', label: 'in list [ ] get sub-list from # to #' },
        { type: 'lists_sort', label: 'sort list' },
        { type: 'lists_split', label: 'make list from text' },
      ]
    case 'adv_variable':
      return [
        { type: 'variables_set', label: 'set smartRisk to [ ]' },
        { type: 'math_change', label: 'change smartRisk by [ 1 ]' },
        { type: 'variables_get', label: 'smartRisk' },
      ]
    case 'adv_functions':
      return [
        { type: 'procedures_defnoreturn', label: 'to do something' },
        { type: 'procedures_defreturn', label: 'to do something -> return' },
        { type: 'procedures_ifreturn', label: 'if [ ] return [ ]' },
        ...customFunctions.map((fn) => ({
          type: 'procedures_call',
          label: `call ${fn.name}${fn.hasReturn ? ' (value)' : ''}`,
          overrides: { NAME: fn.name, hasReturn: fn.hasReturn },
        })),
      ]
    case 'adv_loop':
      return [
        { type: 'controls_repeat_ext', label: 'repeat [ ] times / do' },
        { type: 'controls_repeat', label: 'repeat 10 times / do' },
        { type: 'controls_whileUntil', label: 'repeat while / do' },
        { type: 'controls_for', label: 'count with i from [ ] to [ ] by [ ]' },
        { type: 'controls_forEach', label: 'for each item i in list' },
        { type: 'controls_flow_statements', label: 'break out of loop' },
      ]
    case 'el_trade_def':
      return [
        { type: 'trade_definition_tradeoptions', label: 'Duration / Stake: USD' },
        { type: 'trade_definition_tradeoptions_payout', label: 'Duration / Payout: USD' },
        { type: 'take_profit_usd', label: 'Take Profit: USD' },
        { type: 'virtual_hook', label: 'Virtual Hook' },
      ]
    case 'el_before':
      return [
        { type: 'purchase', label: 'Purchase' },
        { type: 'payout', label: 'Payout' },
        { type: 'ask_price', label: 'Ask Price' },
        { type: 'restart_trade_options', label: 'Restart trade options' },
      ]
    case 'el_during':
      return [
        { type: 'sell_is_available', label: 'Sell is available' },
        { type: 'sell_pl', label: 'Sell profit/loss' },
        { type: 'sell_at_market', label: 'Sell at market' },
      ]
    case 'el_accumulator':
      return [
        { type: 'accu_current_payout', label: 'Accumulator - Current Payout' },
        { type: 'accu_payout_multiple', label: 'Accumulator - Payout Multiple' },
        { type: 'accu_tick_count', label: 'Accumulator - Tick Count' },
        { type: 'accu_dist_high_barrier', label: 'Accumulator - Distance to High Barrier' },
        { type: 'accu_dist_low_barrier', label: 'Accumulator - Distance to Low Barrier' },
        { type: 'accu_barrier_width', label: 'Accumulator - Barrier Width' },
      ]
    case 'el_after':
      return [
        { type: 'contract_check_result', label: 'Result is Win' },
        { type: 'read_details', label: 'Contract details' },
        { type: 'smart_risk_result', label: 'Smart Risk - Result' },
        { type: 'trade_again', label: 'Trade Again' },
      ]
    case 'skills':
      return [
        { type: 'sequential_skill', label: 'Sequential Skill' },
        { type: 'multi_contract_skill', label: 'Multi-Contract Skill' },
        { type: 'form_skill', label: 'Form Skill' },
      ]
    case 'form_builder':
      return [
        { type: 'form_skill', label: 'Form Skill' },
        { type: 'form_builder_container', label: 'Form Builder BETA' },
        { type: 'form_field', label: 'Form Field Number BETA' },
        { type: 'form_separator', label: 'Form - Separator BETA' },
        { type: 'form_text', label: 'Form - Text BETA' },
        { type: 'form_alert', label: 'Form - Alert BETA' },
        { type: 'form_query', label: 'Form - Query BETA' },
      ]
    case 'ana_ticks':
      return [
        { type: 'last_tick', label: 'Last Tick' },
        { type: 'last_digit', label: 'Last Digit' },
        { type: 'tick_history_list', label: 'Ticks List [N]' },
        { type: 'check_direction', label: 'Check Direction' },
      ]
    case 'ana_ticks_adv':
      return [
        { type: 'ticks_list', label: 'Ticks List' },
        { type: 'ticks_string_list', label: 'Ticks String List' },
        { type: 'last_color_ticks', label: 'Last Color Ticks' },
        { type: 'last_digit_list', label: 'Last Digit List' },
        { type: 'last_color_digits', label: 'Last Color Digits' },
        { type: 'check_digit_color_pattern', label: 'Check Digit Color Pattern' },
      ]
    case 'ana_candles':
      return [
        { type: 'candles_list', label: 'Candles List' },
        { type: 'candles_make_list', label: 'Make a List of Open values' },
        { type: 'candles_get_from_end', label: 'in candle list get # from end' },
        { type: 'candles_read_field', label: 'In candles list read Open # from end' },
        { type: 'candle_colors', label: 'Candle Colors' },
        { type: 'is_candle_black', label: 'is candle black?' },
      ]
    case 'cp_detection':
      return [
        { type: 'candle_pattern_signal', label: 'Candle - Pattern Signal in' },
        { type: 'candle_detected_pattern', label: 'Candle - Detected Pattern in' },
        { type: 'candle_all_patterns', label: 'Candle - All Patterns in' },
        { type: 'candle_is_pattern', label: 'Candle - Is Pattern in' },
      ]
    case 'cp_geometry':
      return [
        { type: 'candle_body_size', label: 'Candle - Body Size of' },
        { type: 'candle_range', label: 'Candle - Range (High - Low) of' },
        { type: 'candle_upper_shadow', label: 'Candle - Upper Shadow of' },
        { type: 'candle_lower_shadow', label: 'Candle - Lower Shadow of' },
        { type: 'candle_body_pct', label: 'Candle - Body % of Range of' },
        { type: 'candle_midpoint', label: 'Candle - Midpoint of' },
        { type: 'candle_body_top', label: 'Candle - Body Top of' },
        { type: 'candle_body_bottom', label: 'Candle - Body Bottom of' },
        { type: 'candle_is_doji', label: 'Candle - Is Doji' },
      ]
    case 'cp_trend':
      return [
        { type: 'candle_trend_direction', label: 'Candle - Trend Direction in' },
        { type: 'candle_consec_bullish', label: 'Candle - Consecutive Bullish Count in' },
        { type: 'candle_consec_bearish', label: 'Candle - Consecutive Bearish Count in' },
      ]
    case 'cp_gap':
      return [
        { type: 'candle_has_gap_up', label: 'Candle - Has Gap Up' },
        { type: 'candle_has_gap_down', label: 'Candle - Has Gap Down' },
        { type: 'candle_engulfs', label: 'Candle - Engulfs' },
        { type: 'candle_contains', label: 'Candle - Contains' },
      ]
    case 'cp_stats':
      return [
        { type: 'candle_avg_body_size', label: 'Candle - Avg Body Size in' },
        { type: 'candle_avg_range', label: 'Candle - Avg Range in' },
        { type: 'candle_highest_high', label: 'Candle - Highest High in' },
        { type: 'candle_lowest_low', label: 'Candle - Lowest Low in' },
      ]
    case 'ind_momentum':
      return [
        { type: 'ind_rsi', label: 'Relative Strength Index' },
        { type: 'ind_macd', label: 'MACD' },
        { type: 'ind_williams_r', label: 'Williams %R' },
        { type: 'ind_aroon', label: 'Aroon' },
      ]
    case 'ind_volatility':
      return [
        { type: 'ind_bollinger', label: 'Bollinger Bands' },
        { type: 'ind_atr', label: 'Average True Range' },
        { type: 'ind_donchian', label: 'Donchian Channel' },
      ]
    case 'ind_ma':
      return [
        { type: 'ind_sma', label: 'Simple Moving Average' },
        { type: 'ind_ema', label: 'Exponential Moving Average' },
      ]
    case 'ind_other':
      return [
        { type: 'ind_cross_detector', label: 'Cross Detector' },
        { type: 'ind_digit_stats', label: 'Digit Stats' },
        { type: 'ind_digit_stats_query', label: 'Digit Stats - Query' },
        { type: 'ind_pivot_points', label: 'Pivot Points' },
        { type: 'ind_worm', label: 'Worm' },
        { type: 'ind_worm_query', label: 'Worm - Query' },
        { type: 'ind_fractal_chaos', label: 'Fractal Chaos Band' },
      ]
    case 'ana_trend':
      return [
        { type: 'check_direction', label: 'Check Direction' },
        { type: 'trend_strength', label: 'Trend Strength' },
        { type: 'last_4_pattern', label: 'Last 4 Digits Pattern' },
        { type: 'confidence_score', label: 'Confidence Score (%)' },
      ]
    case 'neu_mm':
      return [
        { type: 'smart_risk_settings', label: 'Smart Risk - Settings' },
        { type: 'smart_risk_params', label: 'Smart Risk Parameters - Martingale' },
        { type: 'smart_risk_masaniello', label: 'Smart Risk Parameters - Masaniello' },
      ]
    case 'neu_queries':
      return [
        { type: 'smart_risk_query', label: 'Smart Risk - Query' },
        { type: 'smart_risk_result', label: 'Smart Risk - Result' },
      ]
    case 'neu_vh':
      return [
        { type: 'vh_reset', label: 'Virtual Hook - Reset' },
        { type: 'vh_start_when_val', label: 'Start When [Loss]' },
        { type: 'vh_query', label: 'Virtual Hook - Query' },
        { type: 'vh_change_by', label: 'Virtual Hook - Change by' },
        { type: 'vh_change_state', label: 'Virtual Hook - Change state to' },
        { type: 'vh_active_account', label: 'Active Account' },
        { type: 'vh_account_changed', label: 'Active Account has Changed' },
        { type: 'vh_last_purchase_main', label: 'Last purchase was executed with Main Account' },
      ]
    case 'neu_vh_adv':
      return [
        { type: 'vh_change_active_account', label: 'Virtual Hook - Change active account to' },
        { type: 'vh_account_wrap', label: 'Virtual Hook - Account' },
      ]
    case 'tools_time':
      return [
        { type: 'time_epoch', label: 'Seconds Since Epoch' },
        { type: 'time_to_timestamp', label: 'To Timestamp' },
        { type: 'time_to_datetime', label: 'To Date/Time' },
        { type: 'time_run_after', label: 'Run After 1 Second(s)' },
      ]
    case 'tools_misc':
      return [
        { type: 'misc_balance', label: 'Balance: string' },
        { type: 'misc_total_profit', label: 'Total Profit' },
        { type: 'misc_num_runs', label: 'No. Of Runs' },
        { type: 'notify', label: 'Notify' },
        { type: 'notify_telegram', label: 'Notify Telegram' },
        { type: 'misc_debug', label: 'Debug (coming soon)' },
        { type: 'misc_ignore_blocks', label: 'Blocks inside are ignored' },
      ]
    case 'control':
      return [
        { type: 'control_stop_bot', label: 'Stop bot [Success] reason' },
        { type: 'trade_again', label: 'Trade Again' },
        { type: 'text_print', label: 'print “Bot Stopped”' },
        { type: 'sell_at_market', label: 'Sell at market' },
      ]
    case 'labs':
      return [
        { type: 'labs_trade_setup', label: 'Trade Setup BETA' },
        { type: 'labs_market_symbols', label: 'Market Symbols BETA' },
        { type: 'labs_trade_setup_query', label: 'Trade Setup - Query BETA' },
        { type: 'labs_engine', label: 'Engine BETA' },
        { type: 'labs_purchase', label: 'Purchase BETA' },
        { type: 'labs_back_to_engine', label: 'Go back to Engine BETA' },
      ]
    default:
      return []
  }
}

// Create the default workspace AST matching Screenshots 3, 4, 5
export function createDefaultWorkspaceAst(overrides = {}) {
  const stakeVal = Number(overrides.initialStake ?? 1)
  const tpVal = Number(overrides.takeProfit ?? 5)
  const slVal = Number(overrides.stopLoss ?? 25)
  const factorVal = Number(overrides.martingaleMultiplier ?? 2.2)
  const startLossVal = Number(overrides.martiStart ?? 1)
  const maxLvlVal = Number(overrides.maxMartingaleSteps ?? 5)
  const durVal = Number(overrides.duration ?? 5)
  const durType = overrides.durationUnit === 'm' ? 'm' : overrides.durationUnit === 's' ? 's' : 't'
  const sym = overrides.symbol || 'R_10'
  const purchaseType = overrides.contractType && overrides.contractType !== 'Both' ? overrides.contractType : 'CALL'
  const tradeType =
    purchaseType === 'DIGITEVEN' || purchaseType === 'DIGITODD'
      ? 'digits_even_odd'
      : purchaseType === 'DIGITOVER' || purchaseType === 'DIGITUNDER'
      ? 'digits_over_under'
      : purchaseType === 'DIGITMATCH' || purchaseType === 'DIGITDIFF'
      ? 'digits_matches_differs'
      : purchaseType === 'RUNHIGH' || purchaseType === 'RUNLOW'
      ? 'runs'
      : 'rise_fall'

  const srParams = createBlock('smart_risk_params')
  srParams.inputs.COMPOUND_LEVEL = createBlock('math_number', { NUM: overrides.compoundLevel ?? 0 })
  srParams.inputs.FACTOR = createBlock('math_number', { NUM: factorVal })
  srParams.inputs.START_AFTER_LOSS = createBlock('math_number', { NUM: startLossVal })
  srParams.inputs.SPLIT = createBlock('math_number', { NUM: overrides.martingaleSplit ?? 1 })
  srParams.inputs.MAX_LEVEL = createBlock('math_number', { NUM: maxLvlVal })
  srParams.fields.RESET_ON_MAX_LEVEL = overrides.resetOnMaxLevel ?? true
  srParams.fields.STOP_LOSS_GUARD = overrides.stopLossGuard ?? false

  const srSettings = createBlock('smart_risk_settings')
  srSettings.fields.MODE = overrides.smartRiskMode || 'Martingale'
  srSettings.inputs.INVESTMENT = createBlock('math_number', { NUM: stakeVal })
  srSettings.inputs.TAKE_PROFIT = createBlock('math_number', { NUM: tpVal })
  srSettings.inputs.STOP_LOSS = createBlock('math_number', { NUM: slVal })
  srSettings.inputs.PARAMETERS = srParams

  const setSmartRisk = createBlock('variables_set', { VAR: 'smartRisk', VALUE: srSettings })

  const tradeOpts = createBlock('trade_definition_tradeoptions', { DURATIONTYPE: durType })
  tradeOpts.inputs.DURATION = createBlock('math_number', { NUM: durVal })
  tradeOpts.inputs.AMOUNT = createBlock('smart_risk_query', { QUERY: 'Stake', VAR: 'smartRisk' })
  if (overrides.barrier !== undefined && overrides.barrier !== '') {
    tradeOpts.inputs.PREDICTION = createBlock('math_number', { NUM: Number(overrides.barrier) })
  }

  const ifContinue = createBlock('controls_if')
  ifContinue.fields.hasElse = true
  ifContinue.inputs.IF0 = createBlock('smart_risk_query', { QUERY: 'Continue Trade', VAR: 'smartRisk' })
  ifContinue.stacks.DO0 = [createBlock('trade_again')]
  ifContinue.stacks.ELSE = [createBlock('text_print', { TEXT: 'Bot Stopped' })]

  return {
    variables: ['smartRisk', 'item', 'i'],
    tradeDef: {
      marketCategory: sym.startsWith('frx') ? 'forex' : sym.startsWith('cry') ? 'cryptocurrency' : 'synthetic_index',
      marketSubcat: sym.startsWith('BOOM') || sym.startsWith('CRASH') ? 'crash_boom' : sym.startsWith('JUMP') ? 'jump_indices' : 'continuous_indices',
      symbol: sym,
      tradeType,
      contractType: 'Both',
      candleInterval: '1 minute',
      restartOnError: true,
      restartLastTradeOnError: true,
    },
    skills: [createBlock('sequential_skill')],
    runOnce: [setSmartRisk],
    tradeOptions: [tradeOpts],
    beforePurchase: [createBlock('purchase', { PURCHASE_LIST: purchaseType })],
    duringPurchase: [createBlock('notify', { NOTIFICATION_TYPE: 'yellow', NOTIFICATION_SOUND: 'Silent', TEXT: 'Waiting Result' })],
    afterPurchase: [createBlock('smart_risk_result', { VAR: 'smartRisk' }), ifContinue],
    floatingBlocks: [],
  }
}

export function extractPrimarySettingsFromAst(ast) {
  if (!ast) return {}
  let stake = 1
  let takeProfit = 5
  let stopLoss = 25
  let duration = 5
  let durationUnit = 't'
  let martingaleFactor = 2.2
  let maxMartingaleSteps = 5
  let martiStart = 1
  let purchaseChoice = 'CALL'
  let barrier = '2'

  const walk = (node) => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) {
      node.forEach(walk)
      return
    }
    if (node.type === 'smart_risk_settings') {
      if (node.inputs?.INVESTMENT?.fields?.NUM !== undefined) stake = Number(node.inputs.INVESTMENT.fields.NUM)
      if (node.inputs?.TAKE_PROFIT?.fields?.NUM !== undefined) takeProfit = Number(node.inputs.TAKE_PROFIT.fields.NUM)
      if (node.inputs?.STOP_LOSS?.fields?.NUM !== undefined) stopLoss = Number(node.inputs.STOP_LOSS.fields.NUM)
    }
    if (node.type === 'smart_risk_params') {
      if (node.inputs?.FACTOR?.fields?.NUM !== undefined) martingaleFactor = Number(node.inputs.FACTOR.fields.NUM)
      if (node.inputs?.MAX_LEVEL?.fields?.NUM !== undefined) maxMartingaleSteps = Number(node.inputs.MAX_LEVEL.fields.NUM)
      if (node.inputs?.START_AFTER_LOSS?.fields?.NUM !== undefined) martiStart = Number(node.inputs.START_AFTER_LOSS.fields.NUM)
    }
    if (node.type === 'trade_definition_tradeoptions') {
      if (node.fields?.DURATIONTYPE) durationUnit = node.fields.DURATIONTYPE
      if (node.inputs?.DURATION?.fields?.NUM !== undefined) duration = Number(node.inputs.DURATION.fields.NUM)
      if (node.inputs?.AMOUNT?.fields?.NUM !== undefined) stake = Number(node.inputs.AMOUNT.fields.NUM)
      if (node.inputs?.PREDICTION?.fields?.NUM !== undefined) barrier = String(node.inputs.PREDICTION.fields.NUM)
    }
    if (node.type === 'purchase' && node.fields?.PURCHASE_LIST) {
      purchaseChoice = node.fields.PURCHASE_LIST
    }
    if (node.inputs) Object.values(node.inputs).forEach(walk)
    if (node.stacks) Object.values(node.stacks).forEach(walk)
  }

  walk(ast.runOnce)
  walk(ast.tradeOptions)
  walk(ast.beforePurchase)
  walk(ast.afterPurchase)

  return {
    initialStake: stake || 1,
    takeProfit: takeProfit || 5,
    stopLoss: stopLoss || 25,
    duration: duration || 5,
    durationUnit,
    martingaleMultiplier: martingaleFactor || 2.2,
    martingaleEnabled: martingaleFactor > 1,
    maxMartingaleSteps: maxMartingaleSteps || 5,
    martiStart: martiStart || 1,
    contractType: purchaseChoice,
    barrier,
  }
}

export function astToXml(ast) {
  if (!ast) return '<xml/>'
  const serVal = (node) => {
    if (!node) return ''
    if (node.type === 'math_number') return `<block type="math_number"><field name="NUM">${node.fields?.NUM ?? 0}</field></block>`
    if (node.type === 'text') return `<block type="text"><field name="TEXT">${node.fields?.TEXT ?? ''}</field></block>`
    if (node.type === 'variables_get') return `<block type="variables_get"><field name="VAR">${node.fields?.VAR ?? 'item'}</field></block>`
    const fieldsXml = Object.entries(node.fields || {}).map(([k, v]) => `<field name="${k}">${v}</field>`).join('')
    const inputsXml = Object.entries(node.inputs || {}).filter(([, v]) => v).map(([k, v]) => `<value name="${k}">${serVal(v)}</value>`).join('')
    return `<block type="${node.type}">${fieldsXml}${inputsXml}</block>`
  }
  const serStack = (arr) => {
    if (!arr || arr.length === 0) return ''
    return arr.map((node) => {
      const fieldsXml = Object.entries(node.fields || {}).map(([k, v]) => `<field name="${k}">${v}</field>`).join('')
      const inputsXml = Object.entries(node.inputs || {}).filter(([, v]) => v).map(([k, v]) => `<value name="${k}">${serVal(v)}</value>`).join('')
      const stacksXml = Object.entries(node.stacks || {}).filter(([, s]) => Array.isArray(s) && s.length > 0).map(([k, s]) => `<statement name="${k}">${serStack(s)}</statement>`).join('')
      return `<block type="${node.type}">${fieldsXml}${inputsXml}${stacksXml}</block>`
    }).join('\n')
  }

  return `<xml xmlns="http://www.w3.org/1999/xhtml" collection="false">
  <variables>${(ast.variables || []).map((v) => `<variable>${v}</variable>`).join('')}</variables>
  <block type="trade_definition" x="20" y="20">
    <field name="MARKET_LIST">${ast.tradeDef?.marketCategory || 'synthetic_index'}</field>
    <field name="SUBMARKET_LIST">${ast.tradeDef?.marketSubcat || 'continuous_indices'}</field>
    <field name="SYMBOL_LIST">${ast.tradeDef?.symbol || 'R_10'}</field>
    <field name="TRADETYPE_LIST">${ast.tradeDef?.tradeType || 'rise_fall'}</field>
    <field name="CONTRACTTYPE_LIST">${ast.tradeDef?.contractType || 'Both'}</field>
    <field name="CANDLEINTERVAL_LIST">${ast.tradeDef?.candleInterval || '1 minute'}</field>
    <statement name="SKILLS">${serStack(ast.skills)}</statement>
    <statement name="INITIALIZATION">${serStack(ast.runOnce)}</statement>
    <statement name="SUBMARKET">${serStack(ast.tradeOptions)}</statement>
  </block>
  <block type="before_purchase" x="20" y="380"><statement name="BEFOREPURCHASE_STACK">${serStack(ast.beforePurchase)}</statement></block>
  <block type="during_purchase" x="20" y="500"><statement name="DURINGPURCHASE_STACK">${serStack(ast.duringPurchase)}</statement></block>
  <block type="after_purchase" x="20" y="620"><statement name="AFTERPURCHASE_STACK">${serStack(ast.afterPurchase)}</statement></block>
  ${serStack(ast.floatingBlocks)}
</xml>`
}
