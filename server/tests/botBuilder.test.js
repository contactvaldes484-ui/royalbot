'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { compileStrategy, parseBlocklyXml, PURCHASE_CONDITION_MAP, SUPPORTED_BLOCK_TYPES } = require('../src/services/BotStrategyCompiler');
const {
  computeNextStake,
  checkRiskStopConditions,
  evalExpr,
  execStatements,
  IsolatedBotRuntime,
} = require('../src/services/BotBuilderExecutionEngine');
const { runHistoricalBacktest } = require('../src/services/BotBacktestService');

// Load all 7 MongoDB models to verify schemas register cleanly
const UserStrategy = require('../src/models/UserStrategy');
const StrategyVersion = require('../src/models/StrategyVersion');
const BotConfiguration = require('../src/models/BotConfiguration');
const BotExecutionSession = require('../src/models/BotExecutionSession');
const BotTransaction = require('../src/models/BotTransaction');
const BotPerformance = require('../src/models/BotPerformance');
const BotExecutionLog = require('../src/models/BotExecutionLog');

function makeValidStrategyJson(purchaseBlockType = 'rb_purchase_rise', mmBlock = null) {
  return {
    blocks: {
      languageVersion: 0,
      blocks: [
        {
          type: 'rb_trade_parameters',
          fields: {
            MARKET: 'synthetic_index',
            SYMBOL: 'R_100',
            STAKE: 2,
            CURRENCY: 'USD',
            DURATION: 5,
            DURATION_UNIT: 't',
          },
          inputs: mmBlock ? { MONEY_MANAGEMENT: { block: mmBlock } } : {},
        },
        {
          type: 'rb_before_purchase',
          inputs: {
            BEFOREPURCHASE_STACK: {
              block: { type: purchaseBlockType, fields: { PREDICTION: '3', BARRIER: '+0.2', BARRIER2: '-0.2' } },
            },
          },
        },
        {
          type: 'rb_after_purchase',
          inputs: {
            AFTERPURCHASE_STACK: {
              block: { type: 'rb_trade_again' },
            },
          },
        },
      ],
    },
    variables: [{ id: 'v1', name: 'counter' }],
  };
}

describe('Royalbot Bot Builder — Models & Architecture', () => {
  it('loads all 7 MongoDB models with user ownership fields', () => {
    for (const model of [UserStrategy, StrategyVersion, BotConfiguration, BotExecutionSession, BotTransaction, BotPerformance, BotExecutionLog]) {
      assert.ok(model.schema.path('user'), `${model.modelName} must have user ownership field`);
    }
  });

  it('registers all 16 official Deriv SmartTrader purchase conditions', () => {
    assert.equal(Object.keys(PURCHASE_CONDITION_MAP).length, 16);
    for (const key of Object.keys(PURCHASE_CONDITION_MAP)) {
      assert.ok(SUPPORTED_BLOCK_TYPES.has(key), `Missing ${key} in SUPPORTED_BLOCK_TYPES`);
    }
  });
});

