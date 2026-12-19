import React, { useState, useMemo } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

function dateKeyLocal(d) {
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

/**
 * Onglet Stats fidèle à la capture : Calendrier mensuel journalier,
 * sélecteur P/L | Win rate | Ops, résumé "This month" et répartition "By hour of day".
 */
export default function StatsPanel({
  botId,
  botName,
  accountLabel = 'Demo account',
  historyRecords = [],
}) {
  const today = useMemo(() => new Date(), [])
  const [viewYear, setViewYear] = useState(today.getFullYear())
  const [viewMonth, setViewMonth] = useState(today.getMonth())
  const [metric, setMetric] = useState('PL') // 'PL' | 'WINRATE' | 'OPS'
  const [scope, setScope] = useState('THIS_BOT') // 'THIS_BOT' | 'ALL_BOTS'
  const [selectedDayKey, setSelectedDayKey] = useState(null)

  // Filter history records for selected month and scope
  const scopedRecords = useMemo(() => {
    return (historyRecords || []).filter((rec) => {
      if (scope === 'THIS_BOT' && botId && rec.botId && String(rec.botId) !== String(botId)) return false
      if (scope === 'THIS_BOT' && !botId && rec.botName && rec.botName !== botName) return false
      return true
    })
  }, [historyRecords, scope, botId, botName])

  const monthRecords = useMemo(() => {
    const prefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`
    return scopedRecords.filter((r) => String(r.dateKey || '').startsWith(prefix))
  }, [scopedRecords, viewYear, viewMonth])

  // Aggregate per-day stats & hourly stats for this month
  const { byDay, byHour, monthSummary } = useMemo(() => {
    const days = {}
    const hours = Array.from({ length: 24 }, () => ({ pnl: 0, ops: 0, wins: 0 }))
    const sessionSet = new Set()

    for (const r of monthRecords) {
      const dk = r.dateKey
      if (!days[dk]) days[dk] = { pnl: 0, ops: 0, wins: 0, losses: 0, sessions: new Set(), items: [] }
      const pnl = Number(r.profit || 0)
      days[dk].pnl = +(days[dk].pnl + pnl).toFixed(2)
      days[dk].ops += 1
      if (pnl > 0) days[dk].wins += 1
      else days[dk].losses += 1
      if (r.sessionId) {
        days[dk].sessions.add(r.sessionId)
        sessionSet.add(r.sessionId)
      }
      days[dk].items.push(r)

      const hr = Math.min(23, Math.max(0, Number(r.hour ?? 0)))
      hours[hr].pnl = +(hours[hr].pnl + pnl).toFixed(2)
      hours[hr].ops += 1
      if (pnl > 0) hours[hr].wins += 1
    }

    const dayValues = Object.values(days)
    const netPnl = dayValues.reduce((s, d) => +(s + d.pnl).toFixed(2), 0)
    const totalOps = dayValues.reduce((s, d) => s + d.ops, 0)
    const totalWins = dayValues.reduce((s, d) => s + d.wins, 0)
    const activeDays = dayValues.filter((d) => d.ops > 0)
    const greenDays = activeDays.filter((d) => d.pnl > 0).length
    const best = activeDays.length ? Math.max(...activeDays.map((d) => d.pnl)) : null
    const worst = activeDays.length ? Math.min(...activeDays.map((d) => d.pnl)) : null

    return {
      byDay: days,
      byHour: hours,
      monthSummary: {
        netPnl,
        greenDays,
        activeDaysCount: activeDays.length,
        winRate: totalOps > 0 ? Math.round((totalWins / totalOps) * 100) : null,
        bestDay: best,
        worstDay: worst,
        contracts: totalOps,
        sessions: Math.max(sessionSet.size, totalOps > 0 ? activeDays.length : 0),
      },
    }
  }, [monthRecords])

  // Build 35/42 calendar cells starting Monday
  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1)
    const jsDay = firstOfMonth.getDay() // 0=Sun..6=Sat
    const mondayOffset = jsDay === 0 ? 6 : jsDay - 1
    const startDate = new Date(viewYear, viewMonth, 1 - mondayOffset)
    const totalDaysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
    const totalCells = mondayOffset + totalDaysInMonth > 35 ? 42 : 35
    const cells = []
    for (let i = 0; i < totalCells; i++) {
      const d = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i)
      cells.push({
        date: d,
        dayNum: d.getDate(),
        inMonth: d.getMonth() === viewMonth,
        key: dateKeyLocal(d),
        isToday: dateKeyLocal(d) === dateKeyLocal(today),
      })
    }
    return cells
  }, [viewYear, viewMonth, today])

  const prevMonth = () => {
    if (viewMonth === 0) { setViewYear((y) => y - 1); setViewMonth(11) }
    else setViewMonth((m) => m - 1)
  }
  const nextMonth = () => {
    if (viewMonth === 11) { setViewYear((y) => y + 1); setViewMonth(0) }
    else setViewMonth((m) => m + 1)
  }
  const goToday = () => {
    setViewYear(today.getFullYear())
    setViewMonth(today.getMonth())
    setSelectedDayKey(dateKeyLocal(today))
  }

  const selectedDayStats = selectedDayKey ? byDay[selectedDayKey] : null

  return (
    <div className="flex-1 bg-[#f6f7f9] p-4 space-y-3 overflow-auto text-slate-900">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* ── LEFT: MONTHLY CALENDAR (Capture 8) ── */}
        <div className="lg:col-span-9 bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
          {/* Header Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button type="button" onClick={prevMonth} className="p-1 rounded hover:bg-slate-100 text-slate-500 cursor-pointer">
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-extrabold text-sm text-slate-900 min-w-[125px] text-center">
                {MONTH_NAMES[viewMonth]} {viewYear}
              </span>
              <button type="button" onClick={nextMonth} className="p-1 rounded hover:bg-slate-100 text-slate-500 cursor-pointer">
                <ChevronRight className="w-4 h-4" />
              </button>
              <button type="button" onClick={goToday} className="ml-2 text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer">
                Today
              </button>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setScope((s) => (s === 'THIS_BOT' ? 'ALL_BOTS' : 'THIS_BOT'))}
                className="text-xs text-slate-500 hover:text-slate-900 font-medium cursor-pointer"
              >
                {accountLabel} · <strong>{scope === 'THIS_BOT' ? 'this bot' : 'all bots'}</strong>
              </button>

              <div className="inline-flex items-center bg-[#f1f3f5] p-0.5 rounded-lg border border-slate-200/80 text-xs">
                {[
                  { id: 'PL', label: 'P/L' },
                  { id: 'WINRATE', label: 'Win rate' },
                  { id: 'OPS', label: 'Ops' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMetric(m.id)}
                    className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                      metric === m.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-2 text-center text-[11px] font-semibold text-slate-400">
            {WEEKDAYS.map((w) => (
              <div key={w}>{w}</div>
            ))}
          </div>

          {/* Day Cells */}
          <div className="grid grid-cols-7 gap-2">
            {calendarCells.map((cell) => {
              const dStats = byDay[cell.key]
              const isSelected = selectedDayKey === cell.key
              const hasActivity = Boolean(dStats && dStats.ops > 0)
              return (
                <button
                  key={cell.key}
                  type="button"
                  onClick={() => setSelectedDayKey(cell.key)}
                  className={`min-h-[68px] rounded-xl p-2 text-left flex flex-col justify-between transition border cursor-pointer ${
                    cell.isToday
                      ? 'border-2 border-sky-500 bg-white'
                      : isSelected
                      ? 'border-2 border-slate-400 bg-slate-50'
                      : hasActivity
                      ? dStats.pnl >= 0
                        ? 'border-emerald-200 bg-emerald-50/60 hover:bg-emerald-50'
                        : 'border-rose-200 bg-rose-50/60 hover:bg-rose-50'
                      : 'border-slate-200/70 bg-[#f6f8fa] hover:bg-slate-100/70'
                  } ${!cell.inMonth ? 'opacity-45' : ''}`}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className={`font-semibold ${cell.isToday ? 'text-slate-900 font-bold' : 'text-slate-500'}`}>
                      {cell.dayNum}{cell.isToday ? ' · today' : ''}
                    </span>
                    {hasActivity && (
                      <span className="text-[9px] font-mono text-slate-400">{dStats.ops}</span>
                    )}
                  </div>

                  {hasActivity && (
                    <div className="font-mono text-xs font-extrabold">
                      {metric === 'PL' && (
                        <span className={dStats.pnl >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                          {dStats.pnl >= 0 ? `+${dStats.pnl.toFixed(2)}` : dStats.pnl.toFixed(2)}
                        </span>
                      )}
                      {metric === 'WINRATE' && (
                        <span className="text-sky-700">
                          {Math.round((dStats.wins / dStats.ops) * 100)}%
                        </span>
                      )}
                      {metric === 'OPS' && (
                        <span className="text-slate-800">{dStats.ops} ops</span>
                      )}
                    </div>
                  )}
                </button>
              )
            })}
          </div>

          {/* Calendar Footer & Day Drill-down */}
          <div className="flex items-center justify-between pt-1 text-[11px] text-slate-400">
            <span>
              {monthSummary.contracts === 0
                ? 'No runs this month.'
                : `${monthSummary.contracts} contrat(s) ce mois (${monthSummary.activeDaysCount} jour(s) actif(s)).`}
            </span>
            <span>
              {selectedDayKey && selectedDayStats
                ? `${selectedDayKey} : ${selectedDayStats.ops} ops (${selectedDayStats.wins}W / ${selectedDayStats.losses}L) — P/L ${selectedDayStats.pnl >= 0 ? '+' : ''}${selectedDayStats.pnl.toFixed(2)} USD`
                : 'Click a day to see its sessions'}
            </span>
          </div>
        </div>

        {/* ── RIGHT: THIS MONTH SUMMARY (Capture 8) ── */}
        <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-col justify-between">
          <div className="space-y-4">
            <h3 className="text-xs font-extrabold text-slate-900">This month</h3>

            <div>
              <div className="text-[11px] text-slate-400">Net P/L</div>
              <div className={`text-2xl font-mono font-bold mt-0.5 ${
                monthSummary.netPnl > 0 ? 'text-emerald-600' : monthSummary.netPnl < 0 ? 'text-rose-600' : 'text-slate-600'
              }`}>
                {monthSummary.netPnl > 0 ? `+${monthSummary.netPnl.toFixed(2)}` : monthSummary.netPnl.toFixed(2)}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-y-3 gap-x-2 text-xs">
              <div>
                <div className="text-[11px] text-slate-400">Green days</div>
                <div className="font-mono font-bold text-slate-800 mt-0.5">
                  <span className="text-emerald-600">{monthSummary.greenDays}</span> of {monthSummary.activeDaysCount}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Win rate</div>
                <div className="font-mono font-bold text-slate-800 mt-0.5">
                  {monthSummary.winRate !== null ? `${monthSummary.winRate}%` : '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Best day</div>
                <div className="font-mono font-bold text-emerald-600 mt-0.5">
                  {monthSummary.bestDay !== null ? `+${monthSummary.bestDay.toFixed(2)}` : '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Worst day</div>
                <div className="font-mono font-bold text-rose-600 mt-0.5">
                  {monthSummary.worstDay !== null ? monthSummary.worstDay.toFixed(2) : '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Contracts</div>
                <div className="font-mono font-bold text-slate-800 mt-0.5">{monthSummary.contracts}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Sessions</div>
                <div className="font-mono font-bold text-slate-800 mt-0.5">{monthSummary.sessions}</div>
              </div>
            </div>
          </div>

          <div className="pt-4 mt-4 border-t border-slate-100 text-[11px] text-slate-400">
            Virtual results are not included.
          </div>
        </div>
      </div>

      {/* ── BOTTOM: BY HOUR OF DAY (Capture 8) ── */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-2.5">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-extrabold text-slate-900">By hour of day</span>
          <span className="text-slate-400">P/L, this month, your local time</span>
        </div>

        <div className="grid grid-cols-12 sm:grid-cols-24 gap-1" style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}>
          {byHour.map((h, idx) => (
            <div
              key={idx}
              title={`${idx}h: ${h.ops} ops, P/L ${h.pnl >= 0 ? '+' : ''}${h.pnl.toFixed(2)}`}
              className={`h-5 rounded transition ${
                h.ops === 0
                  ? 'bg-slate-100'
                  : h.pnl >= 0
                  ? 'bg-emerald-500/80'
                  : 'bg-rose-500/80'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
          <span>0h</span>
          <span>6h</span>
          <span>12h</span>
          <span>18h</span>
          <span>23h</span>
        </div>
      </div>
    </div>
  )
}
