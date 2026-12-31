import * as Blockly from 'blockly'
import type { DerivMarketSymbol } from './types'

const DEFAULT_SYMBOL_OPTIONS: Array<[string, string]> = [
  ['Volatility 100 Index (R_100)', 'R_100'],
  ['Volatility 75 Index (R_75)', 'R_75'],
  ['Volatility 50 Index (R_50)', 'R_50'],
  ['Volatility 25 Index (R_25)', 'R_25'],
  ['Volatility 10 Index (R_10)', 'R_10'],
  ['Volatility 100 (1s) (1HZ100V)', '1HZ100V'],
  ['Volatility 75 (1s) (1HZ75V)', '1HZ75V'],
  ['Volatility 50 (1s) (1HZ50V)', '1HZ50V'],
  ['Volatility 25 (1s) (1HZ25V)', '1HZ25V'],
  ['Volatility 10 (1s) (1HZ10V)', '1HZ10V'],
  ['Boom 1000 Index (BOOM1000)', 'BOOM1000'],
  ['Crash 1000 Index (CRASH1000)', 'CRASH1000'],
  ['Jump 10 Index (JD10)', 'JD10'],
  ['Jump 100 Index (JD100)', 'JD100'],
  ['EUR/USD (frxEURUSD)', 'frxEURUSD'],
  ['GBP/USD (frxGBPUSD)', 'frxGBPUSD'],
  ['USD/JPY (frxUSDJPY)', 'frxUSDJPY'],
]

const DEFAULT_MARKET_OPTIONS: Array<[string, string]> = [
  ['Indices Synthétiques', 'synthetic_index'],
  ['Forex (SmartTrader)', 'forex'],
  ['Indices Boursiers', 'indices'],
  ['Matières Premières', 'commodities'],
]

// Dynamic market/symbol catalog hydrated from official Deriv API (`active_symbols`)
let dynamicSymbolOptions: Array<[string, string]> = [...DEFAULT_SYMBOL_OPTIONS]
let dynamicMarketOptions: Array<[string, string]> = [...DEFAULT_MARKET_OPTIONS]

function sanitizeDropdownOptions(
  opts: Array<[any, any]>,
  fallback: Array<[string, string]>
): Array<[string, string]> {
  const seen = new Set<string>()
  const clean: Array<[string, string]> = []
  for (const item of opts || []) {
    if (!Array.isArray(item) || item.length < 2) continue
    const label = typeof item[0] === 'string' ? item[0].trim() : ''
    const value = typeof item[1] === 'string' ? item[1].trim() : ''
    if (!label || !value || seen.has(value)) continue
    seen.add(value)
    clean.push([label, value])
  }
  return clean.length > 0 ? clean : [...fallback]
}

function safeOptionsWithValue(
  base: Array<[string, string]>,
  currentVal: unknown,
  fallback: Array<[string, string]>
): Array<[string, string]> {
  const cleanBase = sanitizeDropdownOptions(base, fallback)
  const val = typeof currentVal === 'string' ? currentVal.trim() : ''
  if (!val || cleanBase.some(([, v]) => v === val)) return cleanBase
  return [[val, val], ...cleanBase]
}

export function updateDynamicDerivCatalog(symbols: DerivMarketSymbol[]) {
  if (!Array.isArray(symbols) || symbols.length === 0) return
  const seenMarkets = new Map<string, string>()
  const nextSyms: Array<[string, string]> = []
  for (const raw of symbols as any[]) {
    if (!raw || typeof raw !== 'object') continue
    const symCode = typeof (raw.symbol || raw.underlying_symbol) === 'string'
      ? String(raw.symbol || raw.underlying_symbol).trim()
      : ''
    const dispName = typeof (raw.displayName || raw.display_name) === 'string'
      ? String(raw.displayName || raw.display_name).trim()
      : symCode
    const mktCode = typeof raw.market === 'string' ? raw.market.trim() : ''
    const mktDisp = typeof (raw.marketDisplay || raw.market_display_name) === 'string'
      ? String(raw.marketDisplay || raw.market_display_name).trim()
      : mktCode

    if (mktCode && mktDisp && !seenMarkets.has(mktCode)) {
      seenMarkets.set(mktCode, mktDisp)
    }
    if (symCode) {
      nextSyms.push([dispName ? `${dispName} (${symCode})` : symCode, symCode])
    }
  }
  if (seenMarkets.size > 0) {
    dynamicMarketOptions = sanitizeDropdownOptions(
      Array.from(seenMarkets.entries()).map(([val, label]) => [label, val]),
      DEFAULT_MARKET_OPTIONS
    )
  }
  if (nextSyms.length > 0) {
    dynamicSymbolOptions = sanitizeDropdownOptions(nextSyms, DEFAULT_SYMBOL_OPTIONS)
  }
}