describe('Royalbot Bot Builder — Compiler, Validator & Strict XML Import', () => {
  it('compiles a valid strategy across all 16 SmartTrader purchase conditions', () => {
    for (const purchaseType of Object.keys(PURCHASE_CONDITION_MAP)) {
      const res = compileStrategy({ blocklyJson: makeValidStrategyJson(purchaseType) });
      assert.equal(res.valid, true, `Expected ${purchaseType} to compile cleanly: ${res.errors.join(', ')}`);
      assert.equal(res.ir.tradeParams.symbol, 'R_100');
      assert.equal(res.ir.tradeParams.stake, 2);
      assert.equal(res.ir.beforePurchase[0].type, 'purchase');
    }
  });

  it('rejects missing mandatory blocks and stake below Deriv minimum 0.35', () => {
    const emptyRes = compileStrategy({ blocklyJson: { blocks: { blocks: [] } } });
    assert.equal(emptyRes.valid, false);
    assert.ok(emptyRes.errors.length >= 2);

    const lowStake = makeValidStrategyJson();
    lowStake.blocks.blocks[0].fields.STAKE = 0.1;
    const lowRes = compileStrategy({ blocklyJson: lowStake });
    assert.equal(lowRes.valid, false);
    assert.ok(lowRes.errors.some((e) => e.includes('0.35')));
  });

  it('strictly rejects unsupported blocks in XML import without silently discarding them', () => {
    const badXml = `
      <xml xmlns="https://developers.google.com/blockly/xml">
        <block type="rb_trade_parameters">
          <field name="SYMBOL">R_100</field>
          <field name="STAKE">1</field>
          <field name="DURATION">5</field>
          <field name="DURATION_UNIT">t</field>
        </block>
        <block type="evil_unsupported_custom_block"></block>
      </xml>
    `;
    const res = compileStrategy({ blocklyXml: badXml });
    assert.equal(res.valid, false);
    assert.deepEqual(res.unsupportedBlocks, ['evil_unsupported_custom_block']);
  });

  it('parses official Deriv DBot XML structure cleanly', () => {
    const dbotXml = `
      <xml xmlns="https://developers.google.com/blockly/xml">
        <variables><variable id="x1">myStake</variable></variables>
        <block type="trade_definition">
          <statement name="TRADE_OPTIONS">
            <block type="trade_definition_market">
              <field name="MARKET_LIST">synthetic_index</field>
              <field name="SYMBOL_LIST">R_75</field>
              <next>
                <block type="trade_definition_tradeoptions">
                  <field name="DURATIONTYPE_LIST">t</field>
                  <field name="CURRENCY_LIST">USD</field>
                  <value name="DURATION"><shadow type="math_number"><field name="NUM">3</field></shadow></value>
                  <value name="AMOUNT"><shadow type="math_number"><field name="NUM">1.5</field></shadow></value>
                </block>
              </next>
            </block>
          </statement>
        </block>
        <block type="before_purchase">
          <statement name="BEFOREPURCHASE_STACK">
            <block type="purchase"><field name="PURCHASE_LIST">DIGITEVEN</field></block>
          </statement>
        </block>
        <block type="after_purchase">
          <statement name="AFTERPURCHASE_STACK">
            <block type="trade_again"></block>
          </statement>
        </block>
      </xml>
    `;
    const parsed = parseBlocklyXml(dbotXml);
    assert.equal(parsed.blocks.blocks.length, 3);
    const compiled = compileStrategy({ blocklyXml: dbotXml });
    assert.equal(compiled.valid, true, compiled.errors.join('; '));
    assert.equal(compiled.ir.tradeParams.symbol, 'R_75');
    assert.equal(compiled.ir.tradeParams.stake, 1.5);
    assert.equal(compiled.ir.tradeParams.duration, 3);
    assert.deepEqual(compiled.ir.purchaseContracts, ['DIGITEVEN']);
  });

  it('validates contract compatibility against Deriv contracts_for response', () => {
    const strat = makeValidStrategyJson('rb_purchase_even');
    const badContractsFor = { available: [{ contract_type: 'CALL' }, { contract_type: 'PUT' }] };
    const incompatible = compileStrategy({ blocklyJson: strat, contractsFor: badContractsFor });
    assert.equal(incompatible.valid, false);
    assert.ok(incompatible.errors.some((e) => e.includes('DIGITEVEN')));

    const goodContractsFor = { available: [{ contract_type: 'DIGITEVEN' }, { contract_type: 'DIGITODD' }] };
    const compatible = compileStrategy({ blocklyJson: strat, contractsFor: goodContractsFor });
    assert.equal(compatible.valid, true);
  });
});

