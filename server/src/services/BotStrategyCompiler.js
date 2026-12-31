'use strict';

/**
 * Royalbot Bot Builder — Strategy Validator, XML Parser & Controlled IR Compiler.
 *
 * Security invariant:
 *   NEVER uses eval(), new Function(), or dynamic code execution.
 *   Compiles Blockly JSON or Blockly/Deriv-DBot XML into a strictly validated
 *   Intermediate Representation (IR) interpreted safely by BotBuilderExecutionEngine.
 */

const PURCHASE_CONDITION_MAP = {
  rb_purchase_rise:     { contractType: 'CALL',        label: 'Rise',       barriers: 0 },
  rb_purchase_fall:     { contractType: 'PUT',         label: 'Fall',       barriers: 0 },
  rb_purchase_higher:   { contractType: 'CALL',        label: 'Higher',     barriers: 1, requiresBarrier: true },
  rb_purchase_lower:    { contractType: 'PUT',         label: 'Lower',      barriers: 1, requiresBarrier: true },
  rb_purchase_touch:    { contractType: 'ONETOUCH',    label: 'Touch',      barriers: 1, requiresBarrier: true },
  rb_purchase_notouch:  { contractType: 'NOTOUCH',     label: 'No Touch',   barriers: 1, requiresBarrier: true },
  rb_purchase_ends_in:  { contractType: 'EXPIRYRANGE', label: 'Ends In',    barriers: 2, requiresBarrier: true, requiresBarrier2: true },
  rb_purchase_ends_out: { contractType: 'EXPIRYMISS',  label: 'Ends Out',   barriers: 2, requiresBarrier: true, requiresBarrier2: true },
  rb_purchase_stays_in: { contractType: 'RANGE',       label: 'Stays In',   barriers: 2, requiresBarrier: true, requiresBarrier2: true },
  rb_purchase_goes_out: { contractType: 'UPORDOWN',    label: 'Goes Out',   barriers: 2, requiresBarrier: true, requiresBarrier2: true },
  rb_purchase_matches:  { contractType: 'DIGITMATCH',  label: 'Matches',    barriers: 1, digitPrediction: true },
  rb_purchase_differs:  { contractType: 'DIGITDIFF',   label: 'Differs',    barriers: 1, digitPrediction: true },
  rb_purchase_even:     { contractType: 'DIGITEVEN',   label: 'Even',       barriers: 0 },
  rb_purchase_odd:      { contractType: 'DIGITODD',    label: 'Odd',        barriers: 0 },
  rb_purchase_over:     { contractType: 'DIGITOVER',   label: 'Over',       barriers: 1, digitPrediction: true },
  rb_purchase_under:    { contractType: 'DIGITUNDER',  label: 'Under',      barriers: 1, digitPrediction: true },
};

const VALID_CONTRACT_TYPES = new Set([
  'CALL', 'PUT', 'ONETOUCH', 'NOTOUCH', 'EXPIRYRANGE', 'EXPIRYMISS',
  'RANGE', 'UPORDOWN', 'DIGITMATCH', 'DIGITDIFF', 'DIGITEVEN', 'DIGITODD',
  'DIGITOVER', 'DIGITUNDER', 'RUNHIGH', 'RUNLOW', 'CALLE', 'PUTE',
]);

const VALID_DURATION_UNITS = new Set(['t', 's', 'm', 'h', 'd']);