export const PURCHASE_BLOCKS_META = [
  { type: 'rb_purchase_rise',     contractType: 'CALL',        label: 'Acheter Rise (Hausse)',        barriers: 0, tooltip: 'Achète un contrat Rise (CALL) : gagne si le spot final est strictement supérieur au spot d\'entrée.' },
  { type: 'rb_purchase_fall',     contractType: 'PUT',         label: 'Acheter Fall (Baisse)',        barriers: 0, tooltip: 'Achète un contrat Fall (PUT) : gagne si le spot final est strictement inférieur au spot d\'entrée.' },
  { type: 'rb_purchase_higher',   contractType: 'CALL',        label: 'Acheter Higher (Barrière +)',  barriers: 1, defaultBarrier: '+0.1', tooltip: 'Contrat Higher (CALL avec barrière) : gagne si le spot final dépasse la barrière.' },
  { type: 'rb_purchase_lower',    contractType: 'PUT',         label: 'Acheter Lower (Barrière -)',   barriers: 1, defaultBarrier: '-0.1', tooltip: 'Contrat Lower (PUT avec barrière) : gagne si le spot final termine sous la barrière.' },
  { type: 'rb_purchase_touch',    contractType: 'ONETOUCH',    label: 'Acheter Touch',                barriers: 1, defaultBarrier: '+0.5', tooltip: 'Contrat Touch (ONETOUCH) : gagne si le marché touche la barrière avant expiration.' },
  { type: 'rb_purchase_notouch',  contractType: 'NOTOUCH',     label: 'Acheter No Touch',             barriers: 1, defaultBarrier: '+0.5', tooltip: 'Contrat No Touch (NOTOUCH) : gagne si le marché ne touche jamais la barrière.' },
  { type: 'rb_purchase_ends_in',  contractType: 'EXPIRYRANGE', label: 'Acheter Ends In',              barriers: 2, defaultBarrier: '+0.5', defaultBarrier2: '-0.5', tooltip: 'Contrat Ends In (EXPIRYRANGE) : gagne si le spot final se trouve entre les 2 barrières.' },
  { type: 'rb_purchase_ends_out', contractType: 'EXPIRYMISS',  label: 'Acheter Ends Out',             barriers: 2, defaultBarrier: '+0.5', defaultBarrier2: '-0.5', tooltip: 'Contrat Ends Out (EXPIRYMISS) : gagne si le spot final termine hors des 2 barrières.' },
  { type: 'rb_purchase_stays_in', contractType: 'RANGE',       label: 'Acheter Stays In',             barriers: 2, defaultBarrier: '+1.0', defaultBarrier2: '-1.0', tooltip: 'Contrat Stays In (RANGE) : gagne si le prix reste strictement entre les 2 barrières.' },
  { type: 'rb_purchase_goes_out', contractType: 'UPORDOWN',    label: 'Acheter Goes Out',             barriers: 2, defaultBarrier: '+1.0', defaultBarrier2: '-1.0', tooltip: 'Contrat Goes Out (UPORDOWN) : gagne si le prix franchit l\'une des 2 barrières.' },
  { type: 'rb_purchase_matches',  contractType: 'DIGITMATCH',  label: 'Acheter Matches (Chiffre)',    barriers: 1, isDigit: true, defaultBarrier: '5', tooltip: 'Contrat Matches (DIGITMATCH) : gagne si le dernier chiffre correspond à votre prédiction.' },
  { type: 'rb_purchase_differs',  contractType: 'DIGITDIFF',   label: 'Acheter Differs (Chiffre)',    barriers: 1, isDigit: true, defaultBarrier: '5', tooltip: 'Contrat Differs (DIGITDIFF) : gagne si le dernier chiffre diffère de votre prédiction.' },
  { type: 'rb_purchase_even',     contractType: 'DIGITEVEN',   label: 'Acheter Even (Pair)',          barriers: 0, tooltip: 'Contrat Even (DIGITEVEN) : gagne si le dernier chiffre du tick final est pair (0,2,4,6,8).' },
  { type: 'rb_purchase_odd',      contractType: 'DIGITODD',    label: 'Acheter Odd (Impair)',         barriers: 0, tooltip: 'Contrat Odd (DIGITODD) : gagne si le dernier chiffre du tick final est impair (1,3,5,7,9).' },
  { type: 'rb_purchase_over',     contractType: 'DIGITOVER',   label: 'Acheter Over (Supérieur à)',   barriers: 1, isDigit: true, defaultBarrier: '3', tooltip: 'Contrat Over (DIGITOVER) : gagne si le dernier chiffre est strictement supérieur à la prédiction.' },
  { type: 'rb_purchase_under',    contractType: 'DIGITUNDER',  label: 'Acheter Under (Inférieur à)',  barriers: 1, isDigit: true, defaultBarrier: '6', tooltip: 'Contrat Under (DIGITUNDER) : gagne si le dernier chiffre est strictement inférieur à la prédiction.' },
]

