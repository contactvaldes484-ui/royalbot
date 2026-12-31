import { PURCHASE_BLOCKS_META } from './registerBlocks'

/**
 * Builds the 9-category Google Blockly Toolbox definition.
 * Dynamically filters Category 2 (Purchase Conditions) to ONLY show contracts
 * officially supported by the selected Deriv asset via `contracts_for`.
 */
export function buildBlocklyToolbox(supportedContractTypes: string[] = []) {
  const supportedSet = new Set(supportedContractTypes.map((c) => String(c).toUpperCase()))
  const filterEnabled = supportedSet.size > 0

  const purchaseContents: any[] = [
    { kind: 'block', type: 'rb_before_purchase' },
    ...PURCHASE_BLOCKS_META
      .filter((pb) => !filterEnabled || supportedSet.has(pb.contractType))
      .map((pb) => ({ kind: 'block', type: pb.type })),
  ]

  return {
    kind: 'categoryToolbox',
    contents: [
      {
        kind: 'category',
        name: '1. Trade Parameters',
        colour: '#334155',
        contents: [
          { kind: 'block', type: 'rb_trade_parameters' },
          { kind: 'block', type: 'rb_trade_market' },
          { kind: 'block', type: 'rb_trade_symbol' },
          { kind: 'block', type: 'rb_trade_contract' },
          { kind: 'block', type: 'rb_trade_stake' },
          { kind: 'block', type: 'rb_trade_duration' },
          { kind: 'block', type: 'rb_trade_currency' },
          { kind: 'block', type: 'rb_trade_barriers' },
        ],
      },
      {
        kind: 'category',
        name: '2. Purchase Conditions',
        colour: '#0d9488',
        contents: purchaseContents,
      },
      {
        kind: 'category',
        name: '3. Sell Conditions',
        colour: '#d97706',
        contents: [
          { kind: 'block', type: 'rb_during_purchase' },
          { kind: 'block', type: 'rb_sell_at_market' },
          {
            kind: 'block',
            type: 'rb_sell_if_profit',
            inputs: { AMOUNT: { shadow: { type: 'math_number', fields: { NUM: 1 } } } },
          },
          {
            kind: 'block',
            type: 'rb_sell_if_loss',
            inputs: { AMOUNT: { shadow: { type: 'math_number', fields: { NUM: 1 } } } },
          },
          { kind: 'block', type: 'rb_sell_if_condition' },
          { kind: 'block', type: 'rb_stop_selling_if' },
          { kind: 'block', type: 'rb_is_valid_to_sell' },
          { kind: 'block', type: 'rb_sell_profit_loss' },
        ],
      },
      {
        kind: 'category',
        name: '4. Logic',
        colour: '#0284c7',
        contents: [
          { kind: 'block', type: 'controls_if' },
          { kind: 'block', type: 'controls_if', extraState: { hasElse: true } },
          { kind: 'block', type: 'logic_compare' },
          { kind: 'block', type: 'logic_operation' },
          { kind: 'block', type: 'logic_negate' },
          { kind: 'block', type: 'logic_boolean' },
          { kind: 'block', type: 'logic_ternary' },
          { kind: 'block', type: 'logic_null' },
        ],
      },
      {
        kind: 'category',
        name: '5. Math',
        colour: '#4f46e5',
        contents: [
          { kind: 'block', type: 'math_number', fields: { NUM: 0 } },
          {
            kind: 'block',
            type: 'math_arithmetic',
            inputs: {
              A: { shadow: { type: 'math_number', fields: { NUM: 1 } } },
              B: { shadow: { type: 'math_number', fields: { NUM: 1 } } },
            },
          },
          {
            kind: 'block',
            type: 'math_modulo',
            inputs: {
              DIVIDEND: { shadow: { type: 'math_number', fields: { NUM: 10 } } },
              DIVISOR: { shadow: { type: 'math_number', fields: { NUM: 2 } } },
            },
          },
          {
            kind: 'block',
            type: 'rb_math_percentage',
            inputs: {
              PERCENT: { shadow: { type: 'math_number', fields: { NUM: 2 } } },
              OF: { shadow: { type: 'math_number', fields: { NUM: 100 } } },
            },
          },
          {
            kind: 'block',
            type: 'math_single',
            fields: { OP: 'ABS' },
            inputs: { NUM: { shadow: { type: 'math_number', fields: { NUM: -5 } } } },
          },
          {
            kind: 'block',
            type: 'math_round',
            inputs: { NUM: { shadow: { type: 'math_number', fields: { NUM: 3.14 } } } },
          },
          {
            kind: 'block',
            type: 'math_random_int',
            inputs: {
              FROM: { shadow: { type: 'math_number', fields: { NUM: 0 } } },
              TO: { shadow: { type: 'math_number', fields: { NUM: 9 } } },
            },
          },
          { kind: 'block', type: 'math_random_float' },
          {
            kind: 'block',
            type: 'rb_math_min_max',
            inputs: {
              A: { shadow: { type: 'math_number', fields: { NUM: 1 } } },
              B: { shadow: { type: 'math_number', fields: { NUM: 5 } } },
            },
          },
        ],
      },
      {
        kind: 'category',
        name: '6. Variables',
        colour: '#9333ea',
        custom: 'VARIABLE',
      },
      {
        kind: 'category',
        name: '6b. Trackers',
        colour: '#7e22ce',
        contents: [
          {
            kind: 'block',
            type: 'rb_var_init',
            inputs: { VALUE: { shadow: { type: 'math_number', fields: { NUM: 1 } } } },
          },
          { kind: 'block', type: 'rb_track_balance' },
          { kind: 'block', type: 'rb_track_total_profit' },
          { kind: 'block', type: 'rb_track_total_loss' },
          { kind: 'block', type: 'rb_track_consecutive_wins' },
          { kind: 'block', type: 'rb_track_consecutive_losses' },
          { kind: 'block', type: 'rb_track_trade_count' },
        ],
      },
      {
        kind: 'category',
        name: '7. Loops & Sequence',
        colour: '#2563eb',
        contents: [
          { kind: 'block', type: 'rb_after_purchase' },
          { kind: 'block', type: 'rb_trade_again' },
          {
            kind: 'block',
            type: 'controls_repeat_ext',
            inputs: { TIMES: { shadow: { type: 'math_number', fields: { NUM: 3 } } } },
          },
          { kind: 'block', type: 'controls_whileUntil' },
          {
            kind: 'block',
            type: 'controls_for',
            inputs: {
              FROM: { shadow: { type: 'math_number', fields: { NUM: 1 } } },
              TO: { shadow: { type: 'math_number', fields: { NUM: 5 } } },
              BY: { shadow: { type: 'math_number', fields: { NUM: 1 } } },
            },
          },
          { kind: 'block', type: 'controls_flow_statements' },
        ],
      },
      {
        kind: 'category',
        name: '8. Trade Results',
        colour: '#0369a1',
        contents: [
          { kind: 'block', type: 'rb_last_trade_result' },
          { kind: 'block', type: 'rb_last_trade_profit' },
          { kind: 'block', type: 'rb_last_trade_loss' },
          { kind: 'block', type: 'rb_contract_status' },
          { kind: 'block', type: 'rb_current_balance' },
          { kind: 'block', type: 'rb_total_profit' },
          { kind: 'block', type: 'rb_total_loss' },
          { kind: 'block', type: 'rb_win_count' },
          { kind: 'block', type: 'rb_loss_count' },
          { kind: 'block', type: 'rb_win_rate' },
          { kind: 'block', type: 'rb_last_tick' },
          { kind: 'block', type: 'rb_last_digit' },
          { kind: 'block', type: 'text', fields: { TEXT: 'Signal détecté' } },
          {
            kind: 'block',
            type: 'rb_notify',
            inputs: { MESSAGE: { shadow: { type: 'text', fields: { TEXT: 'Trade exécuté' } } } },
          },
        ],
      },
      {
        kind: 'category',
        name: '9. Money Management',
        colour: '#e11d48',
        contents: [
          { kind: 'block', type: 'rb_mm_fixed_stake' },
          { kind: 'block', type: 'rb_mm_percentage_stake' },
          { kind: 'block', type: 'rb_mm_martingale' },
          { kind: 'block', type: 'rb_mm_reverse_martingale' },
          { kind: 'block', type: 'rb_mm_anti_martingale' },
          { kind: 'block', type: 'rb_mm_dalembert' },
          { kind: 'block', type: 'rb_mm_custom_progression' },
          { kind: 'block', type: 'rb_mm_max_stake' },
          { kind: 'block', type: 'rb_mm_min_stake' },
          { kind: 'block', type: 'rb_mm_max_daily_loss' },
          { kind: 'block', type: 'rb_mm_daily_profit_target' },
          { kind: 'block', type: 'rb_mm_max_consec_losses' },
          { kind: 'block', type: 'rb_mm_max_consec_wins' },
          { kind: 'block', type: 'rb_mm_stop_at_balance' },
        ],
      },
    ],
  }
}