const SUPPORTED_BLOCK_TYPES = new Set([
  // Category 1: Trade Parameters (+ Deriv DBot XML aliases)
  'rb_trade_parameters', 'trade_definition', 'trade_definition_market',
  'trade_definition_tradetype', 'trade_definition_contracttype',
  'trade_definition_candleinterval', 'trade_definition_restartbuysell',
  'trade_definition_restartonerror', 'trade_definition_tradeoptions',
  'rb_trade_market', 'rb_trade_symbol', 'rb_trade_contract',
  'rb_trade_stake', 'rb_trade_duration', 'rb_trade_currency', 'rb_trade_barriers',

  // Category 2: Purchase Conditions
  'rb_before_purchase', 'before_purchase', 'rb_purchase', 'purchase',
  ...Object.keys(PURCHASE_CONDITION_MAP),

  // Category 3: Sell Conditions (During Purchase)
  'rb_during_purchase', 'during_purchase', 'rb_sell_at_market', 'sell_at_market',
  'rb_sell_if_profit', 'rb_sell_if_loss', 'rb_sell_if_condition',
  'rb_stop_selling_if', 'rb_is_valid_to_sell', 'check_sell', 'rb_sell_profit_loss', 'sell_price',

  // Category 4: Logic
  'controls_if', 'controls_ifelse', 'logic_compare', 'logic_operation',
  'logic_negate', 'logic_boolean', 'logic_null', 'logic_ternary',

  // Category 5: Mathematical Operations
  'math_number', 'math_arithmetic', 'math_modulo', 'rb_math_percentage',
  'math_single', 'math_random_int', 'math_random_float', 'math_round',
  'rb_math_min_max', 'math_constrain',

  // Category 6: Variables & Tracking
  'variables_set', 'variables_get', 'math_change', 'rb_var_init',
  'rb_track_balance', 'rb_track_total_profit', 'rb_track_total_loss',
  'rb_track_consecutive_wins', 'rb_track_consecutive_losses', 'rb_track_trade_count',

  // Category 7: Loops & Repetitions
  'controls_repeat_ext', 'controls_repeat', 'controls_whileUntil',
  'controls_for', 'controls_flow_statements',
  'rb_after_purchase', 'after_purchase', 'rb_trade_again', 'trade_again',

  // Category 8: Trade Results & Market Ticks
  'rb_last_trade_result', 'contract_check_result',
  'rb_last_trade_profit', 'rb_last_trade_loss', 'read_details',
  'rb_contract_status', 'rb_current_balance', 'balance',
  'rb_total_profit', 'total_profit', 'rb_total_loss',
  'rb_win_count', 'rb_loss_count', 'rb_win_rate',
  'rb_last_tick', 'tick', 'rb_last_digit', 'last_digit',
  'rb_notify', 'notify', 'text', 'text_print',

  // Category 9: Money Management
  'rb_mm_fixed_stake', 'rb_mm_percentage_stake', 'rb_mm_martingale',
  'rb_mm_reverse_martingale', 'rb_mm_anti_martingale', 'rb_mm_dalembert',
  'rb_mm_custom_progression', 'rb_mm_max_stake', 'rb_mm_min_stake',
  'rb_mm_max_daily_loss', 'rb_mm_daily_profit_target',
  'rb_mm_max_consec_losses', 'rb_mm_max_consec_wins', 'rb_mm_stop_at_balance',
]);

// ── Lightweight, deterministic Blockly XML Parser (zero external dependencies) ──
function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function parseAttributes(attrStr) {
  const attrs = {};
  const re = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(attrStr))) {
    attrs[m[1]] = decodeXmlEntities(m[2] !== undefined ? m[2] : m[3]);
  }
  return attrs;
}

function parseXmlToTree(xmlStr) {
  const clean = String(xmlStr || '')
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();
  if (!clean) throw new Error('Le fichier XML est vide.');

  const root = { tag: '__root__', attrs: {}, children: [], text: '' };
  const stack = [root];
  const tokenRe = /<(\/?)([a-zA-Z0-9_:-]+)([^>]*?)(\/?)>|([^<]+)/g;
  let match;

  while ((match = tokenRe.exec(clean))) {
    const [, isClose, tagName, attrPart, selfClose, textPart] = match;
    if (textPart !== undefined) {
      const trimmed = textPart;
      if (trimmed) stack[stack.length - 1].text += decodeXmlEntities(trimmed);
      continue;
    }
    const tag = tagName.toLowerCase();
    if (isClose) {
      if (stack.length <= 1 || stack[stack.length - 1].tag !== tag) {
        throw new Error(`Balise XML fermante inattendue </${tagName}>.`);
      }
      stack.pop();
    } else {
      const node = { tag, attrs: parseAttributes(attrPart || ''), children: [], text: '' };
      stack[stack.length - 1].children.push(node);
      if (!selfClose) stack.push(node);
    }
  }
  if (stack.length !== 1) {
    throw new Error(`Balise XML non fermée <${stack[stack.length - 1].tag}>.`);
  }
  return root.children;
}

function xmlBlockNodeToJson(xmlNode) {
  if (!xmlNode || (xmlNode.tag !== 'block' && xmlNode.tag !== 'shadow')) return null;
  const blk = {
    type: xmlNode.attrs.type || '',
    id: xmlNode.attrs.id || '',
    fields: {},
    inputs: {},
    extraState: {},
    next: null,
  };

  for (const ch of xmlNode.children) {
    if (ch.tag === 'field' && ch.attrs.name) {
      blk.fields[ch.attrs.name] = ch.text.trim();
    } else if (ch.tag === 'mutation') {
      blk.extraState = { ...ch.attrs };
    } else if ((ch.tag === 'value' || ch.tag === 'statement') && ch.attrs.name) {
      const innerBlock = ch.children.find((c) => c.tag === 'block') || ch.children.find((c) => c.tag === 'shadow');
      if (innerBlock) {
        blk.inputs[ch.attrs.name] = { block: xmlBlockNodeToJson(innerBlock) };
      }
    } else if (ch.tag === 'next') {
      const nextBlock = ch.children.find((c) => c.tag === 'block') || ch.children.find((c) => c.tag === 'shadow');
      if (nextBlock) {
        blk.next = { block: xmlBlockNodeToJson(nextBlock) };
      }
    }
  }
  return blk;
}

