import React, { useState } from 'react'
import { Search, ChevronRight, ChevronDown, ChevronLeft, Settings, Lock } from 'lucide-react'

const TOOLBOX_CATEGORIES = [
  { id: 'logic', label: 'Logic', hasChildren: false, items: ['if / do / else', 'Comparison (=, <, >)', 'Boolean (and / or)', 'Not'] },
  { id: 'math', label: 'Math', hasChildren: false, items: ['Number', 'Arithmetic (+, -, ×, ÷)', 'Round / Abs', 'Random integer'] },
  { id: 'text', label: 'Text', hasChildren: false, items: ['Text string ("...")', 'Print message', 'Notify with sound'] },
  { id: 'advanced', label: 'Advanced', hasChildren: true, items: ['Variables (smartRisk)', 'Lists & Arrays', 'Loops (Repeat / While)', 'Custom Functions'] },
  { id: 'elements', label: 'Elements', hasChildren: true, items: ['Trade Options', 'Purchase Contract', 'Sell at Market', 'Trade Again'] },
  { id: 'skills', label: 'Skills', hasChildren: false, items: ['Sequential Skill', 'Parallel Execution Skill'] },
  { id: 'form_builder', label: 'Form Builder', hasChildren: false, items: ['Input Field', 'Numeric Slider'] },
  { id: 'analysis', label: 'Analysis', hasChildren: true, items: ['Last Digit Analysis', 'Tick Stream History', 'Candle OHLC', 'RSI / EMA Signal'] },
  { id: 'neuronal', label: 'Neuronal', hasChildren: true, items: ['Pattern Last 4 Digits', 'Probability Confidence'] },
  { id: 'divider_1', divider: true },
  { id: 'tools', label: 'Tools', hasChildren: true, items: ['Smart Risk - Settings', 'Smart Risk Parameters - Martingale', 'Smart Risk - Query', 'Smart Risk - Result', 'Virtual Hook Filter'] },
  { id: 'divider_2', divider: true },
  { id: 'control', label: 'Control', hasChildren: false, items: ['Trade Again', 'Stop Bot (Print)'] },
  { id: 'labs', label: 'Labs', badge: 'BETA', hasChildren: false, items: ['AI Auto-Optimizer', 'Multi-Market Scanner'] },
]

