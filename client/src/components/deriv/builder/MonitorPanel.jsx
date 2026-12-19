import React, { useState } from 'react'
import {
  LineChart as LineChartIcon, MousePointer, Volume2, Pencil, Activity, Settings,
  Trash2, Hash, TrendingUp, Sliders, RefreshCw, ShoppingCart, Eye, Lock, Layers,
  Table2, Download, FileText
} from 'lucide-react'

function getLastDigit(val) {
  const s = Number(val).toFixed(3).replace('.', '')
  return parseInt(s.charAt(s.length - 1), 10) || 0
}

/**
 * Onglet Monitor fidèle à la capture : Graphique CHARTIVE en direct,
 * Last Digits, Profit Evolution, panneau Trade & Operations Table / Logs.
 */
export default function MonitorPanel({
  symbol = 'R_10',
  isRunning,
  ticks = [],
  transactions = [],
  journal = [],
  simStats = {},
  lastNotifyBanner,
  onClearTransactions,
}) {
  const [timeframe, setTimeframe] = useState('Tick')
  const [showLogs, setShowLogs] = useState(false)
  const [opFilter, setOpFilter] = useState('ALL')
  const [digitLimit, setDigitLimit] = useState(5)

  const chartTicks = ticks.length >= 2 ? ticks.slice(-40) : []
  const lastPrice = chartTicks.length ? chartTicks[chartTicks.length - 1] : null

  // Compute SVG polyline coordinates for CHARTIVE
  const renderChartSvg = () => {
    if (chartTicks.length < 2) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center text-slate-400 text-xs">
          <LineChartIcon className="w-8 h-8 mb-2 opacity-40" />
          <span>Lancez le robot pour afficher les ticks de <strong>{symbol}</strong> en direct.</span>
        </div>
      )
    }

    const w = 680
    const h = 380
    const padR = 70
    const padY = 24
    const min = Math.min(...chartTicks)
    const max = Math.max(...chartTicks)
    const span = Math.max(1e-6, max - min)

    const pts = chartTicks.map((val, idx) => {
      const x = (idx / Math.max(1, chartTicks.length - 1)) * (w - padR)
      const y = padY + (1 - (val - min) / span) * (h - padY * 2)
      return { x, y, val }
    })

    const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
    const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${h} L 0 ${h} Z`
    const lastPt = pts[pts.length - 1]

    const gridLevels = [0, 0.25, 0.5, 0.75, 1]

    return (
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full min-h-[380px]" preserveAspectRatio="none">
        <defs>
          <linearGradient id="chartiveFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {gridLevels.map((ratio, idx) => {
          const gy = padY + ratio * (h - padY * 2)
          const priceLabel = (max - ratio * span).toFixed(4)
          return (
            <g key={idx}>
              <line x1="0" y1={gy} x2={w - padR} y2={gy} stroke="#e2e8f0" strokeWidth="1" strokeDasharray="3 3" />
              <text x={w - padR + 6} y={gy + 3} fontSize="10" fill="#64748b" fontFamily="monospace">
                {priceLabel}
              </text>
            </g>
          )
        })}

        <path d={areaPath} fill="url(#chartiveFill)" />
        <path d={linePath} fill="none" stroke="#2563eb" strokeWidth="1.8" />
        <line x1="0" y1={lastPt.y} x2={w - padR} y2={lastPt.y} stroke="#2563eb" strokeWidth="1" strokeDasharray="4 4" opacity="0.6" />
        <circle cx={lastPt.x} cy={lastPt.y} r="4" fill="#2563eb" />
        <rect x={w - padR + 2} y={lastPt.y - 10} width="64" height="19" rx="4" fill="#2563eb" />
        <text x={w - padR + 6} y={lastPt.y + 3} fontSize="10" fill="#ffffff" fontWeight="bold" fontFamily="monospace">
          {Number(lastPrice).toFixed(4)}
        </text>
      </svg>
    )
  }

  // Profit Evolution sparkline
  const renderProfitEvolution = () => {
    if (transactions.length === 0) {
      return <div className="py-6 text-center text-xs italic text-slate-400">No closed contracts yet.</div>
    }
    const ordered = [...transactions].reverse()
    let cum = 0
    const points = ordered.map((t, i) => {
      cum = +(cum + Number(t.profit || 0)).toFixed(2)
      return { idx: i, val: cum }
    })
    const min = Math.min(0, ...points.map((p) => p.val))
    const max = Math.max(0.1, ...points.map((p) => p.val))
    const span = Math.max(0.1, max - min)
    const w = 320, h = 68
    const coords = points.map((p, i) => {
      const x = points.length === 1 ? w / 2 : (i / (points.length - 1)) * w
      const y = 8 + (1 - (p.val - min) / span) * (h - 16)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    const zeroY = 8 + (1 - (0 - min) / span) * (h - 16)
    const positive = cum >= 0
    return (
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-16">
        <line x1="0" y1={zeroY} x2={w} y2={zeroY} stroke="#cbd5e1" strokeDasharray="3 3" />
        <polyline fill="none" stroke={positive ? '#10b981' : '#ef4444'} strokeWidth="2" points={coords.join(' ')} />
      </svg>
    )
  }

  const filteredOps = transactions.filter((t) => {
    if (opFilter === 'WINS') return Number(t.profit) > 0
    if (opFilter === 'LOSSES') return Number(t.profit) <= 0
    return true
  })

  const lastDigits = ticks.slice(-digitLimit).map(getLastDigit)

  const handleExportCsv = () => {
    const header = 'Time,Market,Contract,Stake,Profit\n'
    const rows = transactions.map((t) => `${t.time},${t.market},${t.type},${t.stake},${t.profit}`).join('\n')
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `operations_${symbol}_${Date.now()}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="flex-1 bg-[#f6f7f9] p-3 grid grid-cols-1 lg:grid-cols-12 gap-3 min-h-[680px]">
      {/* ── LEFT: CHARTIVE LIVE CHART (Capture 7) ── */}
      <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 shadow-xs flex flex-col overflow-hidden">
        <div className="px-3.5 py-2 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-extrabold text-slate-800">
            <span className="w-5 h-5 rounded bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <LineChartIcon className="w-3.5 h-3.5" />
            </span>
            <span>CHARTIVE</span>
            <span className="text-[11px] font-mono font-semibold text-slate-400">({symbol})</span>
          </div>

          <select
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value)}
            className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 outline-none cursor-pointer"
          >
            <option value="Tick">Tick</option>
            <option value="1m">1m</option>
            <option value="5m">5m</option>
          </select>
        </div>

        <div className="relative flex-1 flex bg-white min-h-[420px]">
          {/* Vertical drawing toolbar on left */}
          <div className="hidden sm:flex flex-col gap-1 p-1.5 bg-white border border-slate-200 rounded-xl shadow-md absolute left-3 top-1/2 -translate-y-1/2 z-10">
            {[
              { icon: MousePointer, active: true },
              { icon: Volume2 },
              { icon: Pencil },
              { icon: Activity },
              { icon: Settings },
              { icon: Trash2 },
            ].map((item, idx) => {
              const Icon = item.icon
              return (
                <button
                  key={idx}
                  type="button"
                  className={`p-1.5 rounded-lg transition cursor-pointer ${
                    item.active ? 'bg-blue-600 text-white' : 'text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              )
            })}
          </div>

          {renderChartSvg()}
        </div>
      </div>

      {/* ── RIGHT: LAST DIGITS, PROFIT EVOLUTION, TRADE, OPERATIONS TABLE (Capture 7) ── */}
      <div className="lg:col-span-5 flex flex-col gap-2.5">
        {lastNotifyBanner && (
          <div className={`px-3 py-1.5 rounded-lg border text-[11px] font-bold flex items-center justify-between ${
            lastNotifyBanner.color === 'green' ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : lastNotifyBanner.color === 'red' ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}>
            <span>{lastNotifyBanner.text}</span>
            <span className="font-mono text-[10px]">{simStats.statusText}</span>
          </div>
        )}

        {/* 1. LAST DIGITS */}
        <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs space-y-2">
          <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <Hash className="w-3.5 h-3.5 text-emerald-600" />
              <span>LAST DIGITS</span>
            </span>
            <button
              type="button"
              onClick={() => setDigitLimit((l) => (l === 5 ? 10 : 5))}
              className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-mono text-slate-600 cursor-pointer"
            >
              LIMIT: {digitLimit}
            </button>
          </div>
          {lastDigits.length === 0 ? (
            <div className="text-center py-2 space-y-0.5">
              <div className="text-[10px] font-bold text-slate-400 uppercase">LAST {digitLimit} DIGITS</div>
              <div className="text-xs text-slate-400">Waiting for ticks...</div>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-1.5 py-1 flex-wrap">
              {lastDigits.map((d, i) => (
                <span
                  key={i}
                  className={`w-7 h-7 rounded-lg font-mono font-extrabold text-xs flex items-center justify-center border ${
                    d % 2 === 0
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                  }`}
                >
                  {d}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* 2. PROFIT EVOLUTION */}
        <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-700">
            <span className="inline-flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
              <span>PROFIT EVOLUTION</span>
            </span>
            <span className={`font-mono font-bold ${Number(simStats.profit || 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
              {Number(simStats.profit || 0) >= 0 ? '+' : ''}{Number(simStats.profit || 0).toFixed(2)}
            </span>
          </div>
          <div className="text-[10px] font-mono text-slate-400 uppercase">{transactions.length} CONTRATOS</div>
          {renderProfitEvolution()}
        </div>

        {/* 3. TRADE STATUS & OVERRIDE */}
        <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-slate-700">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
              <span>TRADE</span>
            </span>
            <div className="flex items-center gap-1">
              {[RefreshCw, ShoppingCart, Eye, Lock, Layers].map((Icon, i) => (
                <span key={i} className={`w-6 h-6 rounded-md border flex items-center justify-center ${i === 3 ? 'bg-emerald-50 border-emerald-400 text-emerald-700' : 'bg-slate-50 border-slate-200 text-slate-400'}`}>
                  <Icon className="w-3 h-3" />
                </span>
              ))}
            </div>
          </div>

          {!isRunning ? (
            <div className="py-4 text-center space-y-1">
              <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                <Sliders className="w-3.5 h-3.5" />
              </div>
              <div className="text-xs font-bold text-slate-700">Bot not running</div>
              <div className="text-[11px] text-slate-400">Start the bot to trade manually and override parameters.</div>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2 text-center font-mono text-xs py-1">
              <div className="bg-slate-50 rounded-lg p-2 border border-slate-200">
                <div className="text-[9px] text-slate-400 uppercase">Next Stake</div>
                <div className="font-extrabold text-slate-900">${Number(simStats.currentStake || 1).toFixed(2)}</div>
              </div>
              <div className="bg-slate-50 rounded-lg p-2 border border-slate-200">
                <div className="text-[9px] text-slate-400 uppercase">Level</div>
                <div className="font-extrabold text-slate-900">{simStats.martingaleLevel || 0}</div>
              </div>
              <div className="bg-slate-50 rounded-lg p-2 border border-slate-200">
                <div className="text-[9px] text-slate-400 uppercase">Status</div>
                <div className="font-extrabold text-emerald-600 truncate">LIVE</div>
              </div>
            </div>
          )}
        </div>

        {/* 4. OPERATIONS TABLE / LOGS */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs flex-1 flex flex-col overflow-hidden min-h-[210px]">
          <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-slate-700">
              <Table2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>OPERATIONS TABLE</span>
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setOpFilter((f) => (f === 'ALL' ? 'WINS' : f === 'WINS' ? 'LOSSES' : 'ALL'))}
                className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-700 cursor-pointer"
              >
                {opFilter}
              </button>
              <button type="button" onClick={handleExportCsv} title="Export CSV" className="p-1 rounded hover:bg-slate-100 text-slate-500 cursor-pointer">
                <Download className="w-3 h-3" />
              </button>
              <button type="button" onClick={onClearTransactions} title="Clear" className="p-1 rounded hover:bg-slate-100 text-slate-500 cursor-pointer">
                <Trash2 className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setShowLogs((s) => !s)}
                className={`px-2 py-0.5 rounded border text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                  showLogs ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                <FileText className="w-2.5 h-2.5" />
                <span>LOGS</span>
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto max-h-[200px]">
            {showLogs ? (
              <div className="p-2.5 space-y-1.5 font-mono text-[10px]">
                {journal.map((j, idx) => (
                  <div key={idx} className={`p-1.5 rounded border ${j.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : j.type === 'error' ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                    [{j.time}] {j.msg}
                  </div>
                ))}
              </div>
            ) : filteredOps.length === 0 ? (
              <div className="py-8 text-center space-y-0.5">
                <div className="text-xs font-semibold text-slate-500">No operations yet.</div>
                <div className="text-[11px] text-slate-400">Contracts appear instantly.</div>
              </div>
            ) : (
              <table className="w-full text-[11px] text-left font-mono">
                <thead className="bg-slate-50 text-slate-400 text-[9px] uppercase border-b border-slate-100">
                  <tr>
                    <th className="py-1.5 px-2.5">Time</th>
                    <th className="py-1.5 px-2.5">Contract</th>
                    <th className="py-1.5 px-2.5">Stake</th>
                    <th className="py-1.5 px-2.5 text-right">P/L</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredOps.map((t) => (
                    <tr key={t.id}>
                      <td className="py-1.5 px-2.5 text-slate-400">{t.time}</td>
                      <td className="py-1.5 px-2.5 font-bold text-slate-800">{t.type}</td>
                      <td className="py-1.5 px-2.5">${Number(t.stake).toFixed(2)}</td>
                      <td className={`py-1.5 px-2.5 text-right font-bold ${t.profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {t.profit >= 0 ? `+${Number(t.profit).toFixed(2)}` : Number(t.profit).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="px-3 py-1.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between text-[10px] font-mono text-slate-500">
            <div className="flex items-center gap-2">
              <span>{transactions.length} ops</span>
              <span className="text-emerald-600 font-bold">W {simStats.wins || 0}</span>
              <span className="text-rose-600 font-bold">L {simStats.losses || 0}</span>
            </div>
            <div>
              P/L{' '}
              <strong className={Number(simStats.profit || 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                {Number(simStats.profit || 0).toFixed(2)}
              </strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