function parseBlocklyXml(xmlStr) {
  const topNodes = parseXmlToTree(xmlStr);
  const xmlRoot = topNodes.find((n) => n.tag === 'xml') || { children: topNodes };
  const variables = [];
  const topBlocks = [];

  for (const ch of xmlRoot.children) {
    if (ch.tag === 'variables') {
      for (const v of ch.children) {
        if (v.tag === 'variable') {
          variables.push({ id: v.attrs.id || v.text.trim(), name: v.text.trim() || v.attrs.id || 'var' });
        }
      }
    } else if (ch.tag === 'block') {
      const parsed = xmlBlockNodeToJson(ch);
      if (parsed) topBlocks.push(parsed);
    }
  }

  return {
    blocks: { languageVersion: 0, blocks: topBlocks },
    variables,
  };
}

// ── Normalize Blockly JSON (from Blockly.serialization.workspaces.save) ──
function collectAllBlockTypes(node, out = new Set()) {
  if (!node || typeof node !== 'object') return out;
  if (node.type) out.add(node.type);
  if (node.inputs && typeof node.inputs === 'object') {
    for (const inp of Object.values(node.inputs)) {
      if (inp?.block) collectAllBlockTypes(inp.block, out);
      if (inp?.shadow && !inp?.block) collectAllBlockTypes(inp.shadow, out);
    }
  }
  if (node.next?.block) collectAllBlockTypes(node.next.block, out);
  return out;
}

function getInputBlock(blk, name) {
  if (!blk?.inputs?.[name]) return null;
  return blk.inputs[name].block || blk.inputs[name].shadow || null;
}