function BlockSelect({ value, onChange, options, disabled, className = '' }) {
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold outline-none transition ${
        disabled ? 'cursor-not-allowed opacity-85' : 'cursor-pointer'
      } ${className}`}
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value} className="bg-slate-800 text-white">
          {opt.label}
        </option>
      ))}
    </select>
  )
}

function NumberChip({ value, onChange, step = '1', min, disabled }) {
  return (
    <div className="inline-flex items-center">
      <span className="w-1.5 h-2.5 bg-[#5a6678] rounded-l-sm -mr-0.5 opacity-90" />
      <input
        type="number"
        step={step}
        min={min}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`w-12 px-1.5 py-0.5 rounded bg-[#a9b4c4] text-slate-900 border border-[#6e7b8e] text-[11px] font-bold font-mono text-center outline-none focus:bg-white transition ${
          disabled ? 'cursor-not-allowed opacity-85' : ''
        }`}
      />
    </div>
  )
}

/**
 * Workspace visuel Blockly fidèle aux captures (Menu Toolbox flottant à gauche + 4 blocs sombres & Smart Risk Martingale).
 */
export default function SmartRiskBlockCanvas({
  canEdit,
  zoomLevel,
  collapsedBlocks,
  toolboxOpen,
  onToggleToolbox,
  searchBlock,
  onSearchBlockChange,
  activeCategory,
  onSelectCategory,
  onToolboxItemClick,
  state,
  setters,
}) {
  const [flyoutCat, setFlyoutCat] = useState(null)

  const {
    marketCategory,
    marketSubcat,
    selectedMarket,
    tradeType,
    contractType,
    candleInterval,
    restartOnError,
    restartLastTradeOnError,
    skillMode,
    smartRiskVar,
    smartRiskMode,
    stake,
    takeProfit,
    stopLoss,
    compoundLevel,
    martingaleFactor,
    martingaleStartAfterLoss,
    martingaleSplit,
    martingaleMaxLevel,
    resetOnMaxLevel,
    stopLossGuard,
    durationUnit,
    duration,
    barrier,
    queryField,
    purchaseChoice,
    notifyColor,
    notifySound,
    notifyMessage,
    resultTolerance,
    continueQueryField,
    stopMessage,
    xmlVariables,
  } = state

  const {
    setMarketCategory,
    setMarketSubcat,
    setSelectedMarket,
    setTradeType,
    setContractType,
    setCandleInterval,
    setRestartOnError,
    setRestartLastTradeOnError,
    setSkillMode,
    setSmartRiskVar,
    setSmartRiskMode,
    setStake,
    setTakeProfit,
    setStopLoss,
    setCompoundLevel,
    setMartingaleFactor,
    setMartingaleStartAfterLoss,
    setMartingaleSplit,
    setMartingaleMaxLevel,
    setResetOnMaxLevel,
    setStopLossGuard,
    setDurationUnit,
    setDuration,
    setBarrier,
    setQueryField,
    setPurchaseChoice,
    setNotifyColor,
    setNotifySound,
    setNotifyMessage,
    setResultTolerance,
    setContinueQueryField,
    setStopMessage,
  } = setters

  // Options dynamiques selon le Market & Trade Type
  const marketCategoryOpts = [
    { value: 'synthetic_index', label: 'Derived' },
    { value: 'forex', label: 'Forex' },
    { value: 'cryptocurrency', label: 'Crypto' },
  ]

  const subcatOpts =
    marketCategory === 'forex'
      ? [{ value: 'major_pairs', label: 'Major Pairs' }]
      : marketCategory === 'cryptocurrency'
      ? [{ value: 'crypto_usd', label: 'Crypto/USD' }]
      : [
          { value: 'continuous_indices', label: 'Continuous Indices' },
          { value: 'crash_boom', label: 'Crash / Boom' },
          { value: 'jump_indices', label: 'Jump Indices' },
        ]

  const symbolOpts =
    marketCategory === 'forex'
      ? [
          { value: 'frxEURUSD', label: 'EUR/USD' },
          { value: 'frxGBPUSD', label: 'GBP/USD' },
          { value: 'frxUSDJPY', label: 'USD/JPY' },
        ]
      : marketCategory === 'cryptocurrency'
      ? [
          { value: 'cryBTCUSD', label: 'BTC/USD' },
          { value: 'cryETHUSD', label: 'ETH/USD' },
        ]
      : marketSubcat === 'crash_boom'
      ? [
          { value: 'BOOM1000', label: 'Boom 1000 Index' },
          { value: 'CRASH1000', label: 'Crash 1000 Index' },
        ]
      : marketSubcat === 'jump_indices'
      ? [
          { value: 'JUMP_10', label: 'Jump 10 Index' },
          { value: 'JUMP_100', label: 'Jump 100 Index' },
        ]
      : [
          { value: 'R_10', label: 'Volatility 10 Index' },
          { value: 'R_25', label: 'Volatility 25 Index' },
          { value: 'R_50', label: 'Volatility 50 Index' },
          { value: 'R_75', label: 'Volatility 75 Index' },
          { value: 'R_100', label: 'Volatility 100 Index' },
          { value: '1HZ10V', label: 'Volatility 10 (1s) Index' },
          { value: '1HZ25V', label: 'Volatility 25 (1s) Index' },
          { value: '1HZ50V', label: 'Volatility 50 (1s) Index' },
          { value: '1HZ75V', label: 'Volatility 75 (1s) Index' },
          { value: '1HZ100V', label: 'Volatility 100 (1s) Index' },
        ]

  const tradeCatGroup = tradeType.startsWith('digits')
    ? 'Digits'
    : tradeType === 'runs'
    ? 'Runs'
    : 'Up/Down'

  const tradeTypeOpts =
    tradeCatGroup === 'Digits'
      ? [
          { value: 'digits_even_odd', label: 'Even/Odd' },
          { value: 'digits_over_under', label: 'Over/Under' },
          { value: 'digits_matches_differs', label: 'Matches/Differs' },
        ]
      : tradeCatGroup === 'Runs'
      ? [{ value: 'runs', label: 'Only Ups/Downs' }]
      : [
          { value: 'rise_fall', label: 'Rise/Fall' },
          { value: 'high_low', label: 'Higher/Lower' },
        ]

  const contractTypeOpts =
    tradeCatGroup === 'Digits'
      ? [
          { value: 'Both', label: 'Both' },
          { value: 'DIGITEVEN', label: 'Even' },
          { value: 'DIGITODD', label: 'Odd' },
          { value: 'DIGITOVER', label: 'Over' },
          { value: 'DIGITUNDER', label: 'Under' },
          { value: 'DIGITMATCH', label: 'Matches' },
          { value: 'DIGITDIFF', label: 'Differs' },
        ]
      : tradeCatGroup === 'Runs'
      ? [
          { value: 'Both', label: 'Both' },
          { value: 'RUNHIGH', label: 'Only Ups' },
          { value: 'RUNLOW', label: 'Only Downs' },
        ]
      : [
          { value: 'Both', label: 'Both' },
          { value: 'CALL', label: 'Rise' },
          { value: 'PUT', label: 'Fall' },
        ]

  const purchaseOpts =
    tradeType === 'digits_even_odd'
      ? [
          { value: 'DIGITEVEN', label: 'Even' },
          { value: 'DIGITODD', label: 'Odd' },
        ]
      : tradeType === 'digits_over_under'
      ? [
          { value: 'DIGITOVER', label: 'Over' },
          { value: 'DIGITUNDER', label: 'Under' },
        ]
      : tradeType === 'digits_matches_differs'
      ? [
          { value: 'DIGITMATCH', label: 'Matches' },
          { value: 'DIGITDIFF', label: 'Differs' },
        ]
      : tradeType === 'runs'
      ? [
          { value: 'RUNHIGH', label: 'Only Ups' },
          { value: 'RUNLOW', label: 'Only Downs' },
        ]
      : [
          { value: 'CALL', label: 'Rise' },
          { value: 'PUT', label: 'Fall' },
        ]

  const needsBarrier =
    tradeType === 'digits_over_under' || tradeType === 'digits_matches_differs'

  const filteredToolbox = TOOLBOX_CATEGORIES.filter((c) => {
    if (c.divider) return !searchBlock.trim()
    if (!searchBlock.trim()) return true
    const q = searchBlock.toLowerCase()
    return c.label.toLowerCase().includes(q) || c.items?.some((it) => it.toLowerCase().includes(q))
  })

  return (
    <div
      className="relative flex-1 min-h-[680px] overflow-auto select-none"
      style={{
        backgroundColor: '#f6f7f9',
        backgroundImage: 'radial-gradient(#d4d8df 1px, transparent 1px)',
        backgroundSize: '20px 20px',
      }}
    >
      {/* Badge Lecture Seule si template partagé par un autre utilisateur */}
      {!canEdit && (
        <div className="sticky top-3 left-0 right-0 z-30 flex justify-center pointer-events-none px-4">
          <div className="pointer-events-auto inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold shadow-sm">
            <Lock className="w-3.5 h-3.5 text-amber-600" />
            <span>Template partagé — Mode lecture seule : vous pouvez inspecter les blocs et lancer ce robot, sans le modifier.</span>
          </div>
        </div>
      )}

      {/* ── FLOATING LEFT TOOLBOX MENU (Capture 3) ───────────────────────────── */}
      <div className="fixed sm:sticky top-4 left-4 z-20 inline-flex items-start float-left ml-4 mt-4">
        {toolboxOpen ? (
          <div className="relative flex items-start">
            <div className="w-[215px] bg-white rounded-2xl shadow-[0_10px_30px_rgba(15,23,42,0.09)] border border-slate-200/90 p-2.5 text-slate-600">
              {/* Search Box */}
              <div className="relative mb-2">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={searchBlock}
                  onChange={(e) => onSearchBlockChange(e.target.value)}
                  placeholder="Search"
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-[#f1f3f5] text-xs text-slate-700 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>

              {/* Categories */}
              <div className="space-y-0.5 text-[12px]">
                {filteredToolbox.map((cat) =>
                  cat.divider ? (
                    <div key={cat.id} className="my-2 border-t border-slate-200/80" />
                  ) : (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        onSelectCategory(cat.id)
                        setFlyoutCat((prev) => (prev?.id === cat.id ? null : cat))
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition cursor-pointer ${
                        activeCategory === cat.id && flyoutCat?.id === cat.id
                          ? 'bg-emerald-50 text-emerald-700 font-semibold'
                          : 'hover:bg-slate-100 text-slate-600'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        {cat.hasChildren ? (
                          <ChevronRight className={`w-3 h-3 text-slate-400 transition-transform ${flyoutCat?.id === cat.id ? 'rotate-90' : ''}`} />
                        ) : (
                          <span className="w-3" />
                        )}
                        <span>{cat.label}</span>
                      </span>
                      {cat.badge && (
                        <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[9px] font-extrabold tracking-wide uppercase">
                          {cat.badge}
                        </span>
                      )}
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Flyout panel des blocs de la catégorie */}
            {flyoutCat && (
              <div className="ml-2 w-56 bg-white rounded-2xl shadow-xl border border-slate-200 p-3 space-y-2 z-30">
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                  <span className="text-xs font-bold text-slate-800">{flyoutCat.label}</span>
                  <button
                    type="button"
                    onClick={() => setFlyoutCat(null)}
                    className="text-[11px] text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
                <div className="space-y-1.5">
                  {(flyoutCat.items || []).map((item) => (
                    <button
                      key={item}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => {
                        onToolboxItemClick(flyoutCat.id, item)
                        setFlyoutCat(null)
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition border ${
                        flyoutCat.id === 'tools' || item.startsWith('Smart Risk')
                          ? 'bg-[#0f6e62] text-white border-[#0b544b] hover:bg-[#128072]'
                          : flyoutCat.id === 'logic' || item.startsWith('Purchase')
                          ? 'bg-[#2589e8] text-white border-[#1b6ec0] hover:bg-[#1d7bd6]'
                          : flyoutCat.id === 'control' || item === 'Trade Again'
                          ? 'bg-[#f97316] text-white border-[#ea580c] hover:bg-[#ea580c]'
                          : 'bg-slate-100 text-slate-800 border-slate-200 hover:bg-slate-200'
                      } ${!canEdit ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Bouton circulaire "<" sur le bord droit du menu flottant */}
            <button
              type="button"
              onClick={onToggleToolbox}
              title="Masquer la boîte à outils"
              className="mt-36 -ml-3 w-6 h-6 rounded-full bg-white border border-slate-200 shadow-md flex items-center justify-center text-slate-500 hover:text-slate-800 cursor-pointer z-20"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onToggleToolbox}
            title="Ouvrir la boîte à outils"
            className="w-8 h-8 rounded-full bg-white border border-slate-200 shadow-md flex items-center justify-center text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* ── WORKSPACE BLOCKLY CANVAS (Les 4 Blocs Exactes des Captures 3, 4, 5) ── */}
      <div
        className="px-6 sm:pl-[260px] pr-10 py-7 space-y-6 origin-top-left transition-transform duration-150"
        style={{ transform: `scale(${zoomLevel / 100})` }}
      >
        {/* ══════════════════════════════════════════════════════════════════
            BLOCK (1) Define your trade contract + Smart Risk Martingale
        ══════════════════════════════════════════════════════════════════ */}
        <div className="inline-block min-w-[660px] max-w-full rounded-xl bg-[#262b33] text-white shadow-xl border border-[#191d23] overflow-visible font-sans text-xs">
          {/* Header Top Tab Notch */}
          <div className="px-4 pt-3 pb-2 font-bold text-[12px] tracking-tight text-white">
            (1) Define your trade contract
          </div>

          {!collapsedBlocks && (
            <div className="px-4 pb-3 space-y-2 text-[11px]">
              {/* Market row */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-slate-200 font-semibold mr-1">Market:</span>
                <BlockSelect
                  value={marketCategory}
                  disabled={!canEdit}
                  onChange={(v) => {
                    setMarketCategory(v)
                    if (v === 'forex') {
                      setMarketSubcat('major_pairs')
                      setSelectedMarket('frxEURUSD')
                    } else if (v === 'cryptocurrency') {
                      setMarketSubcat('crypto_usd')
                      setSelectedMarket('cryBTCUSD')
                    } else {
                      setMarketSubcat('continuous_indices')
                      setSelectedMarket('R_10')
                    }
                  }}
                  options={marketCategoryOpts}
                  className="bg-[#aab4c0] text-slate-900"
                />
                <span className="text-slate-400 font-bold">&gt;</span>
                <BlockSelect
                  value={marketSubcat}
                  disabled={!canEdit}
                  onChange={(v) => {
                    setMarketSubcat(v)
                    if (v === 'crash_boom') setSelectedMarket('BOOM1000')
                    else if (v === 'jump_indices') setSelectedMarket('JUMP_10')
                    else if (marketCategory === 'synthetic_index') setSelectedMarket('R_10')
                  }}
                  options={subcatOpts}
                  className="bg-[#aab4c0] text-slate-900"
                />
                <span className="text-slate-400 font-bold">&gt;</span>
                <BlockSelect
                  value={selectedMarket}
                  disabled={!canEdit}
                  onChange={setSelectedMarket}
                  options={symbolOpts}
                  className="bg-[#aab4c0] text-slate-900"
                />
              </div>

              {/* Trade Type row */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-slate-200 font-semibold mr-1">Trade Type:</span>
                <BlockSelect
                  value={tradeCatGroup}
                  disabled={!canEdit}
                  onChange={(grp) => {
                    if (grp === 'Digits') {
                      setTradeType('digits_even_odd')
                      setContractType('Both')
                      setPurchaseChoice('DIGITEVEN')
                    } else if (grp === 'Runs') {
                      setTradeType('runs')
                      setContractType('Both')
                      setPurchaseChoice('RUNHIGH')
                    } else {
                      setTradeType('rise_fall')
                      setContractType('Both')
                      setPurchaseChoice('CALL')
                    }
                  }}
                  options={[
                    { value: 'Up/Down', label: 'Up/Down' },
                    { value: 'Digits', label: 'Digits' },
                    { value: 'Runs', label: 'Runs' },
                  ]}
                  className="bg-[#aab4c0] text-slate-900"
                />
                <span className="text-slate-400 font-bold">&gt;</span>
                <BlockSelect
                  value={tradeType}
                  disabled={!canEdit}
                  onChange={(t) => {
                    setTradeType(t)
                    if (t === 'digits_even_odd') setPurchaseChoice('DIGITEVEN')
                    else if (t === 'digits_over_under') setPurchaseChoice('DIGITOVER')
                    else if (t === 'digits_matches_differs') setPurchaseChoice('DIGITMATCH')
                    else if (t === 'runs') setPurchaseChoice('RUNHIGH')
                    else setPurchaseChoice('CALL')
                  }}
                  options={tradeTypeOpts}
                  className="bg-[#aab4c0] text-slate-900"
                />
              </div>

              {/* Contract Type */}
              <div className="flex items-center gap-1.5">
                <span className="text-slate-200 font-semibold mr-1">Contract Type:</span>
                <BlockSelect
                  value={contractType}
                  disabled={!canEdit}
                  onChange={setContractType}
                  options={contractTypeOpts}
                  className="bg-[#aab4c0] text-slate-900"
                />
              </div>

              {/* Default Candle Interval */}
              <div className="flex items-center gap-1.5">
                <span className="text-slate-200 font-semibold mr-1">Default Candle Interval:</span>
                <BlockSelect
                  value={candleInterval}
                  disabled={!canEdit}
                  onChange={setCandleInterval}
                  options={[
                    { value: '1 minute', label: '1 minute' },
                    { value: '2 minutes', label: '2 minutes' },
                    { value: '5 minutes', label: '5 minutes' },
                    { value: '15 minutes', label: '15 minutes' },
                  ]}
                  className="bg-[#aab4c0] text-slate-900"
                />
              </div>

              {/* Checkboxes */}
              <label className={`flex items-center gap-2 ${canEdit ? 'cursor-pointer' : 'cursor-not-allowed'}`}>
                <span className="text-slate-200 font-semibold">Restart buy/sell on error</span>
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={restartOnError}
                  onChange={(e) => setRestartOnError(e.target.checked)}
                  className="w-3.5 h-3.5 accent-slate-300 rounded"
                />
              </label>

              <label className={`flex items-center gap-2 ${canEdit ? 'cursor-pointer' : 'cursor-not-allowed'}`}>
                <span className="text-slate-200 font-semibold">Restart last trade on error</span>
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={restartLastTradeOnError}
                  onChange={(e) => setRestartLastTradeOnError(e.target.checked)}
                  className="w-3.5 h-3.5 accent-slate-300 rounded"
                />
              </label>

              {/* Skills: Sequential Skill */}
              <div className="pt-1">
                <div className="text-slate-200 font-semibold mb-1">Skills:</div>
                <div className="inline-flex items-center bg-[#f6f7f9] rounded-md pr-4 py-0.5 pl-0 overflow-hidden shadow-inner">
                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => canEdit && setSkillMode(skillMode === 'Sequential Skill' ? 'Parallel Skill' : 'Sequential Skill')}
                    className="px-3 py-1 bg-[#465161] hover:bg-[#525f71] text-[#f59e0b] font-bold text-[11px] rounded-l-md border-r border-[#333c48] cursor-pointer"
                  >
                    {skillMode}
                  </button>
                </div>
              </div>

              {/* Run Once at Start: Smart Risk Block Chain */}
              <div className="pt-1.5">
                <div className="text-slate-200 font-semibold mb-1.5">Run Once at Start:</div>
                <div className="ml-3 rounded-lg bg-[#526073] border border-[#3e4a59] p-0 flex items-stretch overflow-x-auto shadow-inner">
                  {/* Left: set [smartRisk v] to */}
                  <div className="px-3 py-4 flex items-center gap-1.5 shrink-0 border-r border-[#3e4a59]/60">
                    <span className="text-white font-semibold">set</span>
                    <BlockSelect
                      value={smartRiskVar}
                      disabled={!canEdit}
                      onChange={setSmartRiskVar}
                      options={[
                        { value: 'smartRisk', label: 'smartRisk' },
                        { value: 'stake', label: 'stake' },
                      ]}
                      className="bg-[#bac3ce] text-slate-900"
                    />
                    <span className="text-white font-semibold">to</span>
                  </div>

                  {/* Middle: Smart Risk - Settings [Martingale v] */}
                  <div className="bg-[#0f7063] px-3.5 py-2.5 flex flex-col justify-between min-w-[210px] border-r border-[#0a4f45]">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white whitespace-nowrap">Smart Risk - Settings</span>
                        <BlockSelect
                          value={smartRiskMode}
                          disabled={!canEdit}
                          onChange={setSmartRiskMode}
                          options={[
                            { value: 'Martingale', label: 'Martingale' },
                            { value: 'Oscar Grind', label: 'Oscar Grind' },
                            { value: 'Dalembert', label: "D'Alembert" },
                          ]}
                          className="bg-[#9ed4cc] text-slate-900"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-3">
                        <span className="text-emerald-50 font-medium">Investment</span>
                        <NumberChip value={stake} step="0.05" min="0.35" disabled={!canEdit} onChange={setStake} />
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-emerald-50 font-medium">Take Profit</span>
                        <NumberChip value={takeProfit} step="1" min="0.5" disabled={!canEdit} onChange={setTakeProfit} />
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-emerald-50 font-medium">Stop Loss</span>
                        <NumberChip value={stopLoss} step="1" min="1" disabled={!canEdit} onChange={setStopLoss} />
                      </div>
                    </div>

                    <div className="mt-6 text-emerald-50 font-medium flex items-center justify-between">
                      <span>Parameters</span>
                      <span className="w-2 h-2 rounded-full bg-[#095349]" />
                    </div>
                  </div>

                  {/* Right: Smart Risk Parameters - Martingale */}
                  <div className="bg-[#09554b] px-3.5 py-2.5 space-y-1.5 min-w-[265px] flex-1">
                    <div className="font-bold text-white pb-0.5">
                      Smart Risk Parameters - {smartRiskMode}
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <span className="text-emerald-50/95">Compound - Level</span>
                      <NumberChip value={compoundLevel} min="0" disabled={!canEdit} onChange={setCompoundLevel} />
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-emerald-50/95">Martingale - Factor</span>
                      <NumberChip value={martingaleFactor} step="0.1" min="1" disabled={!canEdit} onChange={setMartingaleFactor} />
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-emerald-50/95">Martingale - Start after loss</span>
                      <NumberChip value={martingaleStartAfterLoss} min="1" disabled={!canEdit} onChange={setMartingaleStartAfterLoss} />
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-emerald-50/95">Martingale - Split</span>
                      <NumberChip value={martingaleSplit} min="1" disabled={!canEdit} onChange={setMartingaleSplit} />
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-emerald-50/95">Martingale - Max Level</span>
                      <NumberChip value={martingaleMaxLevel} min="0" disabled={!canEdit} onChange={setMartingaleMaxLevel} />
                    </div>
                    <label className={`flex items-center justify-between gap-3 ${canEdit ? 'cursor-pointer' : 'cursor-not-allowed'}`}>
                      <span className="text-emerald-50/95">Martingale - Reset on Max Level:</span>
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={resetOnMaxLevel}
                        onChange={(e) => setResetOnMaxLevel(e.target.checked)}
                        className="w-3.5 h-3.5 accent-emerald-200 rounded"
                      />
                    </label>
                    <label className={`flex items-center justify-between gap-3 ${canEdit ? 'cursor-pointer' : 'cursor-not-allowed'}`}>
                      <span className="text-emerald-50/95">Martingale - Stop Loss Guard:</span>
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={stopLossGuard}
                        onChange={(e) => setStopLossGuard(e.target.checked)}
                        className="w-3.5 h-3.5 accent-emerald-200 rounded"
                      />
                    </label>
                  </div>
                </div>

                {/* Variables XML importées éventuelles */}
                {xmlVariables?.length > 0 && (
                  <div className="ml-3 mt-2 p-2 rounded-lg bg-[#343b46] border border-slate-600/60 flex flex-wrap gap-1.5">
                    <span className="text-[10px] font-bold text-cyan-300 uppercase mr-1">XML Variables:</span>
                    {xmlVariables.map((v, i) => (
                      <span key={`${v.name}-${i}`} className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 font-mono text-[10px]">
                        {v.name}: <strong className="text-emerald-300">{v.value}</strong>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Define Trade Options: Duration & Stake */}
              <div className="pt-1.5">
                <div className="text-slate-200 font-semibold mb-1.5">Define Trade Options:</div>
                <div className="ml-3 inline-flex flex-col rounded-lg bg-[#4d6f7d] border border-[#3a5561] overflow-visible shadow">
                  <div className="px-3 py-1.5 flex items-center gap-2 flex-wrap">
                    <span className="text-white font-semibold">Duration:</span>
                    <BlockSelect
                      value={durationUnit}
                      disabled={!canEdit}
                      onChange={setDurationUnit}
                      options={[
                        { value: 'Ticks', label: 'Ticks' },
                        { value: 'Minutes', label: 'Minutes' },
                        { value: 'Seconds', label: 'Seconds' },
                      ]}
                      className="bg-[#bac8ce] text-slate-900"
                    />
                    <NumberChip value={duration} min="1" disabled={!canEdit} onChange={setDuration} />

                    {needsBarrier && (
                      <div className="flex items-center gap-1.5 ml-3 pl-3 border-l border-white/20">
                        <span className="text-white font-semibold">Prediction:</span>
                        <NumberChip value={barrier} min="0" disabled={!canEdit} onChange={setBarrier} />
                      </div>
                    )}
                  </div>

                  <div className="px-3 py-1.5 flex items-center gap-2 flex-wrap border-t border-[#3a5561]/70">
                    <span className="text-white font-semibold">Stake:</span>
                    <span className="font-mono text-white/95 font-bold mr-1">USD</span>
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#0f7063] border border-[#0b544b] text-white">
                      <span className="font-bold whitespace-nowrap">Smart Risk - Query</span>
                      <BlockSelect
                        value={queryField}
                        disabled={!canEdit}
                        onChange={setQueryField}
                        options={[
                          { value: 'Stake', label: 'Stake' },
                          { value: 'Level', label: 'Level' },
                        ]}
                        className="bg-[#9ed4cc] text-slate-900"
                      />
                      <span className="whitespace-nowrap">from instance</span>
                      <BlockSelect
                        value={smartRiskVar}
                        disabled={!canEdit}
                        onChange={setSmartRiskVar}
                        options={[{ value: smartRiskVar, label: smartRiskVar }]}
                        className="bg-[#9ed4cc] text-slate-900"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ══════════════════════════════════════════════════════════════════
            BLOCK (2) Watch and purchase your contract (Capture 5)
        ══════════════════════════════════════════════════════════════════ */}
        <div>
          <div className="inline-block min-w-[290px] rounded-xl bg-[#262b33] text-white shadow-lg border border-[#191d23] font-sans text-xs">
            <div className="px-4 py-2 font-bold text-[12px]">
              (2) Watch and purchase your contract
            </div>
            {!collapsedBlocks && (
              <div className="px-3 pb-2.5">
                <div className="ml-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#2589e8] border border-[#1c6dc0] shadow">
                  <span className="font-bold text-white">Purchase:</span>
                  <BlockSelect
                    value={purchaseChoice}
                    disabled={!canEdit}
                    onChange={setPurchaseChoice}
                    options={purchaseOpts}
                    className="bg-[#a9cff6] text-slate-900"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ══════════════════════════════════════════════════════════════════
            BLOCK (3) Watch and sell your purchased contract (Capture 5)
        ══════════════════════════════════════════════════════════════════ */}
        <div>
          <div className="inline-block min-w-[330px] rounded-xl bg-[#262b33] text-white shadow-lg border border-[#191d23] font-sans text-xs">
            <div className="px-4 py-2 font-bold text-[12px]">
              (3) Watch and sell your purchased contract
            </div>
            {!collapsedBlocks && (
              <div className="px-3 pb-2.5">
                <div className="ml-2 inline-flex items-center gap-2 flex-wrap px-3 py-1.5 rounded-lg bg-[#79828f] border border-[#616975] shadow">
                  <span className="font-semibold text-white">Notify</span>
                  <BlockSelect
                    value={notifyColor}
                    disabled={!canEdit}
                    onChange={setNotifyColor}
                    options={[
                      { value: 'yellow', label: 'yellow' },
                      { value: 'green', label: 'green' },
                      { value: 'red', label: 'red' },
                      { value: 'blue', label: 'blue' },
                    ]}
                    className="bg-[#ccd2da] text-slate-900"
                  />
                  <span className="text-white font-semibold">with sound:</span>
                  <BlockSelect
                    value={notifySound}
                    disabled={!canEdit}
                    onChange={setNotifySound}
                    options={[
                      { value: 'Silent', label: 'Silent' },
                      { value: 'Announcement', label: 'Announcement' },
                      { value: 'Earned money', label: 'Earned money' },
                    ]}
                    className="bg-[#ccd2da] text-slate-900"
                  />
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#949ca8] text-slate-900">
                    <span className="text-slate-700 font-bold">“</span>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={notifyMessage}
                      onChange={(e) => setNotifyMessage(e.target.value)}
                      className="w-28 bg-white/80 rounded px-1.5 py-0.5 text-[11px] font-semibold text-slate-900 outline-none"
                    />
                    <span className="text-slate-700 font-bold">”</span>
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ══════════════════════════════════════════════════════════════════
            BLOCK (4) Get your trade result and trade again (Capture 5)
        ══════════════════════════════════════════════════════════════════ */}
        <div>
          <div className="inline-block min-w-[380px] rounded-xl bg-[#262b33] text-white shadow-lg border border-[#191d23] font-sans text-xs">
            <div className="px-4 py-2 font-bold text-[12px]">
              (4) Get your trade result and trade again
            </div>
            {!collapsedBlocks && (
              <div className="px-3 pb-3 space-y-0.5">
                {/* Smart Risk - Result row */}
                <div className="ml-2 inline-flex items-center gap-2 flex-wrap px-3 py-1.5 rounded-t-lg bg-[#0f7063] border border-[#0b544b] shadow">
                  <span className="font-bold text-white">Smart Risk - Result</span>
                  <span className="text-emerald-50">with tolerance</span>
                  <NumberChip value={resultTolerance} step="0.05" min="0" disabled={!canEdit} onChange={setResultTolerance} />
                  <span className="text-emerald-50">from instance</span>
                  <BlockSelect
                    value={smartRiskVar}
                    disabled={!canEdit}
                    onChange={setSmartRiskVar}
                    options={[{ value: smartRiskVar, label: smartRiskVar }]}
                    className="bg-[#9ed4cc] text-slate-900"
                  />
                </div>

                {/* Blue if / do Trade Again / else print "Bot Stopped" */}
                <div className="ml-2 rounded-b-lg bg-[#2589e8] border border-[#1c6dc0] shadow overflow-visible">
                  {/* if row */}
                  <div className="px-3 py-1.5 flex items-center gap-2 flex-wrap">
                    <span className="w-4 h-4 rounded bg-white/20 flex items-center justify-center">
                      <Settings className="w-2.5 h-2.5 text-white" />
                    </span>
                    <span className="font-bold text-white">if</span>
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#0f7063] border border-[#0b544b] text-white">
                      <span className="font-bold">Smart Risk - Query</span>
                      <BlockSelect
                        value={continueQueryField}
                        disabled={!canEdit}
                        onChange={setContinueQueryField}
                        options={[
                          { value: 'Continue Trade', label: 'Continue Trade' },
                          { value: 'Is Take Profit', label: 'Is Take Profit' },
                          { value: 'Is Stop Loss', label: 'Is Stop Loss' },
                        ]}
                        className="bg-[#9ed4cc] text-slate-900"
                      />
                      <span>from instance</span>
                      <BlockSelect
                        value={smartRiskVar}
                        disabled={!canEdit}
                        onChange={setSmartRiskVar}
                        options={[{ value: smartRiskVar, label: smartRiskVar }]}
                        className="bg-[#9ed4cc] text-slate-900"
                      />
                    </div>
                  </div>

                  {/* do -> Orange Trade Again */}
                  <div className="flex items-center">
                    <span className="w-11 px-3 py-2 font-bold text-white text-[11px]">do</span>
                    <div className="flex-1 bg-[#f6f7f9] py-1 px-0 rounded-l-md">
                      <div className="inline-block px-3.5 py-1.5 rounded bg-[#f97316] text-white font-bold text-[11px] shadow">
                        Trade Again
                      </div>
                    </div>
                  </div>

                  {/* else -> print "Bot Stopped" */}
                  <div className="flex items-center pb-1.5">
                    <span className="w-11 px-3 py-2 font-bold text-white text-[11px]">else</span>
                    <div className="flex-1 bg-[#f6f7f9] py-1 px-0 rounded-l-md">
                      <div className="inline-flex items-center gap-2 px-3 py-1 rounded bg-[#79828f] text-white font-semibold text-[11px] shadow">
                        <span>print</span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#949ca8] text-slate-900">
                          <span className="font-bold">“</span>
                          <input
                            type="text"
                            disabled={!canEdit}
                            value={stopMessage}
                            onChange={(e) => setStopMessage(e.target.value)}
                            className="w-24 bg-white/80 rounded px-1.5 py-0.5 text-[11px] font-semibold text-slate-900 outline-none"
                          />
                          <span className="font-bold">”</span>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