let registered = false

export function registerRoyalbotBlocks() {
  if (registered) return
  registered = true

  // ── CATEGORY 1: TRADE PARAMETERS (Root + modular blocks) ──────────────────
  Blockly.Blocks['rb_trade_parameters'] = {
    init() {
      this.appendDummyInput()
        .appendField('1. Paramètres de Trade (Deriv SmartTrader)')
      this.appendDummyInput()
        .appendField('Marché')
        .appendField(new Blockly.FieldDropdown(function (this: any) { return safeOptionsWithValue(dynamicMarketOptions, this?.getValue?.(), DEFAULT_MARKET_OPTIONS) }), 'MARKET')
        .appendField('Actif')
        .appendField(new Blockly.FieldDropdown(function (this: any) { return safeOptionsWithValue(dynamicSymbolOptions, this?.getValue?.(), DEFAULT_SYMBOL_OPTIONS) }), 'SYMBOL')
      this.appendDummyInput()
        .appendField('Mise')
        .appendField(new Blockly.FieldNumber(1, 0.35, 50000, 0.01), 'STAKE')
        .appendField('Devise')
        .appendField(new Blockly.FieldDropdown([['USD', 'USD'], ['EUR', 'EUR'], ['GBP', 'GBP'], ['BTC', 'BTC'], ['ETH', 'ETH'], ['USDT', 'eUSDT']]), 'CURRENCY')
      this.appendDummyInput()
        .appendField('Durée')
        .appendField(new Blockly.FieldNumber(5, 1, 365, 1), 'DURATION')
        .appendField(new Blockly.FieldDropdown([['Ticks', 't'], ['Secondes', 's'], ['Minutes', 'm'], ['Heures', 'h'], ['Jours', 'd']]), 'DURATION_UNIT')
      this.appendStatementInput('INITIALIZATION')
        .setCheck(null)
        .appendField('Initialisation (au démarrage)')
      this.appendStatementInput('MONEY_MANAGEMENT')
        .setCheck(null)
        .appendField('Money Management & Risque')
      this.setColour('#1e293b')
      this.setTooltip('Bloc principal obligatoire : configure le marché, le symbole Deriv, la mise, la durée, l\'initialisation et le Money Management.')
    },
  }

  Blockly.Blocks['rb_trade_market'] = {
    init() {
      this.appendDummyInput()
        .appendField('Marché Deriv')
        .appendField(new Blockly.FieldDropdown(function (this: any) { return safeOptionsWithValue(dynamicMarketOptions, this?.getValue?.(), DEFAULT_MARKET_OPTIONS) }), 'MARKET')
      this.setPreviousStatement(true, null)
      this.setNextStatement(true, null)
      this.setColour('#334155')
      this.setTooltip('Sélectionne le marché SmartTrader Deriv.')
    },
  }

  Blockly.Blocks['rb_trade_symbol'] = {
    init() {
      this.appendDummyInput()
        .appendField('Symbole Deriv')
        .appendField(new Blockly.FieldDropdown(function (this: any) { return safeOptionsWithValue(dynamicSymbolOptions, this?.getValue?.(), DEFAULT_SYMBOL_OPTIONS) }), 'SYMBOL')
      this.setPreviousStatement(true, null)
      this.setNextStatement(true, null)
      this.setColour('#334155')
      this.setTooltip('Sélectionne l\'actif de trading Deriv (Indices synthétiques ou Forex SmartTrader compatible).')
    },
  }

  Blockly.Blocks['rb_trade_contract'] = {
    init() {
      this.appendDummyInput()
        .appendField('Contrat principal')
        .appendField(new Blockly.FieldDropdown([
          ['Rise (CALL)', 'CALL'],
          ['Fall (PUT)', 'PUT'],
          ['Even (DIGITEVEN)', 'DIGITEVEN'],
          ['Odd (DIGITODD)', 'DIGITODD'],
          ['Over (DIGITOVER)', 'DIGITOVER'],
          ['Under (DIGITUNDER)', 'DIGITUNDER'],
          ['Matches (DIGITMATCH)', 'DIGITMATCH'],
          ['Differs (DIGITDIFF)', 'DIGITDIFF'],
          ['Touch (ONETOUCH)', 'ONETOUCH'],
          ['No Touch (NOTOUCH)', 'NOTOUCH'],
          ['Ends In (EXPIRYRANGE)', 'EXPIRYRANGE'],
          ['Ends Out (EXPIRYMISS)', 'EXPIRYMISS'],
          ['Stays In (RANGE)', 'RANGE'],
          ['Goes Out (UPORDOWN)', 'UPORDOWN'],
        ]), 'CONTRACT_TYPE')
      this.setPreviousStatement(true, null)
      this.setNextStatement(true, null)
      this.setColour('#334155')
      this.setTooltip('Définit le type de contrat SmartTrader par défaut.')
    },
  }

  Blockly.Blocks['rb_trade_stake'] = {
    init() {
      this.appendDummyInput()
        .appendField('Définir Mise')
        .appendField(new Blockly.FieldNumber(1, 0.35, 50000, 0.01), 'STAKE')
      this.setPreviousStatement(true, null)
      this.setNextStatement(true, null)
      this.setColour('#334155')
      this.setTooltip('Définit la mise (minimum 0.35 sur Deriv SmartTrader).')
    },
  }

  Blockly.Blocks['rb_trade_duration'] = {
    init() {
      this.appendDummyInput()
        .appendField('Durée')
        .appendField(new Blockly.FieldNumber(5, 1, 365, 1), 'DURATION')
        .appendField(new Blockly.FieldDropdown([['Ticks', 't'], ['Secondes', 's'], ['Minutes', 'm'], ['Heures', 'h'], ['Jours', 'd']]), 'DURATION_UNIT')
      this.setPreviousStatement(true, null)
      this.setNextStatement(true, null)
      this.setColour('#334155')
      this.setTooltip('Définit la durée et l\'unité du contrat Deriv.')
    },
  }

  Blockly.Blocks['rb_trade_currency'] = {
    init() {
      this.appendDummyInput()
        .appendField('Devise')
        .appendField(new Blockly.FieldDropdown([['USD', 'USD'], ['EUR', 'EUR'], ['GBP', 'GBP'], ['BTC', 'BTC'], ['ETH', 'ETH'], ['USDT', 'eUSDT']]), 'CURRENCY')
      this.setPreviousStatement(true, null)
      this.setNextStatement(true, null)
      this.setColour('#334155')
      this.setTooltip('Définit la devise du contrat.')
    },
  }

  Blockly.Blocks['rb_trade_barriers'] = {
    init() {
      this.appendDummyInput()
        .appendField('Barrière 1')
        .appendField(new Blockly.FieldTextInput('+0.1'), 'BARRIER')
        .appendField('Barrière 2')
        .appendField(new Blockly.FieldTextInput(''), 'BARRIER2')
      this.setPreviousStatement(true, null)
      this.setNextStatement(true, null)
      this.setColour('#334155')
      this.setTooltip('Configure les barrières (Higher/Lower, Touch/No Touch, Ends In/Out, Stays In/Goes Out).')
    },
  }

  // ── CATEGORY 2: PURCHASE CONDITIONS ───────────────────────────────────────
  Blockly.Blocks['rb_before_purchase'] = {
    init() {
      this.appendDummyInput().appendField('2. Avant Achat (Conditions d\'Entrée)')
      this.appendStatementInput('BEFOREPURCHASE_STACK').setCheck(null)
      this.setColour('#0f766e')
      this.setTooltip('Exécuté à chaque nouveau tick pour décider d\'acheter un contrat Deriv SmartTrader.')
    },
  }

  for (const pb of PURCHASE_BLOCKS_META) {
    Blockly.Blocks[pb.type] = {
      init() {
        const row = this.appendDummyInput().appendField(pb.label)
        if (pb.isDigit) {
          row.appendField('Chiffre').appendField(new Blockly.FieldDropdown([
            ['0', '0'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'],
            ['5', '5'], ['6', '6'], ['7', '7'], ['8', '8'], ['9', '9'],
          ]), 'PREDICTION')
        } else if (pb.barriers >= 1) {
          row.appendField('Barrière').appendField(new Blockly.FieldTextInput(pb.defaultBarrier || '+0.1'), 'BARRIER')
          if (pb.barriers === 2) {
            row.appendField('B2').appendField(new Blockly.FieldTextInput(pb.defaultBarrier2 || '-0.1'), 'BARRIER2')
          }
        }
        this.setPreviousStatement(true, null)
        this.setNextStatement(true, null)
        this.setColour('#0d9488')
        this.setTooltip(pb.tooltip)
      },
    }
  }

  // ── CATEGORY 3: SELL CONDITIONS (DURING PURCHASE) ─────────────────────────
  Blockly.Blocks['rb_during_purchase'] = {
    init() {
      this.appendDummyInput().appendField('3. Pendant le Contrat (Vente Anticipée)')
      this.appendStatementInput('DURING_PURCHASE_STACK').setCheck(null)
      this.setColour('#b45309')
      this.setTooltip('Surveille le contrat ouvert et vend de façon anticipée uniquement si autorisé par Deriv (is_valid_to_sell).')
    },
  }

  Blockly.Blocks['rb_sell_at_market'] = {
    init() {
      this.appendDummyInput().appendField('Vendre le contrat au marché')
      this.setPreviousStatement(true, null)
      this.setNextStatement(true, null)
      this.setColour('#d97706')
      this.setTooltip('Vend immédiatement le contrat ouvert si Deriv autorise la vente anticipée.')
    },
  }

  Blockly.Blocks['rb_sell_if_profit'] = {
    init() {
      this.appendValueInput('AMOUNT')
        .setCheck('Number')
        .appendField('Vendre si profit >=')
      this.setInputsInline(true)
      this.setPreviousStatement(true, null)
      this.setNextStatement(true, null)
      this.setColour('#d97706')
      this.setTooltip('Déclenche une vente anticipée dès que le gain flottant atteint le montant indiqué.')
    },
  }

  Blockly.Blocks['rb_sell_if_loss'] = {
    init() {
      this.appendValueInput('AMOUNT')
        .setCheck('Number')
        .appendField('Vendre si perte >=')
      this.setInputsInline(true)
      this.setPreviousStatement(true, null)
      this.setNextStatement(true, null)
      this.setColour('#d97706')
      this.setTooltip('Coupe la position en vente anticipée dès que la perte flottante atteint le seuil indiqué.')
    },
  }

  Blockly.Blocks['rb_sell_if_condition'] = {
    init() {
      this.appendValueInput('CONDITION')
        .setCheck('Boolean')
        .appendField('Vendre si condition')
      this.setInputsInline(true)
      this.setPreviousStatement(true, null)
      this.setNextStatement(true, null)
      this.setColour('#d97706')
      this.setTooltip('Vend le contrat anticipativement lorsqu\'une condition logique est vraie.')
    },
  }

  Blockly.Blocks['rb_stop_selling_if'] = {
    init() {
      this.appendValueInput('CONDITION')
        .setCheck('Boolean')
        .appendField('Bloquer vente anticipée si')
      this.setInputsInline(true)
      this.setPreviousStatement(true, null)
      this.setNextStatement(true, null)
      this.setColour('#92400e')
      this.setTooltip('Empêche la vente anticipée lorsque la condition est satisfaite.')
    },
  }

  Blockly.Blocks['rb_is_valid_to_sell'] = {
    init() {
      this.appendDummyInput().appendField('Vente anticipée autorisée ?')
      this.setOutput(true, 'Boolean')
      this.setColour('#f59e0b')
      this.setTooltip('Retourne VRAI si Deriv autorise la vente anticipée sur le contrat ouvert.')
    },
  }

  Blockly.Blocks['rb_sell_profit_loss'] = {
    init() {
      this.appendDummyInput().appendField('Profit/Perte flottant contrat ouvert')
      this.setOutput(true, 'Number')
      this.setColour('#f59e0b')
      this.setTooltip('Retourne le profit ou la perte en direct du contrat actuellement ouvert.')
    },
  }

  // ── CATEGORY 5: EXTRA MATH BLOCKS ─────────────────────────────────────────
  Blockly.Blocks['rb_math_percentage'] = {
    init() {
      this.appendValueInput('PERCENT').setCheck('Number')
      this.appendValueInput('OF').setCheck('Number').appendField('% de')
      this.setInputsInline(true)
      this.setOutput(true, 'Number')
      this.setColour('#4f46e5')
      this.setTooltip('Calcule X % d\'un nombre (ex: 2 % du solde).')
    },
  }

  Blockly.Blocks['rb_math_min_max'] = {
    init() {
      this.appendDummyInput()
        .appendField(new Blockly.FieldDropdown([['Minimum', 'MIN'], ['Maximum', 'MAX']]), 'OP')
        .appendField('de')
      this.appendValueInput('A').setCheck('Number')
      this.appendValueInput('B').setCheck('Number').appendField('et')
      this.setInputsInline(true)
      this.setOutput(true, 'Number')
      this.setColour('#4f46e5')
      this.setTooltip('Retourne le minimum ou le maximum entre deux nombres.')
    },
  }

  // ── CATEGORY 6: VARIABLES & TRACKERS ──────────────────────────────────────
  Blockly.Blocks['rb_var_init'] = {
    init() {
      this.appendValueInput('VALUE')
        .appendField('Initialiser')
        .appendField(new Blockly.FieldVariable('mise'), 'VAR')
        .appendField('à')
      this.setInputsInline(true)
      this.setPreviousStatement(true, null)
      this.setNextStatement(true, null)
      this.setColour('#9333ea')
      this.setTooltip('Initialise une variable personnalisée au démarrage du robot.')
    },
  }

  const metricBlocks: Array<[string, string, string, string]> = [
    ['rb_track_balance',            'Solde actuel',              '#9333ea', 'Solde en direct du compte Deriv connecté.'],
    ['rb_track_total_profit',       'Profit total (gains)',      '#9333ea', 'Somme totale des gains de la session.'],
    ['rb_track_total_loss',         'Perte totale (pertes)',     '#9333ea', 'Somme totale des pertes de la session.'],
    ['rb_track_consecutive_wins',   'Gains consécutifs',         '#9333ea', 'Nombre de trades gagnants d\'affilée.'],
    ['rb_track_consecutive_losses', 'Pertes consécutives',       '#9333ea', 'Nombre de trades perdants d\'affilée.'],
    ['rb_track_trade_count',        'Nombre total de trades',    '#9333ea', 'Nombre total de contrats exécutés dans la session.'],
    // Category 8: Trade Results & Live Market
    ['rb_last_trade_profit',        'Profit du dernier trade',   '#0284c7', 'Profit net (positif ou négatif) du dernier contrat clôturé.'],
    ['rb_last_trade_loss',          'Perte du dernier trade',    '#0284c7', 'Montant positif de la perte du dernier contrat (0 si gagné).'],
    ['rb_current_balance',          'Balance du compte',         '#0284c7', 'Solde disponible actuel sur le compte Deriv.'],
    ['rb_total_profit',             'Profit net de session',     '#0284c7', 'Profit total cumulé de la session.'],
    ['rb_total_loss',               'Pertes cumulées session',   '#0284c7', 'Total des pertes cumulées de la session.'],
    ['rb_win_count',                'Nombre de trades gagnés',   '#0284c7', 'Total de contrats gagnés.'],
    ['rb_loss_count',               'Nombre de trades perdus',   '#0284c7', 'Total de contrats perdus.'],
    ['rb_win_rate',                 'Taux de réussite (%)',      '#0284c7', 'Pourcentage de trades gagnants (0 à 100).'],
    ['rb_last_tick',                'Dernier prix (Tick)',       '#0369a1', 'Dernier prix reçu en temps réel depuis Deriv.'],
    ['rb_last_digit',               'Dernier chiffre (0-9)',     '#0369a1', 'Dernier chiffre décimal du dernier tick Deriv.'],
  ]

  for (const [type, label, colour, tooltip] of metricBlocks) {
    Blockly.Blocks[type] = {
      init() {
        this.appendDummyInput().appendField(label)
        this.setOutput(true, 'Number')
        this.setColour(colour)
        this.setTooltip(tooltip)
      },
    }
  }

  Blockly.Blocks['rb_last_trade_result'] = {
    init() {
      this.appendDummyInput()
        .appendField('Dernier trade est')
        .appendField(new Blockly.FieldDropdown([['Gagné (Win)', 'win'], ['Perdu (Loss)', 'loss']]), 'CHECK_RESULT')
      this.setOutput(true, 'Boolean')
      this.setColour('#0284c7')
      this.setTooltip('Retourne VRAI si le dernier contrat clôturé correspond au résultat sélectionné.')
    },
  }

  Blockly.Blocks['rb_contract_status'] = {
    init() {
      this.appendDummyInput().appendField('Statut du contrat')
      this.setOutput(true, 'String')
      this.setColour('#0284c7')
      this.setTooltip('Retourne le statut actuel : open, win, loss ou none.')
    },
  }

  Blockly.Blocks['rb_notify'] = {
    init() {
      this.appendValueInput('MESSAGE')
        .appendField('Journal / Alerte')
        .appendField(new Blockly.FieldDropdown([['Info', 'info'], ['Avertissement', 'warn'], ['Erreur', 'error']]), 'LEVEL')
      this.setInputsInline(true)
      this.setPreviousStatement(true, null)
      this.setNextStatement(true, null)
      this.setColour('#0284c7')
      this.setTooltip('Écrit un message personnalisé dans les logs d\'exécution du robot.')
    },
  }

  // ── CATEGORY 7: AFTER PURCHASE & RESTART SEQUENCE ─────────────────────────
  Blockly.Blocks['rb_after_purchase'] = {
    init() {
      this.appendDummyInput().appendField('4. Après Achat (Résultat & Répétition)')
      this.appendStatementInput('AFTERPURCHASE_STACK').setCheck(null)
      this.setColour('#1d4ed8')
      this.setTooltip('Exécuté après chaque clôture de contrat pour analyser le résultat et décider de relancer ou stopper.')
    },
  }

  Blockly.Blocks['rb_trade_again'] = {
    init() {
      this.appendDummyInput().appendField('Relancer la séquence de trading (Trade Again)')
      this.setPreviousStatement(true, null)
      this.setColour('#2563eb')
      this.setTooltip('Relance le prochain cycle d\'analyse et d\'achat tant que les limites de risque ne sont pas atteintes.')
    },
  }

  // ── CATEGORY 9: MONEY MANAGEMENT ──────────────────────────────────────────
  Blockly.Blocks['rb_mm_fixed_stake'] = {
    init() {
      this.appendDummyInput()
        .appendField('Mise Fixe :')
        .appendField(new Blockly.FieldNumber(1, 0.35, 50000, 0.01), 'STAKE')
      this.setPreviousStatement(true, null)
      this.setNextStatement(true, null)
      this.setColour('#be123c')
      this.setTooltip('Utilise une mise fixe identique à chaque trade (risque maîtrisé).')
    },
  }

  Blockly.Blocks['rb_mm_percentage_stake'] = {
    init() {
      this.appendDummyInput()
        .appendField('Mise en % du solde :')
        .appendField(new Blockly.FieldNumber(2, 0.1, 50, 0.1), 'PERCENT')
        .appendField('%')
      this.setPreviousStatement(true, null)
      this.setNextStatement(true, null)
      this.setColour('#be123c')
      this.setTooltip('Calcule automatiquement la mise en pourcentage du solde disponible.')
    },
  }

  Blockly.Blocks['rb_mm_martingale'] = {
    init() {
      this.appendDummyInput()
        .appendField('⚠ Martingale ×')
        .appendField(new Blockly.FieldNumber(2, 1.1, 10, 0.1), 'MULTIPLIER')
        .appendField('Max paliers')
        .appendField(new Blockly.FieldNumber(4, 1, 12, 1), 'MAX_STEPS')
      this.setPreviousStatement(true, null)
      this.setNextStatement(true, null)
      this.setColour('#e11d48')
      this.setTooltip('ATTENTION RISQUE ÉLEVÉ : multiplie la mise après chaque perte jusqu\'au prochain gain (plafonné au max paliers).')
    },
  }

  Blockly.Blocks['rb_mm_reverse_martingale'] = {
    init() {
      this.appendDummyInput()
        .appendField('⚠ Reverse Martingale ×')
        .appendField(new Blockly.FieldNumber(2, 1.1, 10, 0.1), 'MULTIPLIER')
        .appendField('Max paliers')
        .appendField(new Blockly.FieldNumber(3, 1, 12, 1), 'MAX_STEPS')
      this.setPreviousStatement(true, null)
      this.setNextStatement(true, null)
      this.setColour('#e11d48')
      this.setTooltip('Multiplie la mise après chaque gain consécutif et réinitialise après une perte.')
    },
  }

  Blockly.Blocks['rb_mm_anti_martingale'] = {
    init() {
      this.appendDummyInput()
        .appendField('Anti-Martingale ×')
        .appendField(new Blockly.FieldNumber(1.5, 1.1, 10, 0.1), 'MULTIPLIER')
        .appendField('Max paliers')
        .appendField(new Blockly.FieldNumber(3, 1, 12, 1), 'MAX_STEPS')
      this.setPreviousStatement(true, null)
      this.setNextStatement(true, null)
      this.setColour('#be123c')
      this.setTooltip('Augmente modérément la mise en série gagnante et revient à la mise initiale sur perte.')
    },
  }

  Blockly.Blocks['rb_mm_dalembert'] = {
    init() {
      this.appendDummyInput()
        .appendField('⚠ D\'Alembert | Unité +')
        .appendField(new Blockly.FieldNumber(0.5, 0.1, 500, 0.1), 'UNIT')
      this.setPreviousStatement(true, null)
      this.setNextStatement(true, null)
      this.setColour('#be123c')
      this.setTooltip('Ajoute une unité après chaque perte et retire une unité après chaque gain.')
    },
  }

  Blockly.Blocks['rb_mm_custom_progression'] = {
    init() {
      this.appendDummyInput()
        .appendField('⚠ Progression custom :')
        .appendField(new Blockly.FieldTextInput('1, 2, 4, 8'), 'PROGRESSION')
      this.setPreviousStatement(true, null)
      this.setNextStatement(true, null)
      this.setColour('#e11d48')
      this.setTooltip('Liste de mises séparées par virgules appliquée en cas de pertes consécutives.')
    },
  }

  const riskCapBlocks: Array<[string, string, string, number, number, number, string]> = [
    ['rb_mm_max_stake',           'Mise Maximum :',             'AMOUNT',  50,   0.35, 50000, 'Plafond absolu qu\'aucune mise ne peut dépasser.'],
    ['rb_mm_min_stake',           'Mise Minimum :',             'AMOUNT',  0.35, 0.35, 10000, 'Plancher minimal de mise (minimum 0.35 Deriv).'],
    ['rb_mm_max_daily_loss',      'Perte Max Journalière :',    'AMOUNT',  25,   0.35, 50000, 'Stoppe automatiquement le robot dès que la perte atteint ce seuil.'],
    ['rb_mm_daily_profit_target', 'Objectif Profit Journalier:','AMOUNT',  50,   0.35, 50000, 'Stoppe automatiquement le robot dès que le profit cible est atteint.'],
    ['rb_mm_max_consec_losses',   'Max Pertes Consécutives :',  'COUNT',   5,    1,    100,   'Stoppe le robot après N pertes d\'affilée.'],
    ['rb_mm_max_consec_wins',     'Max Gains Consécutifs :',    'COUNT',   10,   1,    100,   'Stoppe le robot après N gains d\'affilée.'],
    ['rb_mm_stop_at_balance',     'Stopper au Solde Cible :',   'BALANCE', 1500, 0,    1000000, 'Stoppe le trading dès que le solde atteint ce montant.'],
  ]

  for (const [type, label, field, defVal, min, max, tooltip] of riskCapBlocks) {
    Blockly.Blocks[type] = {
      init() {
        this.appendDummyInput()
          .appendField(label)
          .appendField(new Blockly.FieldNumber(defVal, min, max, field === 'COUNT' ? 1 : 0.01), field)
        this.setPreviousStatement(true, null)
        this.setNextStatement(true, null)
        this.setColour('#9f1239')
        this.setTooltip(tooltip)
      },
    }
  }
}

let cachedTheme: Blockly.Theme | null = null

export function getRoyalbotBlocklyTheme(): Blockly.Theme {
  if (cachedTheme) return cachedTheme
  const baseTheme = (Blockly.Themes as any)?.Zelos || (Blockly.Themes as any)?.Classic
  cachedTheme = Blockly.Theme.defineTheme('royalbot_theme', {
    name: 'royalbot_theme',
    base: baseTheme,
    componentStyles: {
      workspaceBackgroundColour: '#0b1120',
      toolboxBackgroundColour: '#0f172a',
      toolboxForegroundColour: '#e2e8f0',
      flyoutBackgroundColour: '#131d33',
      flyoutForegroundColour: '#f8fafc',
      flyoutOpacity: 0.98,
      scrollbarColour: '#334155',
      scrollbarOpacity: 0.75,
      insertionMarkerColour: '#22d3ee',
      insertionMarkerOpacity: 0.5,
    },
    fontStyle: {
      family: 'Inter, system-ui, sans-serif',
      weight: '600',
      size: 11,
    },
  })
  return cachedTheme
}

/**
 * Clean default Blockly workspace JSON (ready to run in Demo or Backtest immediately).
 */
export function createDefaultBlocklyState() {
  return {
    blocks: {
      languageVersion: 0,
      blocks: [
        {
          type: 'rb_trade_parameters',
          x: 24,
          y: 24,
          fields: {
            MARKET: 'synthetic_index',
            SYMBOL: 'R_100',
            STAKE: 1,
            CURRENCY: 'USD',
            DURATION: 5,
            DURATION_UNIT: 't',
          },
          inputs: {
            MONEY_MANAGEMENT: {
              block: {
                type: 'rb_mm_fixed_stake',
                fields: { STAKE: 1 },
                next: {
                  block: {
                    type: 'rb_mm_daily_profit_target',
                    fields: { AMOUNT: 20 },
                    next: {
                      block: {
                        type: 'rb_mm_max_daily_loss',
                        fields: { AMOUNT: 15 },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        {
          type: 'rb_before_purchase',
          x: 24,
          y: 330,
          inputs: {
            BEFOREPURCHASE_STACK: {
              block: {
                type: 'rb_purchase_rise',
              },
            },
          },
        },
        {
          type: 'rb_during_purchase',
          x: 420,
          y: 330,
          inputs: {
            DURING_PURCHASE_STACK: {
              block: {
                type: 'rb_sell_if_profit',
                inputs: {
                  AMOUNT: {
                    shadow: { type: 'math_number', fields: { NUM: 0.5 } },
                  },
                },
              },
            },
          },
        },
        {
          type: 'rb_after_purchase',
          x: 24,
          y: 485,
          inputs: {
            AFTERPURCHASE_STACK: {
              block: {
                type: 'rb_trade_again',
              },
            },
          },
        },
      ],
    },
    variables: [],
  }
}

export function workspaceToXmlString(workspace: Blockly.WorkspaceSvg): string {
  const dom = Blockly.Xml.workspaceToDom(workspace)
  return Blockly.Xml.domToPrettyText(dom)
}

export function loadXmlIntoWorkspace(workspace: Blockly.WorkspaceSvg, xmlText: string) {
  const parser = (Blockly.utils as any)?.xml?.textToDom || (Blockly.Xml as any)?.textToDom
  if (!parser) throw new Error('Parseur XML Blockly indisponible.')
  const dom = parser(xmlText)
  workspace.clear()
  Blockly.Xml.domToWorkspace(dom, workspace)
}