function extractFieldNum(blk, fieldName, fallback) {
  const raw = blk?.fields?.[fieldName];
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function extractValueExpr(blk, varIdToName) {
  if (!blk) return { op: 'const', value: null };
  const f = blk.fields || {};
  switch (blk.type) {
    case 'math_number':
      return { op: 'const', value: Number(f.NUM ?? 0) };
    case 'text':
      return { op: 'const', value: String(f.TEXT ?? '') };
    case 'logic_boolean':
      return { op: 'const', value: String(f.BOOL || 'TRUE').toUpperCase() === 'TRUE' };
    case 'logic_null':
      return { op: 'const', value: null };
    case 'variables_get': {
      const rawVar = f.VAR?.id || f.VAR?.name || f.VAR || 'item';
      return { op: 'var_get', name: varIdToName.get(rawVar) || String(rawVar) };
    }
    case 'logic_compare':
      return {
        op: 'compare',
        operator: f.OP || 'EQ',
        a: extractValueExpr(getInputBlock(blk, 'A'), varIdToName),
        b: extractValueExpr(getInputBlock(blk, 'B'), varIdToName),
      };
    case 'logic_operation':
      return {
        op: 'logic',
        operator: f.OP || 'AND',
        a: extractValueExpr(getInputBlock(blk, 'A'), varIdToName),
        b: extractValueExpr(getInputBlock(blk, 'B'), varIdToName),
      };
    case 'logic_negate':
      return {
        op: 'not',
        value: extractValueExpr(getInputBlock(blk, 'BOOL'), varIdToName),
      };
    case 'logic_ternary':
      return {
        op: 'ternary',
        cond: extractValueExpr(getInputBlock(blk, 'IF'), varIdToName),
        thenVal: extractValueExpr(getInputBlock(blk, 'THEN'), varIdToName),
        elseVal: extractValueExpr(getInputBlock(blk, 'ELSE'), varIdToName),
      };
    case 'math_arithmetic':
      return {
        op: 'math',
        operator: f.OP || 'ADD',
        a: extractValueExpr(getInputBlock(blk, 'A'), varIdToName),
        b: extractValueExpr(getInputBlock(blk, 'B'), varIdToName),
      };
    case 'math_modulo':
      return {
        op: 'math',
        operator: 'MOD',
        a: extractValueExpr(getInputBlock(blk, 'DIVIDEND'), varIdToName),
        b: extractValueExpr(getInputBlock(blk, 'DIVISOR'), varIdToName),
      };
    case 'rb_math_percentage':
      return {
        op: 'percentage',
        percent: extractValueExpr(getInputBlock(blk, 'PERCENT'), varIdToName),
        of: extractValueExpr(getInputBlock(blk, 'OF'), varIdToName),
      };
    case 'math_single':
      return {
        op: 'math_single',
        operator: f.OP || 'ABS',
        value: extractValueExpr(getInputBlock(blk, 'NUM'), varIdToName),
      };
    case 'math_round':
      return {
        op: 'math_round',
        operator: f.OP || 'ROUND',
        value: extractValueExpr(getInputBlock(blk, 'NUM'), varIdToName),
      };
    case 'math_random_int':
      return {
        op: 'random_int',
        from: extractValueExpr(getInputBlock(blk, 'FROM'), varIdToName),
        to: extractValueExpr(getInputBlock(blk, 'TO'), varIdToName),
      };
    case 'math_random_float':
      return { op: 'random_float' };
    case 'rb_math_min_max':
      return {
        op: 'min_max',
        mode: f.OP || 'MIN',
        a: extractValueExpr(getInputBlock(blk, 'A'), varIdToName),
        b: extractValueExpr(getInputBlock(blk, 'B'), varIdToName),
      };
    case 'math_constrain':
      return {
        op: 'constrain',
        value: extractValueExpr(getInputBlock(blk, 'VALUE'), varIdToName),
        low: extractValueExpr(getInputBlock(blk, 'LOW'), varIdToName),
        high: extractValueExpr(getInputBlock(blk, 'HIGH'), varIdToName),
      };

    // Trade results & live state readers
    case 'rb_last_trade_result':
    case 'contract_check_result':
      return { op: 'check_result', expected: String(f.CHECK_RESULT || f.RESULT || 'win').toLowerCase() };
    case 'rb_last_trade_profit':
    case 'read_details':
      return { op: 'metric', metric: 'last_profit' };
    case 'rb_last_trade_loss':
      return { op: 'metric', metric: 'last_loss' };
    case 'rb_contract_status':
      return { op: 'metric', metric: 'contract_status' };
    case 'rb_current_balance':
    case 'rb_track_balance':
    case 'balance':
      return { op: 'metric', metric: 'balance' };
    case 'rb_total_profit':
    case 'rb_track_total_profit':
    case 'total_profit':
      return { op: 'metric', metric: 'total_profit' };
    case 'rb_total_loss':
    case 'rb_track_total_loss':
      return { op: 'metric', metric: 'total_loss' };
    case 'rb_win_count':
      return { op: 'metric', metric: 'win_count' };
    case 'rb_loss_count':
      return { op: 'metric', metric: 'loss_count' };
    case 'rb_win_rate':
      return { op: 'metric', metric: 'win_rate' };
    case 'rb_track_consecutive_wins':
      return { op: 'metric', metric: 'consecutive_wins' };
    case 'rb_track_consecutive_losses':
      return { op: 'metric', metric: 'consecutive_losses' };
    case 'rb_track_trade_count':
      return { op: 'metric', metric: 'total_trades' };
    case 'rb_last_tick':
    case 'tick':
      return { op: 'metric', metric: 'last_tick' };
    case 'rb_last_digit':
    case 'last_digit':
      return { op: 'metric', metric: 'last_digit' };
    case 'rb_is_valid_to_sell':
    case 'check_sell':
      return { op: 'metric', metric: 'is_valid_to_sell' };
    case 'rb_sell_profit_loss':
    case 'sell_price':
      return { op: 'metric', metric: 'open_profit' };
    default:
      return { op: 'const', value: null };
  }
}

function compileStatementChain(startBlk, varIdToName, ctx) {
  const statements = [];
  let cur = startBlk;
  let guard = 0;

  while (cur && guard < 500) {
    guard += 1;
    const f = cur.fields || {};

    if (PURCHASE_CONDITION_MAP[cur.type]) {
      const def = PURCHASE_CONDITION_MAP[cur.type];
      ctx.hasPurchaseBlock = true;
      ctx.purchaseContracts.add(def.contractType);
      statements.push({
        type: 'purchase',
        contractType: def.contractType,
        label: def.label,
        barrier: f.BARRIER !== undefined ? String(f.BARRIER) : (f.PREDICTION !== undefined ? String(f.PREDICTION) : undefined),
        barrier2: f.BARRIER2 !== undefined ? String(f.BARRIER2) : undefined,
      });
    } else if (cur.type === 'rb_purchase' || cur.type === 'purchase') {
      const ct = String(f.PURCHASE_LIST || f.CONTRACT_TYPE || ctx.tradeParams.contractType || 'CALL').toUpperCase();
      ctx.hasPurchaseBlock = true;
      ctx.purchaseContracts.add(ct);
      statements.push({ type: 'purchase', contractType: ct });
    } else if (cur.type === 'rb_sell_at_market' || cur.type === 'sell_at_market') {
      statements.push({ type: 'sell' });
    } else if (cur.type === 'rb_sell_if_profit') {
      statements.push({
        type: 'sell_if_profit',
        amount: extractValueExpr(getInputBlock(cur, 'AMOUNT'), varIdToName),
        fallbackAmount: extractFieldNum(cur, 'AMOUNT', 1),
      });
    } else if (cur.type === 'rb_sell_if_loss') {
      statements.push({
        type: 'sell_if_loss',
        amount: extractValueExpr(getInputBlock(cur, 'AMOUNT'), varIdToName),
        fallbackAmount: extractFieldNum(cur, 'AMOUNT', 1),
      });
    } else if (cur.type === 'rb_sell_if_condition') {
      statements.push({
        type: 'sell_if_condition',
        cond: extractValueExpr(getInputBlock(cur, 'CONDITION'), varIdToName),
      });
    } else if (cur.type === 'rb_stop_selling_if') {
      statements.push({
        type: 'stop_selling_if',
        cond: extractValueExpr(getInputBlock(cur, 'CONDITION'), varIdToName),
      });
    } else if (cur.type === 'rb_trade_again' || cur.type === 'trade_again') {
      statements.push({ type: 'trade_again' });
    } else if (cur.type === 'controls_if' || cur.type === 'controls_ifelse') {
      const branches = [];
      let idx = 0;
      while (cur.inputs && (cur.inputs[`IF${idx}`] || cur.inputs[`DO${idx}`])) {
        branches.push({
          cond: extractValueExpr(getInputBlock(cur, `IF${idx}`), varIdToName),
          body: compileStatementChain(getInputBlock(cur, `DO${idx}`), varIdToName, ctx),
        });
        idx += 1;
      }
      if (branches.length === 0) {
        branches.push({
          cond: extractValueExpr(getInputBlock(cur, 'IF0'), varIdToName),
          body: compileStatementChain(getInputBlock(cur, 'DO0'), varIdToName, ctx),
        });
      }
      const elseBody = compileStatementChain(getInputBlock(cur, 'ELSE'), varIdToName, ctx);
      statements.push({ type: 'if', branches, elseBody });
    } else if (cur.type === 'controls_repeat_ext' || cur.type === 'controls_repeat') {
      const timesExpr = cur.type === 'controls_repeat_ext'
        ? extractValueExpr(getInputBlock(cur, 'TIMES'), varIdToName)
        : { op: 'const', value: extractFieldNum(cur, 'TIMES', 1) };
      statements.push({
        type: 'repeat',
        times: timesExpr,
        body: compileStatementChain(getInputBlock(cur, 'DO'), varIdToName, ctx),
      });
    } else if (cur.type === 'controls_whileUntil') {
      statements.push({
        type: 'while_until',
        mode: String(f.MODE || 'WHILE').toUpperCase(),
        cond: extractValueExpr(getInputBlock(cur, 'BOOL'), varIdToName),
        body: compileStatementChain(getInputBlock(cur, 'DO'), varIdToName, ctx),
      });
    } else if (cur.type === 'controls_for') {
      const rawVar = f.VAR?.id || f.VAR?.name || f.VAR || 'i';
      statements.push({
        type: 'for',
        varName: varIdToName.get(rawVar) || String(rawVar),
        from: extractValueExpr(getInputBlock(cur, 'FROM'), varIdToName),
        to: extractValueExpr(getInputBlock(cur, 'TO'), varIdToName),
        by: extractValueExpr(getInputBlock(cur, 'BY'), varIdToName),
        body: compileStatementChain(getInputBlock(cur, 'DO'), varIdToName, ctx),
      });
    } else if (cur.type === 'controls_flow_statements') {
      statements.push({ type: 'loop_flow', flow: String(f.FLOW || 'BREAK').toUpperCase() });
    } else if (cur.type === 'variables_set' || cur.type === 'rb_var_init') {
      const rawVar = f.VAR?.id || f.VAR?.name || f.VAR || 'item';
      statements.push({
        type: 'var_set',
        name: varIdToName.get(rawVar) || String(rawVar),
        value: extractValueExpr(getInputBlock(cur, 'VALUE'), varIdToName),
      });
    } else if (cur.type === 'math_change') {
      const rawVar = f.VAR?.id || f.VAR?.name || f.VAR || 'item';
      statements.push({
        type: 'var_change',
        name: varIdToName.get(rawVar) || String(rawVar),
        delta: extractValueExpr(getInputBlock(cur, 'DELTA'), varIdToName),
      });
    } else if (cur.type === 'rb_notify' || cur.type === 'notify' || cur.type === 'text_print') {
      statements.push({
        type: 'notify',
        level: String(f.NOTIFICATION_TYPE || f.LEVEL || 'info').toLowerCase(),
        message: extractValueExpr(getInputBlock(cur, 'MESSAGE') || getInputBlock(cur, 'TEXT'), varIdToName),
      });
    } else if (cur.type.startsWith('rb_mm_')) {
      applyMoneyManagementBlock(cur, ctx.moneyManagement, ctx.warnings);
    } else if (cur.type.startsWith('rb_trade_') || cur.type.startsWith('trade_definition_')) {
      applyTradeParamSubBlock(cur, ctx.tradeParams);
    }

    cur = cur.next?.block || null;
  }
  return statements;
}

function applyTradeParamSubBlock(blk, tp) {
  const f = blk.fields || {};
  switch (blk.type) {
    case 'rb_trade_market':
    case 'trade_definition_market':
      if (f.MARKET_LIST || f.MARKET) tp.market = String(f.MARKET_LIST || f.MARKET);
      if (f.SUBMARKET_LIST || f.SUBMARKET) tp.submarket = String(f.SUBMARKET_LIST || f.SUBMARKET);
      if (f.SYMBOL_LIST || f.SYMBOL) tp.symbol = String(f.SYMBOL_LIST || f.SYMBOL);
      break;
    case 'rb_trade_symbol':
      if (f.SYMBOL) tp.symbol = String(f.SYMBOL);
      break;
    case 'rb_trade_contract':
    case 'trade_definition_tradetype':
    case 'trade_definition_contracttype':
      if (f.CONTRACT_TYPE || f.TYPE_LIST) tp.contractType = String(f.CONTRACT_TYPE || f.TYPE_LIST).toUpperCase();
      if (f.TRADETYPE_LIST) tp.tradeTypeCategory = String(f.TRADETYPE_LIST);
      break;
    case 'rb_trade_stake':
      tp.stake = extractFieldNum(blk, 'STAKE', tp.stake);
      break;
    case 'rb_trade_duration':
      tp.duration = extractFieldNum(blk, 'DURATION', tp.duration);
      if (f.DURATION_UNIT) tp.durationUnit = String(f.DURATION_UNIT);
      break;
    case 'rb_trade_currency':
      if (f.CURRENCY) tp.currency = String(f.CURRENCY).toUpperCase();
      break;
    case 'rb_trade_barriers':
      if (f.BARRIER !== undefined && f.BARRIER !== '') tp.barrier = String(f.BARRIER);
      if (f.BARRIER2 !== undefined && f.BARRIER2 !== '') tp.barrier2 = String(f.BARRIER2);
      break;
    case 'trade_definition_tradeoptions': {
      const durBlk = getInputBlock(blk, 'DURATION');
      const amtBlk = getInputBlock(blk, 'AMOUNT');
      const predBlk = getInputBlock(blk, 'PREDICTION');
      if (durBlk?.fields?.NUM !== undefined) tp.duration = Number(durBlk.fields.NUM);
      if (f.DURATIONTYPE_LIST) tp.durationUnit = String(f.DURATIONTYPE_LIST);
      if (amtBlk?.fields?.NUM !== undefined) tp.stake = Number(amtBlk.fields.NUM);
      if (f.CURRENCY_LIST) tp.currency = String(f.CURRENCY_LIST).toUpperCase();
      if (predBlk?.fields?.NUM !== undefined) tp.barrier = String(predBlk.fields.NUM);
      break;
    }
    default:
      break;
  }
}

function applyMoneyManagementBlock(blk, mm, warnings) {
  const f = blk.fields || {};
  switch (blk.type) {
    case 'rb_mm_fixed_stake':
      mm.mode = 'fixed';
      mm.baseStake = Math.max(0.35, extractFieldNum(blk, 'STAKE', mm.baseStake || 1));
      break;
    case 'rb_mm_percentage_stake':
      mm.mode = 'percentage';
      mm.percentOfBalance = Math.max(0.1, Math.min(50, extractFieldNum(blk, 'PERCENT', 2)));
      break;
    case 'rb_mm_martingale':
      mm.mode = 'martingale';
      mm.multiplier = Math.max(1.1, Math.min(10, extractFieldNum(blk, 'MULTIPLIER', 2)));
      mm.maxSteps = Math.max(1, Math.min(12, extractFieldNum(blk, 'MAX_STEPS', 4)));
      warnings.push('Avertissement Risque : La stratégie Martingale augmente fortement la mise après chaque perte.');
      break;
    case 'rb_mm_reverse_martingale':
      mm.mode = 'reverse_martingale';
      mm.multiplier = Math.max(1.1, Math.min(10, extractFieldNum(blk, 'MULTIPLIER', 2)));
      mm.maxSteps = Math.max(1, Math.min(12, extractFieldNum(blk, 'MAX_STEPS', 3)));
      warnings.push('Avertissement Risque : Reverse Martingale augmente la mise après chaque gain consécutif.');
      break;
    case 'rb_mm_anti_martingale':
      mm.mode = 'anti_martingale';
      mm.multiplier = Math.max(1.1, Math.min(10, extractFieldNum(blk, 'MULTIPLIER', 1.5)));
      mm.maxSteps = Math.max(1, Math.min(12, extractFieldNum(blk, 'MAX_STEPS', 3)));
      break;
    case 'rb_mm_dalembert':
      mm.mode = 'dalembert';
      mm.unitStep = Math.max(0.1, extractFieldNum(blk, 'UNIT', 0.5));
      warnings.push('Avertissement Risque : D\'Alembert augmente progressivement la mise après une série de pertes.');
      break;
    case 'rb_mm_custom_progression': {
      mm.mode = 'custom';
      const list = String(f.PROGRESSION || '1,2,4,8')
        .split(/[\s,;]+/)
        .map((x) => Number(x))
        .filter((n) => Number.isFinite(n) && n >= 0.35);
      mm.customProgression = list.length ? list : [1, 2, 4];
      warnings.push('Avertissement Risque : Progression personnalisée active — vérifiez votre limite de perte journalière.');
      break;
    }
    case 'rb_mm_max_stake':
      mm.maxStake = Math.max(0.35, extractFieldNum(blk, 'AMOUNT', 50));
      break;
    case 'rb_mm_min_stake':
      mm.minStake = Math.max(0.35, extractFieldNum(blk, 'AMOUNT', 0.35));
      break;
    case 'rb_mm_max_daily_loss':
      mm.maxDailyLoss = Math.max(0.35, extractFieldNum(blk, 'AMOUNT', 25));
      break;
    case 'rb_mm_daily_profit_target':
      mm.dailyProfitTarget = Math.max(0.35, extractFieldNum(blk, 'AMOUNT', 50));
      break;
    case 'rb_mm_max_consec_losses':
      mm.maxConsecutiveLosses = Math.max(1, Math.floor(extractFieldNum(blk, 'COUNT', 5)));
      break;
    case 'rb_mm_max_consec_wins':
      mm.maxConsecutiveWins = Math.max(1, Math.floor(extractFieldNum(blk, 'COUNT', 10)));
      break;
    case 'rb_mm_stop_at_balance':
      mm.stopAtBalance = Math.max(0, extractFieldNum(blk, 'BALANCE', 0));
      break;
    default:
      break;
  }
}

/**
 * Compile and strictly validate a Blockly workspace (JSON object or XML string)
 * into an executable Intermediate Representation (IR).
 */
function compileStrategy({ blocklyJson = null, blocklyXml = '', contractsFor = null } = {}) {
  const errors = [];
  const warnings = [];
  let workspaceObj = blocklyJson;

  if (!workspaceObj && blocklyXml) {
    try {
      workspaceObj = parseBlocklyXml(blocklyXml);
    } catch (err) {
      return {
        valid: false,
        errors: [`Erreur de lecture XML Blockly : ${err.message}`],
        warnings: [],
        unsupportedBlocks: [],
        ir: null,
      };
    }
  }

  if (!workspaceObj || !Array.isArray(workspaceObj?.blocks?.blocks)) {
    return {
      valid: false,
      errors: ['Workspace Blockly vide ou invalide. Ajoutez au moins les blocs Paramètres de Trade et Condition d\'Achat.'],
      warnings: [],
      unsupportedBlocks: [],
      ir: null,
    };
  }

  const topBlocks = workspaceObj.blocks.blocks;
  const allTypes = new Set();
  for (const b of topBlocks) collectAllBlockTypes(b, allTypes);

  // Strict check: NEVER silently discard unsupported blocks
  const unsupportedBlocks = Array.from(allTypes).filter((t) => !SUPPORTED_BLOCK_TYPES.has(t));
  if (unsupportedBlocks.length > 0) {
    return {
      valid: false,
      errors: [
        `Blocs non supportés détectés dans la stratégie : ${unsupportedBlocks.join(', ')}. Veuillez les remplacer par des blocs officiels Royalbot / Deriv SmartTrader.`,
      ],
      warnings: [],
      unsupportedBlocks,
      ir: null,
    };
  }

  const varIdToName = new Map();
  for (const v of workspaceObj.variables || []) {
    if (v?.id) varIdToName.set(v.id, v.name || v.id);
    if (v?.name) varIdToName.set(v.name, v.name);
  }

  const ctx = {
    hasTradeParams: false,
    hasPurchaseBlock: false,
    purchaseContracts: new Set(),
    warnings,
    tradeParams: {
      market: 'synthetic_index',
      submarket: 'random_index',
      symbol: 'R_100',
      contractType: 'CALL',
      stake: 1,
      duration: 5,
      durationUnit: 't',
      currency: 'USD',
      barrier: '',
      barrier2: '',
    },
    moneyManagement: {
      mode: 'fixed',
      baseStake: 1,
      percentOfBalance: 2,
      multiplier: 2,
      maxSteps: 4,
      unitStep: 0.5,
      customProgression: [],
      minStake: 0.35,
      maxStake: 100,
      maxDailyLoss: 50,
      dailyProfitTarget: 100,
      maxConsecutiveLosses: 0,
      maxConsecutiveWins: 0,
      stopAtBalance: 0,
    },
  };

  let initStatements = [];
  let beforePurchase = [];
  let duringPurchase = [];
  let afterPurchase = [];

  for (const b of topBlocks) {
    const f = b.fields || {};
    if (b.type === 'rb_trade_parameters' || b.type === 'trade_definition') {
      ctx.hasTradeParams = true;
      if (f.MARKET) ctx.tradeParams.market = String(f.MARKET);
      if (f.SYMBOL) ctx.tradeParams.symbol = String(f.SYMBOL);
      if (f.CONTRACT_TYPE) ctx.tradeParams.contractType = String(f.CONTRACT_TYPE).toUpperCase();
      if (f.CURRENCY) ctx.tradeParams.currency = String(f.CURRENCY).toUpperCase();
      if (f.STAKE !== undefined) ctx.tradeParams.stake = extractFieldNum(b, 'STAKE', ctx.tradeParams.stake);
      if (f.DURATION !== undefined) ctx.tradeParams.duration = extractFieldNum(b, 'DURATION', ctx.tradeParams.duration);
      if (f.DURATION_UNIT) ctx.tradeParams.durationUnit = String(f.DURATION_UNIT);
      if (f.BARRIER !== undefined && f.BARRIER !== '') ctx.tradeParams.barrier = String(f.BARRIER);
      if (f.BARRIER2 !== undefined && f.BARRIER2 !== '') ctx.tradeParams.barrier2 = String(f.BARRIER2);

      // Parse nested trade options / initialization / money management blocks
      compileStatementChain(getInputBlock(b, 'TRADE_OPTIONS'), varIdToName, ctx);
      compileStatementChain(getInputBlock(b, 'SUBMARKET'), varIdToName, ctx);
      initStatements = initStatements.concat(
        compileStatementChain(getInputBlock(b, 'INITIALIZATION'), varIdToName, ctx)
      );
      compileStatementChain(getInputBlock(b, 'MONEY_MANAGEMENT'), varIdToName, ctx);
    } else if (b.type === 'rb_before_purchase' || b.type === 'before_purchase') {
      beforePurchase = beforePurchase.concat(
        compileStatementChain(getInputBlock(b, 'BEFOREPURCHASE_STACK') || getInputBlock(b, 'STACK'), varIdToName, ctx)
      );
    } else if (b.type === 'rb_during_purchase' || b.type === 'during_purchase') {
      duringPurchase = duringPurchase.concat(
        compileStatementChain(getInputBlock(b, 'DURING_PURCHASE_STACK') || getInputBlock(b, 'STACK'), varIdToName, ctx)
      );
    } else if (b.type === 'rb_after_purchase' || b.type === 'after_purchase') {
      afterPurchase = afterPurchase.concat(
        compileStatementChain(getInputBlock(b, 'AFTERPURCHASE_STACK') || getInputBlock(b, 'STACK'), varIdToName, ctx)
      );
    }
  }

  // Sync baseStake with tradeParams.stake if user didn't add an explicit fixed_stake override
  if (ctx.tradeParams.stake > 0 && ctx.moneyManagement.mode !== 'fixed') {
    ctx.moneyManagement.baseStake = ctx.tradeParams.stake;
  } else if (ctx.moneyManagement.mode === 'fixed' && ctx.tradeParams.stake > 0 && !allTypes.has('rb_mm_fixed_stake')) {
    ctx.moneyManagement.baseStake = ctx.tradeParams.stake;
  }

  // Mandatory parameter validation
  if (!ctx.hasTradeParams) {
    errors.push('Bloc obligatoire manquant : "1. Paramètres de Trade" (Trade Parameters).');
  }
  if (!ctx.hasPurchaseBlock) {
    errors.push('Bloc obligatoire manquant : ajoutez au moins une Condition d\'Achat (Purchase) dans "2. Avant Achat".');
  }
  if (!ctx.tradeParams.symbol) {
    errors.push('Symbole de trading Deriv obligatoire.');
  }
  if (!Number.isFinite(ctx.tradeParams.stake) || ctx.tradeParams.stake < 0.35) {
    errors.push('La mise minimale Deriv SmartTrader est de 0.35.');
  }
  if (!Number.isFinite(ctx.tradeParams.duration) || ctx.tradeParams.duration < 1) {
    errors.push('La durée du contrat doit être >= 1.');
  }
  if (!VALID_DURATION_UNITS.has(ctx.tradeParams.durationUnit)) {
    errors.push(`Unité de durée invalide : ${ctx.tradeParams.durationUnit}.`);
  }
  for (const ct of ctx.purchaseContracts) {
    if (!VALID_CONTRACT_TYPES.has(ct)) {
      errors.push(`Type de contrat Deriv SmartTrader non supporté : ${ct}.`);
    }
  }

  // Live Deriv contracts_for compatibility check (when provided)
  if (contractsFor && Array.isArray(contractsFor.available) && contractsFor.available.length > 0) {
    const supportedSet = new Set(contractsFor.available.map((c) => String(c.contract_type || '').toUpperCase()));
    for (const ct of ctx.purchaseContracts) {
      if (!supportedSet.has(ct)) {
        errors.push(`Le contrat ${ct} n'est pas supporté par l'actif ${ctx.tradeParams.symbol} selon l'API officielle Deriv.`);
      }
    }
  }

  const ir = {
    version: 1,
    tradeParams: ctx.tradeParams,
    moneyManagement: ctx.moneyManagement,
    variables: (workspaceObj.variables || []).map((v) => v.name).filter(Boolean),
    initialization: initStatements,
    beforePurchase,
    duringPurchase,
    afterPurchase,
    purchaseContracts: Array.from(ctx.purchaseContracts),
  };

  return {
    valid: errors.length === 0,
    errors,
    warnings: Array.from(new Set(warnings)),
    unsupportedBlocks: [],
    ir,
  };
}

module.exports = {
  compileStrategy,
  parseBlocklyXml,
  SUPPORTED_BLOCK_TYPES,
  PURCHASE_CONDITION_MAP,
  VALID_CONTRACT_TYPES,
};