describe('Royalbot Bot Builder — Money Management & Controlled Execution Engine', () => {
  it('computes Fixed, Percentage, Martingale, Reverse/Anti-Martingale, D\'Alembert & Custom stakes accurately', () => {
    const st = { balance: 1000, mmStep: 0 };
    assert.equal(computeNextStake({ mode: 'fixed', baseStake: 2, minStake: 0.35, maxStake: 50 }, st, 'loss'), 2);
    assert.equal(computeNextStake({ mode: 'percentage', percentOfBalance: 3, minStake: 0.35, maxStake: 50 }, st, null), 30);

    // Martingale x2 with maxSteps 3 and maxStake 50
    const mState = { balance: 1000, mmStep: 0 };
    const mCfg = { mode: 'martingale', baseStake: 1, multiplier: 2, maxSteps: 3, minStake: 0.35, maxStake: 50 };
    assert.equal(computeNextStake(mCfg, mState, 'loss'), 2);
    assert.equal(computeNextStake(mCfg, mState, 'loss'), 4);
    assert.equal(computeNextStake(mCfg, mState, 'loss'), 8);
    assert.equal(computeNextStake(mCfg, mState, 'loss'), 8); // capped at maxSteps=3
    assert.equal(computeNextStake(mCfg, mState, 'win'), 1);  // reset on win

    // Reverse Martingale
    const rmState = { balance: 1000, mmStep: 0 };
    const rmCfg = { mode: 'reverse_martingale', baseStake: 1, multiplier: 2, maxSteps: 2, minStake: 0.35, maxStake: 50 };
    assert.equal(computeNextStake(rmCfg, rmState, 'win'), 2);
    assert.equal(computeNextStake(rmCfg, rmState, 'win'), 4);
    assert.equal(computeNextStake(rmCfg, rmState, 'loss'), 1);

    // D'Alembert
    const daState = { balance: 1000, mmStep: 0 };
    const daCfg = { mode: 'dalembert', baseStake: 1, unitStep: 0.5, minStake: 0.35, maxStake: 50 };
    assert.equal(computeNextStake(daCfg, daState, 'loss'), 1.5);
    assert.equal(computeNextStake(daCfg, daState, 'loss'), 2.0);
    assert.equal(computeNextStake(daCfg, daState, 'win'), 1.5);

    // Custom progression
    const cState = { balance: 1000, mmStep: 0 };
    const cCfg = { mode: 'custom', baseStake: 1, customProgression: [1, 2.5, 6], minStake: 0.35, maxStake: 50 };
    assert.equal(computeNextStake(cCfg, cState, 'loss'), 2.5);
    assert.equal(computeNextStake(cCfg, cState, 'loss'), 6);
    assert.equal(computeNextStake(cCfg, cState, 'win'), 1);
  });

  it('triggers risk stop conditions (daily loss, profit target, consecutive streaks, target balance)', () => {
    assert.ok(checkRiskStopConditions({ dailyProfitTarget: 20 }, { netProfit: 21 }));
    assert.ok(checkRiskStopConditions({ maxDailyLoss: 15 }, { netProfit: -15.5 }));
    assert.ok(checkRiskStopConditions({ maxConsecutiveLosses: 3 }, { consecutiveLosses: 3, netProfit: -3 }));
    assert.ok(checkRiskStopConditions({ maxConsecutiveWins: 5 }, { consecutiveWins: 5, netProfit: 5 }));
    assert.ok(checkRiskStopConditions({ stopAtBalance: 1200 }, { balance: 1205, totalTrades: 4, netProfit: 205 }));
    assert.equal(checkRiskStopConditions({ dailyProfitTarget: 20, maxDailyLoss: 15 }, { netProfit: 5, balance: 1005 }), null);
  });

  it('evaluates Logic, Math, Variables, Sell Conditions & guards against infinite loops', () => {
    const state = {
      variables: { x: 10 },
      lastDigit: 7,
      balance: 500,
      openContract: { isValidToSell: true, profit: 3.5 },
    };
    const expr = {
      op: 'logic',
      operator: 'AND',
      a: { op: 'compare', operator: 'GT', a: { op: 'metric', metric: 'last_digit' }, b: { op: 'const', value: 5 } },
      b: { op: 'compare', operator: 'EQ', a: { op: 'percentage', percent: { op: 'const', value: 10 }, of: { op: 'metric', metric: 'balance' } }, b: { op: 'const', value: 50 } },
    };
    assert.equal(evalExpr(expr, state), true);

    // Sell if profit >= 3 should trigger when isValidToSell is true
    const sellRes = execStatements([{ type: 'sell_if_profit', amount: { op: 'const', value: 3 } }], state);
    assert.equal(sellRes.action, 'sell');

    // Early sell blocked when Deriv says isValidToSell = false
    state.openContract.isValidToSell = false;
    const noSellRes = execStatements([{ type: 'sell_if_profit', amount: { op: 'const', value: 3 } }], state);
    assert.equal(noSellRes.action, null);

    // Infinite loop protection
    const infRes = execStatements([
      {
        type: 'while_until',
        mode: 'WHILE',
        cond: { op: 'const', value: true },
        body: [{ type: 'var_change', name: 'x', delta: { op: 'const', value: 1 } }],
      },
    ], state);
    assert.ok(state.variables.x <= 65, 'While loop must be safely bounded');
    assert.ok(infRes !== null);
  });

  it('maintains strict execution isolation between two concurrent robots', () => {
    const compiled = compileStrategy({ blocklyJson: makeValidStrategyJson('rb_purchase_rise') });
    const rtA = new IsolatedBotRuntime({
      sessionDoc: { _id: 'sessA', user: 'u1', mode: 'demo', startBalance: 1000 },
      strategyDoc: { _id: 'stratA' },
      ir: compiled.ir,
      derivAccount: { _id: 'acc1', balance: 1000, currency: 'USD' },
    });
    const rtB = new IsolatedBotRuntime({
      sessionDoc: { _id: 'sessB', user: 'u1', mode: 'demo', startBalance: 2500 },
      strategyDoc: { _id: 'stratB' },
      ir: compiled.ir,
      derivAccount: { _id: 'acc1', balance: 2500, currency: 'USD' },
    });

    rtA.state.variables.secret = 999;
    rtA.purchaseLock = true;

    assert.equal(rtB.state.variables.secret, undefined, 'Robot B variables must be isolated from Robot A');
    assert.equal(rtB.purchaseLock, false, 'Robot B purchase lock must be isolated from Robot A');
    assert.equal(rtA.state.balance, 1000);
    assert.equal(rtB.state.balance, 2500);
  });
});

