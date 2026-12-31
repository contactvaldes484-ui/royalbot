import React, { useState, useEffect, useRef, useCallback } from 'react'
import {
  Play, Square, Save, Plus, Upload, Download, Undo2, Redo2,
  ZoomIn, ZoomOut, Crosshair, Maximize2, Minimize2, Sparkles,
  Trash2, Copy, Edit3, ShieldAlert, CheckCircle2, AlertTriangle,
  Activity, History, Terminal, BarChart3, FlaskConical, Wifi, WifiOff,
  Loader2, LayoutGrid, ChevronUp, ChevronDown, Bot, RefreshCw, X
} from 'lucide-react'
import { botBuilderAPI, derivAPI } from '../../../lib/api'
import useStore from '../../../store/useStore'
import BlocklyCanvas, { type BlocklyCanvasHandle } from './BlocklyCanvas'
import { updateDynamicDerivCatalog, createDefaultBlocklyState } from './registerBlocks'
import type {
  UserStrategyRecord,
  BotSessionRecord,
  BotTransactionRecord,
  BotLogRecord,
  BacktestReport,
  StrategyValidation,
} from './types'

interface DerivAcc {
  _id: string
  loginId: string
  label: string
  currency: string
  balance: number
  isDemo: boolean
}

export default function RoyalbotBotBuilder() {
  const { platformSettings } = useStore() as any
  const rootRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<BlocklyCanvasHandle | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  // View: 'editor' | 'dashboard' | 'backtest'
  const [view, setView] = useState<'editor' | 'dashboard' | 'backtest'>('editor')
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [bottomOpen, setBottomOpen] = useState(true)
  const [bottomTab, setBottomTab] = useState<'activity' | 'transactions' | 'logs' | 'stats' | 'errors'>('activity')

  // Deriv accounts & dynamic markets/contracts
  const [accounts, setAccounts] = useState<DerivAcc[]>([])
  const [mode, setMode] = useState<'demo' | 'real'>('demo')
  const [selectedAccountId, setSelectedAccountId] = useState('')
  const [activeSymbol, setActiveSymbol] = useState('R_100')
  const [supportedContracts, setSupportedContracts] = useState<string[]>([])
  const [marketsLoaded, setMarketsLoaded] = useState(false)

  // Strategies & current strategy state
  const [strategies, setStrategies] = useState<UserStrategyRecord[]>([])
  const [currentStrategyId, setCurrentStrategyId] = useState<string | null>(null)
  const [strategyName, setStrategyName] = useState('Ma Stratégie Deriv SmartTrader')
  const [workspaceJson, setWorkspaceJson] = useState<any>(() => createDefaultBlocklyState())
  const [workspaceXml, setWorkspaceXml] = useState<string>('')
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loadingInit, setLoadingInit] = useState(true)

  // Validation, notices & errors
  const [validation, setValidation] = useState<StrategyValidation | null>(null)
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'error' | 'warn'; text: string } | null>(null)

  // Active execution session monitoring
  const [sessions, setSessions] = useState<BotSessionRecord[]>([])
  const [activeSession, setActiveSession] = useState<BotSessionRecord | null>(null)
  const [transactions, setTransactions] = useState<BotTransactionRecord[]>([])
  const [logs, setLogs] = useState<BotLogRecord[]>([])
  const [starting, setStarting] = useState(false)
  const [stopping, setStopping] = useState(false)

  // Real Mode explicit authorization modal
  const [realModalOpen, setRealModalOpen] = useState(false)
  const [realRiskAccepted, setRealRiskAccepted] = useState(false)
  const [pendingStartStrategyId, setPendingStartStrategyId] = useState<string | null>(null)

  // Backtesting state
  const [btTicks, setBtTicks] = useState(500)
  const [btBalance, setBtBalance] = useState(1000)
  const [btRunning, setBtRunning] = useState(false)
  const [btReport, setBtReport] = useState<BacktestReport | null>(null)

  const notify = useCallback((type: 'success' | 'error' | 'warn', text: string) => {
    setToastMsg({ type, text })
    setTimeout(() => setToastMsg((cur) => (cur?.text === text ? null : cur)), 6000)
  }, [])

  // Accounts filtered strictly by selected mode (Demo vs Real — never auto-switched!)
  const modeAccounts = accounts.filter((a) => (mode === 'demo' ? a.isDemo : !a.isDemo))
  const selectedAccount = modeAccounts.find((a) => a._id === selectedAccountId) || modeAccounts[0] || null

  // Fetch contracts_for whenever active symbol changes
  const fetchContractsForSymbol = useCallback(async (sym: string) => {
    try {
      const { data } = await botBuilderAPI.getContractsFor(sym, selectedAccount?.currency || 'USD')
      const list = (data?.supportedContracts || []).map((c: any) => String(c.contractType || '').toUpperCase()).filter(Boolean)
      setSupportedContracts(list)
    } catch (_) {
      setSupportedContracts([])
    }
  }, [selectedAccount?.currency])

  const loadAll = useCallback(async () => {
    try {
      const [accRes, stratRes, sessRes, mktRes] = await Promise.all([
        derivAPI.getAccounts().catch(() => ({ data: { accounts: [] } })),
        botBuilderAPI.listStrategies().catch(() => ({ data: { strategies: [] } })),
        botBuilderAPI.listSessions().catch(() => ({ data: { sessions: [] } })),
        botBuilderAPI.getMarkets().catch(() => ({ data: { symbols: [] } })),
      ])

      const accList: DerivAcc[] = accRes?.data?.accounts || []
      setAccounts(accList)
      if (mktRes?.data?.symbols?.length) {
        updateDynamicDerivCatalog(mktRes.data.symbols)
        setMarketsLoaded(true)
      }

      const stratList: UserStrategyRecord[] = stratRes?.data?.strategies || []
      setStrategies(stratList)

      const sessList: BotSessionRecord[] = sessRes?.data?.sessions || []
      setSessions(sessList)
      const running = sessList.find((s) => s.status === 'running') || sessList[0] || null
      if (running && !activeSession) {
        setActiveSession(running)
      }
    } finally {
      setLoadingInit(false)
    }
  }, [])

  useEffect(() => {
    loadAll()
    fetchContractsForSymbol('R_100')
  }, [])

  // Keep selectedAccountId aligned when user explicitly toggles Demo <-> Real
  useEffect(() => {
    const valid = modeAccounts.find((a) => a._id === selectedAccountId)
    if (!valid) {
      setSelectedAccountId(modeAccounts[0]?._id || '')
    }
  }, [mode, accounts])

  // Poll live activity when a session is running
  useEffect(() => {
    if (!activeSession?._id) return
    const poll = async () => {
      try {
        const { data } = await botBuilderAPI.getSessionActivity(activeSession._id)
        if (data?.session) setActiveSession(data.session)
        if (Array.isArray(data?.transactions)) setTransactions(data.transactions)
        if (Array.isArray(data?.logs)) setLogs(data.logs)
      } catch (_) {}
    }
    poll()
    if (activeSession.status !== 'running') return
    const iv = setInterval(poll, 3000)
    return () => clearInterval(iv)
  }, [activeSession?._id, activeSession?.status])

  // Fullscreen listener
  useEffect(() => {
    const onFs = () => {
      setIsFullscreen(Boolean(document.fullscreenElement))
      setTimeout(() => canvasRef.current?.resize(), 120)
    }
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  const toggleFullscreen = async () => {
    if (!rootRef.current) return
    try {
      if (!document.fullscreenElement) await rootRef.current.requestFullscreen()
      else await document.exitFullscreen()
    } catch (_) {}
  }

  // ── Strategy Operations ──────────────────────────────────────────────────

  const handleNewBot = () => {
    if (dirty && !window.confirm('Créer un nouveau robot ? Les modifications non enregistrées seront perdues.')) return
    setCurrentStrategyId(null)
    setStrategyName('Nouvelle Stratégie Deriv')
    const def = createDefaultBlocklyState()
    setWorkspaceJson(def)
    setWorkspaceXml('')
    setValidation(null)
    setDirty(false)
    setView('editor')
    setTimeout(() => canvasRef.current?.resetDefault(), 60)
  }

  const handleSaveStrategy = async (): Promise<UserStrategyRecord | null> => {
    const cleanName = strategyName.trim()
    if (!cleanName) {
      notify('error', 'Veuillez saisir un nom pour votre stratégie.')
      return null
    }
    setSaving(true)
    try {
      const json = canvasRef.current?.getJson() || workspaceJson
      const xml = canvasRef.current?.getXml() || workspaceXml
      setWorkspaceJson(json)
      setWorkspaceXml(xml)

      let saved: UserStrategyRecord
      if (currentStrategyId) {
        const { data } = await botBuilderAPI.updateStrategy(currentStrategyId, {
          name: cleanName,
          blocklyJson: json,
          blocklyXml: xml,
          mode,
        })
        saved = data.strategy
        setValidation(data.validation || null)
      } else {
        const { data } = await botBuilderAPI.createStrategy({
          name: cleanName,
          blocklyJson: json,
          blocklyXml: xml,
          mode,
        })
        saved = data.strategy
        setCurrentStrategyId(saved._id)
        setValidation(data.validation || null)
      }
      setDirty(false)
      notify('success', `Stratégie « ${saved.name} » enregistrée (v${saved.currentVersion}) ✅`)
      await loadAll()
      return saved
    } catch (err: any) {
      notify('error', err.response?.data?.error || 'Erreur lors de la sauvegarde.')
      return null
    } finally {
      setSaving(false)
    }
  }

  const handleValidate = async () => {
    try {
      const json = canvasRef.current?.getJson() || workspaceJson
      const xml = canvasRef.current?.getXml() || workspaceXml
      const { data } = await botBuilderAPI.validateStrategy({ blocklyJson: json, blocklyXml: xml, checkLiveContracts: true })
      setValidation(data)
      if (data.valid) {
        notify('success', 'Stratégie valide et compatible avec Deriv SmartTrader ✅')
      } else {
        setBottomOpen(true)
        setBottomTab('errors')
        notify('error', data.errors?.[0] || 'La stratégie contient des erreurs.')
      }
      return data
    } catch (err: any) {
      notify('error', err.response?.data?.error || 'Validation échouée.')
      return null
    }
  }

  const handleExportXml = () => {
    const xml = canvasRef.current?.getXml() || workspaceXml
    if (!xml) {
      notify('warn', 'Aucun bloc à exporter.')
      return
    }
    const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${strategyName.trim().replace(/[^a-zA-Z0-9_-]+/g, '_') || 'royalbot_strategy'}.xml`
    a.click()
    URL.revokeObjectURL(url)
    notify('success', 'Fichier XML Blockly exporté ✅')
  }

  const handleImportXmlFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const xmlText = await file.text()
      const { data } = await botBuilderAPI.importXml(xmlText)
      setValidation({
        valid: data.valid,
        errors: data.errors || [],
        warnings: data.warnings || [],
        unsupportedBlocks: data.unsupportedBlocks || [],
      })
      if (data.unsupportedBlocks?.length > 0) {
        setBottomOpen(true)
        setBottomTab('errors')
        notify('error', `Import bloqué : blocs non supportés (${data.unsupportedBlocks.join(', ')}).`)
        return
      }
      setView('editor')
      setTimeout(() => {
        try {
          canvasRef.current?.loadXml(xmlText)
          setWorkspaceXml(xmlText)
          setWorkspaceJson(canvasRef.current?.getJson() || data.blocklyJson)
          setDirty(true)
          notify('success', `Stratégie XML « ${file.name} » importée avec succès ✅`)
        } catch (xmlErr: any) {
          notify('error', `Erreur d'affichage Blockly XML : ${xmlErr.message}`)
        }
      }, 80)
    } catch (err: any) {
      const d = err.response?.data
      setValidation({
        valid: false,
        errors: d?.errors || [err.message],
        warnings: [],
        unsupportedBlocks: d?.unsupportedBlocks || [],
      })
      setBottomOpen(true)
      setBottomTab('errors')
      notify('error', d?.errors?.[0] || 'Import XML refusé : blocs non supportés ou XML invalide.')
    }
  }

  const handleOpenStrategy = async (s: UserStrategyRecord) => {
    setCurrentStrategyId(s._id)
    setStrategyName(s.name)
    setWorkspaceJson(s.blocklyJson || createDefaultBlocklyState())
    setWorkspaceXml(s.blocklyXml || '')
    setValidation(s.lastValidation || null)
    setDirty(false)
    setView('editor')
    if (s.symbol) {
      setActiveSymbol(s.symbol)
      fetchContractsForSymbol(s.symbol)
    }
    setTimeout(() => {
      if (s.blocklyJson?.blocks?.blocks) {
        canvasRef.current?.loadJson(s.blocklyJson)
      } else if (s.blocklyXml) {
        canvasRef.current?.loadXml(s.blocklyXml)
      }
    }, 80)
  }

  const handleDuplicateStrategy = async (id: string) => {
    try {
      await botBuilderAPI.duplicateStrategy(id)
      notify('success', 'Stratégie dupliquée (en mode Démo par sécurité) ✅')
      await loadAll()
    } catch (err: any) {
      notify('error', err.response?.data?.error || 'Erreur lors de la duplication.')
    }
  }

  const handleDeleteStrategy = async (id: string, name: string) => {
    if (!window.confirm(`Supprimer définitivement la stratégie « ${name} » ?`)) return
    try {
      await botBuilderAPI.deleteStrategy(id)
      if (currentStrategyId === id) handleNewBot()
      notify('success', 'Stratégie supprimée.')
      await loadAll()
    } catch (err: any) {
      notify('error', err.response?.data?.error || 'Erreur lors de la suppression.')
    }
  }

  // ── Execution (Demo & Real Modes) ────────────────────────────────────────

  const initiateStart = async (explicitStrategyId?: string) => {
    if (!selectedAccount) {
      notify('error', mode === 'demo'
        ? 'Aucun compte Deriv Démo connecté. Connectez votre compte Deriv dans l\'onglet principal.'
        : 'Aucun compte Deriv Réel connecté. Connectez votre compte Deriv Réel avant de démarrer.'
      )
      return
    }

    let stratId = explicitStrategyId || currentStrategyId
    if (!stratId || dirty) {
      const saved = await handleSaveStrategy()
      if (!saved) return
      stratId = saved._id
    }

    const val = await handleValidate()
    if (!val?.valid) return

    if (mode === 'real') {
      setPendingStartStrategyId(stratId)
      setRealRiskAccepted(false)
      setRealModalOpen(true)
      return
    }

    await executeStart(stratId, false)
  }

  const executeStart = async (stratId: string, realConfirmed: boolean) => {
    if (!selectedAccount) return
    setStarting(true)
    try {
      const { data } = await botBuilderAPI.startSession({
        strategyId: stratId,
        derivAccountId: selectedAccount._id,
        mode,
        realModeConfirmed: realConfirmed,
      })
      setActiveSession(data.session)
      setBottomOpen(true)
      setBottomTab('activity')
      setRealModalOpen(false)
      notify('success', `Robot démarré en mode ${mode.toUpperCase()} sur ${selectedAccount.loginId} 🚀`)
      await loadAll()
    } catch (err: any) {
      notify('error', err.response?.data?.error || 'Impossible de démarrer la session.')
      setBottomOpen(true)
      setBottomTab('errors')
    } finally {
      setStarting(false)
    }
  }

  const handleStopSession = async (sessionId: string, emergency = false) => {
    setStopping(true)
    try {
      const { data } = await botBuilderAPI.stopSession(sessionId, { emergency })
      setActiveSession(data.session)
      notify(emergency ? 'warn' : 'success', emergency ? 'STOP D\'URGENCE exécuté — aucun nouvel achat possible.' : 'Robot arrêté proprement.')
      await loadAll()
    } catch (err: any) {
      notify('error', err.response?.data?.error || 'Erreur à l\'arrêt.')
    } finally {
      setStopping(false)
    }
  }

  // ── Historical Backtesting ───────────────────────────────────────────────

  const handleRunBacktest = async () => {
    setBtRunning(true)
    setBtReport(null)
    try {
      const json = canvasRef.current?.getJson() || workspaceJson
      const xml = canvasRef.current?.getXml() || workspaceXml
      const { data } = await botBuilderAPI.runBacktest({
        blocklyJson: json,
        blocklyXml: xml,
        tickCount: Number(btTicks),
        initialBalance: Number(btBalance),
      })
      setBtReport(data)
      notify('success', `Simulation historique terminée (${data.summary?.totalTrades || 0} trades sur ${data.ticksAnalyzed} ticks réels Deriv).`)
    } catch (err: any) {
      const d = err.response?.data
      notify('error', d?.errors?.[0] || err.message || 'Erreur lors du backtest.')
    } finally {
      setBtRunning(false)
    }
  }

  const isRunning = activeSession?.status === 'running'
  const logoUrl = platformSettings?.logoUrl || ''

  return (
    <div
      ref={rootRef}
      className={`flex flex-col bg-slate-950 text-slate-100 border border-slate-800 overflow-hidden shadow-2xl ${
        isFullscreen ? 'w-screen h-screen rounded-none' : 'rounded-2xl h-[calc(100vh-115px)] min-h-[680px]'
      }`}
    >
      {/* ── A. TOP TOOLBAR ─────────────────────────────────────────────────── */}
      <div className="shrink-0 bg-slate-900 border-b border-slate-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        {/* Left: Brand + Strategy Name + View Switch */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-2 pr-2 border-r border-slate-800">
            {logoUrl ? (
              <img src={logoUrl} alt="Royalbot" className="w-7 h-7 rounded-lg object-cover" />
            ) : (
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-emerald-500 to-cyan-600 flex items-center justify-center">
                <Bot className="w-4 h-4 text-white" />
              </div>
            )}
            <div className="leading-tight">
              <div className="text-xs font-extrabold tracking-wide text-white flex items-center gap-1">
                <span>ROYALBOT</span>
                <span className="text-cyan-400">BOT BUILDER</span>
              </div>
              <div className="text-[10px] text-slate-400">Deriv SmartTrader • Google Blockly</div>
            </div>
          </div>

          <input
            type="text"
            value={strategyName}
            onChange={(e) => { setStrategyName(e.target.value); setDirty(true) }}
            placeholder="Nom de la stratégie..."
            className="h-8 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-bold text-white w-44 sm:w-52 outline-none focus:border-cyan-500"
          />

          <div className="inline-flex bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-[11px] font-bold">
            {[
              { id: 'editor', label: 'Éditeur', icon: Sparkles },
              { id: 'dashboard', label: `Mes Robots (${strategies.length})`, icon: LayoutGrid },
              { id: 'backtest', label: 'Backtest', icon: FlaskConical },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setView(t.id as any)}
                className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 transition cursor-pointer ${
                  view === t.id ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <t.icon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Right: Demo/Real Mode Indicator + Account + Connection + Start / Emergency STOP */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Strict Demo vs Real switcher */}
          <div className="inline-flex rounded-lg border border-slate-700 overflow-hidden text-[11px] font-extrabold">
            <button
              type="button"
              disabled={isRunning}
              onClick={() => setMode('demo')}
              className={`px-2.5 py-1 transition cursor-pointer disabled:opacity-50 ${
                mode === 'demo' ? 'bg-cyan-600 text-white' : 'bg-slate-950 text-slate-400 hover:text-white'
              }`}
            >
              DÉMO
            </button>
            <button
              type="button"
              disabled={isRunning}
              onClick={() => setMode('real')}
              className={`px-2.5 py-1 transition cursor-pointer disabled:opacity-50 ${
                mode === 'real' ? 'bg-rose-600 text-white' : 'bg-slate-950 text-slate-400 hover:text-white'
              }`}
            >
              RÉEL
            </button>
          </div>

          {/* Account indicator */}
          {modeAccounts.length > 0 ? (
            <select
              value={selectedAccount?._id || ''}
              disabled={isRunning}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className={`h-8 px-2 rounded-lg text-[11px] font-mono font-bold border outline-none ${
                mode === 'real'
                  ? 'bg-rose-950/60 border-rose-500/50 text-rose-200'
                  : 'bg-cyan-950/60 border-cyan-500/50 text-cyan-200'
              }`}
            >
              {modeAccounts.map((a) => (
                <option key={a._id} value={a._id} className="bg-slate-900 text-white">
                  {a.loginId} • {Number(a.balance || 0).toFixed(2)} {a.currency}
                </option>
              ))}
            </select>
          ) : (
            <span className="px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
              Aucun compte {mode === 'demo' ? 'Démo' : 'Réel'}
            </span>
          )}

          {/* Connection status */}
          <span
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold border ${
              selectedAccount
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-slate-800 border-slate-700 text-slate-400'
            }`}
          >
            {selectedAccount ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
            <span className="hidden md:inline">{selectedAccount ? 'Deriv Connecté' : 'Non connecté'}</span>
          </span>

          {/* Run / Emergency STOP */}
          {!isRunning ? (
            <button
              type="button"
              disabled={starting}
              onClick={() => initiateStart()}
              className={`h-8 px-3.5 rounded-lg text-xs font-extrabold text-white inline-flex items-center gap-1.5 shadow cursor-pointer disabled:opacity-50 ${
                mode === 'real' ? 'bg-rose-600 hover:bg-rose-500' : 'bg-emerald-600 hover:bg-emerald-500'
              }`}
            >
              {starting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
              <span>{mode === 'real' ? 'Lancer (RÉEL)' : 'Lancer (DÉMO)'}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={stopping}
              onClick={() => activeSession && handleStopSession(activeSession._id, true)}
              className="h-8 px-3.5 rounded-lg text-xs font-extrabold bg-rose-600 hover:bg-rose-500 text-white inline-flex items-center gap-1.5 shadow-lg shadow-rose-600/30 animate-pulse cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>EMERGENCY STOP</span>
            </button>
          )}
        </div>
      </div>

      {/* ── SECONDARY EDITOR ACTIONS BAR ───────────────────────────────────── */}
      {view === 'editor' && (
        <div className="shrink-0 bg-slate-900/80 border-b border-slate-800 px-3 py-1.5 flex items-center justify-between gap-2 overflow-x-auto">
          <div className="flex items-center gap-1 text-xs">
            <button type="button" onClick={handleNewBot} title="Nouveau robot" className="px-2 py-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white inline-flex items-center gap-1 cursor-pointer">
              <Plus className="w-3.5 h-3.5" /><span>Nouveau</span>
            </button>
            <button type="button" disabled={saving} onClick={handleSaveStrategy} title="Enregistrer" className="px-2 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 inline-flex items-center gap-1 font-bold cursor-pointer">
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Enregistrer{dirty ? ' *' : ''}</span>
            </button>

            <input ref={fileInputRef} type="file" accept=".xml" onChange={handleImportXmlFile} className="hidden" />
            <button type="button" onClick={() => fileInputRef.current?.click()} title="Importer XML Blockly / DBot" className="px-2 py-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white inline-flex items-center gap-1 cursor-pointer">
              <Upload className="w-3.5 h-3.5" /><span>Importer XML</span>
            </button>
            <button type="button" onClick={handleExportXml} title="Exporter XML Blockly" className="px-2 py-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white inline-flex items-center gap-1 cursor-pointer">
              <Download className="w-3.5 h-3.5" /><span>Exporter XML</span>
            </button>

            <span className="h-4 w-px bg-slate-700 mx-1" />

            <button type="button" onClick={() => canvasRef.current?.undo()} title="Annuler (Undo)" className="p-1.5 rounded hover:bg-slate-800 text-slate-300 cursor-pointer"><Undo2 className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => canvasRef.current?.redo()} title="Rétablir (Redo)" className="p-1.5 rounded hover:bg-slate-800 text-slate-300 cursor-pointer"><Redo2 className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => canvasRef.current?.zoomIn()} title="Zoom +" className="p-1.5 rounded hover:bg-slate-800 text-slate-300 cursor-pointer"><ZoomIn className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => canvasRef.current?.zoomOut()} title="Zoom -" className="p-1.5 rounded hover:bg-slate-800 text-slate-300 cursor-pointer"><ZoomOut className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => canvasRef.current?.center()} title="Centrer l'espace" className="p-1.5 rounded hover:bg-slate-800 text-slate-300 cursor-pointer"><Crosshair className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => canvasRef.current?.cleanUp()} title="Organiser automatiquement les blocs" className="px-2 py-1 rounded hover:bg-slate-800 text-slate-300 text-[11px] cursor-pointer">Organiser</button>
            <button type="button" onClick={toggleFullscreen} title="Plein écran" className="p-1.5 rounded hover:bg-slate-800 text-slate-300 cursor-pointer">
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0 text-[11px]">
            <span className="text-slate-400 font-mono hidden lg:inline">
              Actif: <strong className="text-cyan-300">{activeSymbol}</strong> ({supportedContracts.length || 'Tous'} contrats compatibles)
            </span>
            <button type="button" onClick={handleValidate} className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 font-bold inline-flex items-center gap-1 cursor-pointer">
              <CheckCircle2 className="w-3.5 h-3.5" /><span>Valider</span>
            </button>
            <button type="button" onClick={() => setView('backtest')} className="px-2.5 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 font-bold inline-flex items-center gap-1 cursor-pointer">
              <FlaskConical className="w-3.5 h-3.5" /><span>Simuler</span>
            </button>
          </div>
        </div>
      )}

      {/* ── TOAST / RISK WARNINGS BAR ──────────────────────────────────────── */}
      {(toastMsg || (validation && validation.warnings?.length > 0)) && (
        <div className="shrink-0 px-3 py-1.5 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          {toastMsg && (
            <div className={`inline-flex items-center gap-1.5 font-semibold ${
              toastMsg.type === 'success' ? 'text-emerald-400' : toastMsg.type === 'warn' ? 'text-amber-300' : 'text-rose-400'
            }`}>
              {toastMsg.type === 'success' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
              <span>{toastMsg.text}</span>
            </div>
          )}
          {validation?.warnings?.length ? (
            <div className="inline-flex items-center gap-1.5 text-amber-300 text-[11px]">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>{validation.warnings[0]}</span>
            </div>
          ) : null}
        </div>
      )}

      {/* ── MAIN BODY (EDITOR / DASHBOARD / BACKTEST) ──────────────────────── */}
      <div className="flex-1 min-h-0 relative overflow-hidden">
        {loadingInit ? (
          <div className="w-full h-full flex items-center justify-center">
            <Loader2 className="w-8 h-8 animate-spin text-cyan-400" />
          </div>
        ) : view === 'editor' ? (
          <BlocklyCanvas
            ref={canvasRef}
            initialJson={workspaceJson}
            initialXml={workspaceXml}
            supportedContracts={supportedContracts}
            onWorkspaceChange={(json, xml) => {
              setWorkspaceJson(json)
              setWorkspaceXml(xml)
              setDirty(true)
            }}
            onSymbolChange={(sym) => {
              setActiveSymbol(sym)
              fetchContractsForSymbol(sym)
            }}
          />
        ) : view === 'dashboard' ? (
          /* ── ROBOT MANAGEMENT DASHBOARD ── */
          <div className="h-full overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h2 className="text-base font-extrabold text-white">Mes Robots Deriv SmartTrader</h2>
                <p className="text-xs text-slate-400">Gérez vos stratégies indépendamment : chaque robot s'exécute dans un contexte isolé.</p>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={loadAll} className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer">
                  <RefreshCw className="w-3.5 h-3.5" /> Actualiser
                </button>
                <button type="button" onClick={handleNewBot} className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer">
                  <Plus className="w-3.5 h-3.5" /> Nouveau Robot
                </button>
              </div>
            </div>

            {strategies.length === 0 ? (
              <div className="p-12 rounded-2xl border border-dashed border-slate-800 text-center space-y-3">
                <Bot className="w-10 h-10 text-slate-600 mx-auto" />
                <div className="text-sm font-bold text-slate-300">Aucune stratégie enregistrée pour le moment</div>
                <p className="text-xs text-slate-500">Créez votre premier robot visuellement avec Google Blockly sans aucune programmation.</p>
                <button type="button" onClick={handleNewBot} className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-xs font-bold text-white cursor-pointer">
                  Ouvrir l'Éditeur Blockly
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {strategies.map((s) => {
                  const perf = s.performance?.[s.mode] || s.performance?.demo || s.performance?.real
                  const runningHere = Boolean(s.activeSession && s.activeSession.status === 'running')
                  return (
                    <div key={s._id} className="rounded-xl bg-slate-900 border border-slate-800 p-4 flex flex-col justify-between gap-3">
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="font-bold text-sm text-white truncate">{s.name}</h3>
                            <div className="text-[11px] font-mono text-slate-400">
                              {s.symbol} • {s.contractType} • Mise {s.stake} {s.currency}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                              s.mode === 'real' ? 'bg-rose-500/20 text-rose-300' : 'bg-cyan-500/20 text-cyan-300'
                            }`}>
                              {s.mode}
                            </span>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              runningHere ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'
                            }`}>
                              {runningHere ? 'EN COURS' : s.status}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2 p-2.5 rounded-lg bg-slate-950 text-center text-[11px]">
                          <div>
                            <div className="text-slate-500 text-[10px]">Trades</div>
                            <div className="font-mono font-bold text-white">{perf?.totalTrades || 0}</div>
                          </div>
                          <div>
                            <div className="text-slate-500 text-[10px]">Win Rate</div>
                            <div className="font-mono font-bold text-cyan-400">{perf?.winRate || 0}%</div>
                          </div>
                          <div>
                            <div className="text-slate-500 text-[10px]">Profit Net</div>
                            <div className={`font-mono font-bold ${(perf?.netProfit || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {(perf?.netProfit || 0) >= 0 ? '+' : ''}${Number(perf?.netProfit || 0).toFixed(2)}
                            </div>
                          </div>
                        </div>

                        <div className="text-[10px] text-slate-500 flex justify-between">
                          <span>Créé : {new Date(s.createdAt).toLocaleDateString()}</span>
                          <span>Modifié : {new Date(s.updatedAt).toLocaleDateString()}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 pt-2 border-t border-slate-800">
                        {runningHere && s.activeSession ? (
                          <button type="button" onClick={() => handleStopSession(s.activeSession!._id, true)} className="flex-1 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer">
                            <Square className="w-3 h-3 fill-current" /> Stop
                          </button>
                        ) : (
                          <button type="button" onClick={() => initiateStart(s._id)} className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer">
                            <Play className="w-3 h-3 fill-current" /> Démarrer
                          </button>
                        )}
                        <button type="button" onClick={() => handleOpenStrategy(s)} title="Éditer" className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"><Edit3 className="w-3.5 h-3.5" /></button>
                        <button type="button" onClick={() => handleDuplicateStrategy(s._id)} title="Dupliquer" className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"><Copy className="w-3.5 h-3.5" /></button>
                        <button type="button" onClick={() => handleDeleteStrategy(s._id, s.name)} title="Supprimer" className="p-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900 text-rose-300 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        ) : (
          /* ── HISTORICAL BACKTESTING & SIMULATION ── */
          <div className="h-full overflow-y-auto p-5 space-y-4">
            <div className="p-4 rounded-xl bg-indigo-950/40 border border-indigo-500/30 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 text-[10px] font-extrabold uppercase mb-1">
                  <FlaskConical className="w-3 h-3" /> Simulation Historique (Données Réelles Deriv)
                </div>
                <h2 className="text-base font-extrabold text-white">Backtest sur l'historique réel Deriv ({activeSymbol})</h2>
                <p className="text-xs text-slate-400">
                  Testez votre stratégie Blockly sur les ticks historiques réels de Deriv avant toute exécution Démo ou Réelle.
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-0.5">Ticks historiques</label>
                  <select value={btTicks} onChange={(e) => setBtTicks(Number(e.target.value))} className="h-8 px-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white">
                    <option value={200}>200 ticks</option>
                    <option value={500}>500 ticks</option>
                    <option value={1000}>1 000 ticks</option>
                    <option value={2000}>2 000 ticks</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-0.5">Solde simulé ($)</label>
                  <input type="number" min={10} value={btBalance} onChange={(e) => setBtBalance(Number(e.target.value))} className="h-8 w-24 px-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white" />
                </div>
                <button
                  type="button"
                  disabled={btRunning}
                  onClick={handleRunBacktest}
                  className="mt-4 h-8 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {btRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                  <span>Lancer Simulation</span>
                </button>
              </div>
            </div>

            {btReport && (
              <div className="space-y-4">
                <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span><strong>{btReport.dataSource}</strong> ({btReport.ticksAnalyzed} ticks) — {btReport.disclaimer}</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  {[
                    { l: 'Total Trades', v: btReport.summary.totalTrades, c: 'text-white' },
                    { l: 'Gagnés / Perdus', v: `${btReport.summary.winningTrades} / ${btReport.summary.losingTrades}`, c: 'text-cyan-300' },
                    { l: 'Win Rate', v: `${btReport.summary.winRate}%`, c: 'text-cyan-400' },
                    { l: 'Profit Net', v: `${btReport.summary.netProfit >= 0 ? '+' : ''}$${btReport.summary.netProfit.toFixed(2)}`, c: btReport.summary.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400' },
                    { l: 'Drawdown Max', v: `-$${btReport.summary.maxDrawdown.toFixed(2)}`, c: 'text-rose-400' },
                    { l: 'Séries W/L Max', v: `${btReport.summary.maxConsecutiveWins} / ${btReport.summary.maxConsecutiveLosses}`, c: 'text-amber-300' },
                  ].map((k) => (
                    <div key={k.l} className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                      <div className="text-[10px] text-slate-400">{k.l}</div>
                      <div className={`text-sm font-mono font-extrabold mt-0.5 ${k.c}`}>{k.v}</div>
                    </div>
                  ))}
                </div>

                <div className="rounded-xl bg-slate-900 border border-slate-800 overflow-hidden">
                  <div className="px-4 py-2 border-b border-slate-800 text-xs font-bold text-slate-300 flex justify-between">
                    <span>Historique Trade par Trade (Simulation)</span>
                    <span className="text-slate-500">{btReport.stopReason}</span>
                  </div>
                  <div className="max-h-72 overflow-y-auto">
                    <table className="w-full text-xs font-mono">
                      <thead className="bg-slate-950 text-slate-400 text-[10px] uppercase">
                        <tr>
                          <th className="py-2 px-3 text-left">#</th>
                          <th className="py-2 px-3 text-left">Contrat</th>
                          <th className="py-2 px-3 text-right">Mise</th>
                          <th className="py-2 px-3 text-right">Entrée → Sortie</th>
                          <th className="py-2 px-3 text-right">Profit</th>
                          <th className="py-2 px-3 text-right">Solde</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {btReport.trades.slice(0, 150).map((t) => (
                          <tr key={t.index}>
                            <td className="py-1.5 px-3 text-slate-400">{t.index}</td>
                            <td className="py-1.5 px-3 text-cyan-300 font-bold">{t.contractType}</td>
                            <td className="py-1.5 px-3 text-right">${t.stake.toFixed(2)}</td>
                            <td className="py-1.5 px-3 text-right text-slate-300">{t.entrySpot} → {t.exitSpot}</td>
                            <td className={`py-1.5 px-3 text-right font-bold ${t.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {t.profit >= 0 ? '+' : ''}${t.profit.toFixed(2)}
                            </td>
                            <td className="py-1.5 px-3 text-right text-white">${t.balanceAfter.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── D. BOTTOM PANEL (ACTIVITY, TRANSACTIONS, LOGS, STATS, ERRORS) ──── */}
      <div className="shrink-0 bg-slate-900 border-t border-slate-800">
        <div className="px-3 py-1.5 flex items-center justify-between gap-2 border-b border-slate-800/80">
          <div className="flex items-center gap-1 text-[11px] font-bold overflow-x-auto">
            {[
              { id: 'activity', label: 'Activité & Statut', icon: Activity },
              { id: 'transactions', label: `Transactions (${transactions.length})`, icon: History },
              { id: 'logs', label: `Logs (${logs.length})`, icon: Terminal },
              { id: 'stats', label: 'Statistiques', icon: BarChart3 },
              { id: 'errors', label: `Erreurs (${validation?.errors?.length || 0})`, icon: AlertTriangle },
            ].map((tb) => (
              <button
                key={tb.id}
                type="button"
                onClick={() => { setBottomTab(tb.id as any); setBottomOpen(true) }}
                className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                  bottomTab === tb.id && bottomOpen ? 'bg-slate-800 text-cyan-300' : 'text-slate-400 hover:text-white'
                }`}
              >
                <tb.icon className="w-3.5 h-3.5" />
                <span>{tb.label}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setBottomOpen((v) => !v)}
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
          >
            {bottomOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        </div>

        {bottomOpen && (
          <div className="h-44 overflow-y-auto p-3 text-xs bg-slate-950">
            {bottomTab === 'activity' && (
              activeSession ? (
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className={`w-2.5 h-2.5 rounded-full ${activeSession.status === 'running' ? 'bg-emerald-500 animate-pulse' : 'bg-slate-500'}`} />
                      <span className="font-bold text-white">{activeSession.strategyName}</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${activeSession.mode === 'real' ? 'bg-rose-500/20 text-rose-300' : 'bg-cyan-500/20 text-cyan-300'}`}>
                        {activeSession.mode}
                      </span>
                      <span className="text-slate-400 font-mono">{activeSession.loginId} • {activeSession.symbol}</span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Statut : <strong className="text-white uppercase">{activeSession.status}</strong>
                      {activeSession.stopReason ? ` — ${activeSession.stopReason}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-4 font-mono">
                    <div>
                      <div className="text-[10px] text-slate-500">Solde Live</div>
                      <div className="font-bold text-white">{Number(activeSession.currentBalance || 0).toFixed(2)} {activeSession.currency}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Profit Net</div>
                      <div className={`font-bold ${(activeSession.stats?.netProfit || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {(activeSession.stats?.netProfit || 0) >= 0 ? '+' : ''}${Number(activeSession.stats?.netProfit || 0).toFixed(2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Contrat Ouvert</div>
                      <div className="font-bold text-cyan-300">
                        {activeSession.openContract
                          ? `#${activeSession.openContract.contractId.slice(-6)} (${activeSession.openContract.profit >= 0 ? '+' : ''}$${Number(activeSession.openContract.profit || 0).toFixed(2)})`
                          : 'Aucun'}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-slate-500 text-center py-8">
                  Aucune session active. Construisez votre stratégie dans l'éditeur puis cliquez sur <strong>Simuler</strong> ou <strong>Lancer</strong>.
                </div>
              )
            )}

            {bottomTab === 'transactions' && (
              transactions.length === 0 ? (
                <div className="text-slate-500 text-center py-8">Aucune transaction enregistrée pour cette session.</div>
              ) : (
                <table className="w-full font-mono text-[11px]">
                  <thead className="text-slate-400 border-b border-slate-800 text-left">
                    <tr>
                      <th className="py-1 pr-2">Contrat</th>
                      <th className="py-1 pr-2">Symbole</th>
                      <th className="py-1 pr-2">Type</th>
                      <th className="py-1 pr-2">Mise</th>
                      <th className="py-1 pr-2">Profit/Perte</th>
                      <th className="py-1">Statut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-900">
                    {transactions.map((t) => (
                      <tr key={t._id}>
                        <td className="py-1 pr-2 text-slate-400">#{String(t.contractId).slice(-7)}</td>
                        <td className="py-1 pr-2 text-white font-bold">{t.symbol}</td>
                        <td className="py-1 pr-2 text-cyan-300">{t.contractType}</td>
                        <td className="py-1 pr-2">${Number(t.buyPrice || 0).toFixed(2)}</td>
                        <td className={`py-1 pr-2 font-bold ${Number(t.profit || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {t.status === 'open' ? 'EN COURS' : `${Number(t.profit || 0) >= 0 ? '+' : ''}$${Number(t.profit || 0).toFixed(2)}`}
                        </td>
                        <td className="py-1 uppercase text-slate-300">{t.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
            )}

            {bottomTab === 'logs' && (
              logs.length === 0 ? (
                <div className="text-slate-500 text-center py-8">Les journaux d'exécution apparaîtront ici dès le lancement du robot.</div>
              ) : (
                <div className="space-y-1 font-mono text-[11px]">
                  {logs.map((l, idx) => (
                    <div key={l._id || idx} className="flex items-start gap-2">
                      <span className="text-slate-500 shrink-0">{new Date(l.ts).toLocaleTimeString()}</span>
                      <span className={`uppercase font-bold shrink-0 ${
                        l.level === 'error' ? 'text-rose-400' : l.level === 'warn' ? 'text-amber-300' : l.level === 'trade' ? 'text-emerald-400' : 'text-cyan-400'
                      }`}>[{l.level}]</span>
                      <span className="text-slate-200">{l.message}</span>
                    </div>
                  ))}
                </div>
              )
            )}

            {bottomTab === 'stats' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
                {[
                  { l: 'Trades', v: activeSession?.stats?.totalTrades || 0 },
                  { l: 'Gagnés / Perdus', v: `${activeSession?.stats?.wins || 0} / ${activeSession?.stats?.losses || 0}` },
                  { l: 'Win Rate', v: `${activeSession?.stats?.winRate || 0}%` },
                  { l: 'Profit Net', v: `${(activeSession?.stats?.netProfit || 0) >= 0 ? '+' : ''}$${Number(activeSession?.stats?.netProfit || 0).toFixed(2)}` },
                  { l: 'Gains Totaux', v: `+$${Number(activeSession?.stats?.totalProfit || 0).toFixed(2)}` },
                  { l: 'Pertes Totales', v: `-$${Number(activeSession?.stats?.totalLoss || 0).toFixed(2)}` },
                  { l: 'Mise Courante', v: `$${Number(activeSession?.stats?.currentStake || 0).toFixed(2)}` },
                  { l: 'Drawdown Max', v: `-$${Number(activeSession?.stats?.maxDrawdown || 0).toFixed(2)}` },
                ].map((s) => (
                  <div key={s.l} className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                    <div className="text-[10px] text-slate-400">{s.l}</div>
                    <div className="text-sm font-bold text-white mt-0.5">{s.v}</div>
                  </div>
                ))}
              </div>
            )}

            {bottomTab === 'errors' && (
              <div className="space-y-2">
                {(!validation?.errors?.length && !activeSession?.lastError) ? (
                  <div className="text-emerald-400 flex items-center gap-1.5 py-6 justify-center">
                    <CheckCircle2 className="w-4 h-4" /> Aucune erreur détectée.
                  </div>
                ) : (
                  <>
                    {(validation?.errors || []).map((err, i) => (
                      <div key={i} className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-rose-200 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
                        <span>{err}</span>
                      </div>
                    ))}
                    {activeSession?.lastError && (
                      <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-rose-200">
                        Erreur runtime : {activeSession.lastError}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── REAL MODE EXPLICIT RISK CONFIRMATION MODAL ─────────────────────── */}
      {realModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-rose-500/50 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-400">
                <ShieldAlert className="w-5 h-5" />
                <h3 className="font-extrabold text-sm uppercase">Confirmation Trading RÉEL (Argent Réel)</h3>
              </div>
              <button type="button" onClick={() => setRealModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer"><X className="w-4 h-4" /></button>
            </div>

            <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/30 text-xs text-rose-200 space-y-1.5">
              <p>Vous êtes sur le point d'exécuter un robot automatisé sur votre <strong>compte Deriv RÉEL</strong> :</p>
              <div className="font-mono text-white">
                Compte : <strong>{selectedAccount?.loginId}</strong> | Solde : <strong>{Number(selectedAccount?.balance || 0).toFixed(2)} {selectedAccount?.currency}</strong>
              </div>
              <p className="text-[11px] text-rose-300">
                Le trading de contrats Deriv SmartTrader comporte un risque élevé de perte en capital. Vous pouvez arrêter le robot à tout moment via le bouton <strong>EMERGENCY STOP</strong>.
              </p>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={realRiskAccepted}
                onChange={(e) => setRealRiskAccepted(e.target.checked)}
                className="mt-0.5 accent-rose-600"
              />
              <span>
                J'ai vérifié ma stratégie, mes limites de risque et j'autorise explicitement Royalbot à exécuter des ordres sur mon compte Deriv RÉEL.
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setRealModalOpen(false)} className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer">
                Annuler
              </button>
              <button
                type="button"
                disabled={!realRiskAccepted || starting || !pendingStartStrategyId}
                onClick={() => pendingStartStrategyId && executeStart(pendingStartStrategyId, true)}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-xs font-extrabold text-white cursor-pointer"
              >
                {starting ? 'Démarrage...' : 'Autoriser & Lancer en RÉEL'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