describe('Royalbot Bot Builder — Historical Backtester (Real Tick Format, Zero Fake Trades)', () => {
  it('simulates trades deterministically with full stats & explicit historical disclaimer', async () => {
    const syntheticRealFormatTicks = [];
    let px = 1000.0;
    for (let i = 0; i < 120; i++) {
      px = +(px + (i % 3 === 0 ? 0.45 : -0.21)).toFixed(2);
      syntheticRealFormatTicks.push({ price: px, time: 1700000000 + i * 2 });
    }

    const report = await runHistoricalBacktest({
      blocklyJson: makeValidStrategyJson('rb_purchase_rise', {
        type: 'rb_mm_martingale',
        fields: { MULTIPLIER: 2, MAX_STEPS: 3 },
      }),
      initialBalance: 1000,
      historicalTicks: syntheticRealFormatTicks,
      pipSizeOverride: 2,
    });

    assert.equal(report.success, true);
    assert.equal(report.mode, 'historical_simulation');
    assert.ok(report.disclaimer.includes('ne garantissent'));
    assert.ok(report.summary.totalTrades > 0);
    assert.equal(report.summary.totalTrades, report.summary.winningTrades + report.summary.losingTrades);
    assert.equal(report.trades.length, report.summary.totalTrades);
    assert.ok(report.warnings.some((w) => w.includes('Martingale')));
  });
});

describe('Royalbot Bot Builder — Frontend Google Blockly Integration Checks', () => {
  it('verifies Google Blockly dependency, 9 categories, Real Mode confirmation, and Emergency STOP', () => {
    const clientPkg = JSON.parse(fs.readFileSync(path.join(__dirname, '../../client/package.json'), 'utf8'));
    assert.ok(clientPkg.dependencies.blockly, 'blockly package must be in client/package.json');

    const toolboxSrc = fs.readFileSync(path.join(__dirname, '../../client/src/components/deriv/blockly-builder/toolbox.ts'), 'utf8');
    for (const cat of ['1. Trade Parameters', '2. Purchase Conditions', '3. Sell Conditions', '4. Logic', '5. Math', '6. Variables', '7. Loops & Sequence', '8. Trade Results', '9. Money Management']) {
      assert.ok(toolboxSrc.includes(cat), `Missing toolbox category: ${cat}`);
    }

    const uiSrc = fs.readFileSync(path.join(__dirname, '../../client/src/components/deriv/blockly-builder/RoyalbotBotBuilder.tsx'), 'utf8');
    assert.ok(uiSrc.includes('EMERGENCY STOP'), 'Missing Emergency STOP button');
    assert.ok(uiSrc.includes('realRiskAccepted'), 'Missing Real Mode explicit confirmation checkbox');
    assert.ok(uiSrc.includes('Simulation Historique'), 'Missing Historical Simulation distinction');
  });

  it('enforces admin activation/deactivation of Royalbot Bot Builder across UI, routes, and API', () => {
    const adminDash = fs.readFileSync(path.join(__dirname, '../../client/src/pages/admin/AdminDashboard.jsx'), 'utf8');
    assert.ok(adminDash.includes('Activer le Royalbot Bot Builder chez les utilisateurs'), 'Admin Settings missing Bot Builder toggle');

    const adminDeriv = fs.readFileSync(path.join(__dirname, '../../client/src/pages/admin/AdminDeriv.jsx'), 'utf8');
    assert.ok(adminDeriv.includes('handleQuickToggleBotBuilder') && adminDeriv.includes('fetchPlatformSettings'), 'AdminDeriv missing 1-click toggle + store sync');

    const layout = fs.readFileSync(path.join(__dirname, '../../client/src/components/layout/DashboardLayout.jsx'), 'utf8');
    assert.ok(layout.includes("platformSettings?.derivBotBuilderEnabled !== false"), 'DashboardLayout must hide Bot Builder menu when disabled');

    const pageGuard = fs.readFileSync(path.join(__dirname, '../../client/src/pages/dashboard/DashboardBotBuilder.tsx'), 'utf8');
    assert.ok(pageGuard.includes('Navigate to="/dashboard/deriv"'), 'DashboardBotBuilder must redirect non-admin users when disabled');

    const apiRoute = fs.readFileSync(path.join(__dirname, '../src/routes/botBuilder.js'), 'utf8');
    assert.ok(apiRoute.includes('ensureBotBuilderEnabled') && apiRoute.includes('derivBotBuilderEnabled === false'), 'API must enforce 403 when disabled for non-admins');
  });
});
