import React, { useState, useEffect, useRef, useCallback } from 'react'
import {
  Play, Square, RefreshCw, FolderOpen, Save, Download, Undo, Redo,
  ZoomIn, ZoomOut, Plus, Trash2, UploadCloud, CheckCircle2,
  Copy, Check, FileCode, Eye, EyeOff, GitFork, Lock,
  ChevronLeft, Bot, Cloud, Crosshair, Maximize2, FoldVertical,
  Bell, Volume2, VolumeX, Monitor, Wifi, Sparkles, X, Settings
} from 'lucide-react'
import { adminDerivAPI, derivAPI } from '../../lib/api'
import useStore from '../../store/useStore'
import { BotCreateWizard, BotSettingsModal } from './BotCreateWizard'
import InteractiveBlockWorkspace from './builder/InteractiveBlockWorkspace'
import {
  createDefaultWorkspaceAst,
  extractPrimarySettingsFromAst,
  astToXml,
} from './builder/blockDefinitions'
import { BotBlockInterpreter } from './builder/BotBlockInterpreter'

function getInitialAstFromBot(bot) {
  if (bot?.parsedLogic?.workspaceAst && bot.parsedLogic.workspaceAst.tradeDef) {
    return bot.parsedLogic.workspaceAst
  }
  const ds = bot?.defaultSettings || {}
  return createDefaultWorkspaceAst({
    symbol: bot?.symbols?.[0] || 'R_10',
    contractType: bot?.contractType || 'CALL',
    initialStake: ds.initialStake ?? 1,
    takeProfit: ds.takeProfit ?? 5,
    stopLoss: ds.stopLoss ?? 25,
    duration: ds.duration ?? 5,
    durationUnit: ds.durationUnit || 't',
    barrier: ds.barrier,
    martingaleMultiplier: ds.martingaleMultiplier ?? 2.2,
    martiStart: ds.martiStart ?? 1,
    maxMartingaleSteps: ds.maxMartingaleSteps ?? 5,
    compoundLevel: ds.smartRisk?.compoundLevel ?? 0,
    martingaleSplit: ds.smartRisk?.martingaleSplit ?? 1,
    resetOnMaxLevel: ds.smartRisk?.resetOnMaxLevel ?? true,
    stopLossGuard: ds.smartRisk?.stopLossGuard ?? false,
  })
}

export default function BotBuilder({ initialBot, onBotPublished }) {
  const user = useStore((s) => s.user)
  const isOwnerEmail = String(user?.email || '').toLowerCase().trim() === 'valdeslando15@gmail.com'
  const isAdmin = isOwnerEmail || user?.role === 'admin' || user?.role === 'super_admin'

  // Screen: 'lobby' | 'wizard' | 'workspace'
  const [screen, setScreen] = useState(initialBot ? 'workspace' : 'lobby')
  const [workspaceTab, setWorkspaceTab] = useState('builder') // 'builder' | 'monitor' | 'stats'

  const [savedBots, setSavedBots] = useState([])
  const [loadingBots, setLoadingBots] = useState(false)

  // Metadata
  const [currentBotId, setCurrentBotId] = useState(initialBot?._id || null)
  const [botOwnerId, setBotOwnerId] = useState(initialBot?.createdBy || null)
  const [botIsReadOnly, setBotIsReadOnly] = useState(Boolean(initialBot?.isReadOnly && !isAdmin))
  const [botName, setBotName] = useState(initialBot?.name || 'Rise/Fall Scalper')
  const [botDescription, setBotDescription] = useState(initialBot?.description || '')
  const [botVisibility, setBotVisibility] = useState(initialBot?.visibility === 'private' ? 'private' : 'template')
  const [syncStatus, setSyncStatus] = useState('saved')
  const [hasNewBadge, setHasNewBadge] = useState(true)

  const canEdit = !botIsReadOnly && (!botOwnerId || isAdmin || (user?._id && String(botOwnerId) === String(user._id)))

  // Interactive Blockly AST
  const [ast, setAst] = useState(() => getInitialAstFromBot(initialBot))
  const historyRef = useRef([getInitialAstFromBot(initialBot)])
  const historyIdxRef = useRef(0)

  // UI workspace controls
  const [toolboxOpen, setToolboxOpen] = useState(true)
  const [searchBlock, setSearchBlock] = useState('')
  const [zoomLevel, setZoomLevel] = useState(100)
  const [collapsedBlocks, setCollapsedBlocks] = useState(false)
  const [showCodeModal, setShowCodeModal] = useState(false)
  const [showSettingsModal, setShowSettingsModal] = useState(false)
  const [codeCopied, setCodeCopied] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [clockTime, setClockTime] = useState(() => new Date().toTimeString().slice(0, 8))
  const fileInputRef = useRef(null)

  // Admin catalog modal
  const [showPublishModal, setShowPublishModal] = useState(false)
  const [publishPlanTier, setPublishPlanTier] = useState('all')
  const [publishWinRate, setPublishWinRate] = useState('78-85%')
  const [publishing, setPublishing] = useState(false)
  const [publishFeedback, setPublishFeedback] = useState('')

  // Execution State
  const [demoAccounts, setDemoAccounts] = useState([])
  const [selectedDemoId, setSelectedDemoId] = useState('')
  const [isRunning, setIsRunning] = useState(false)
  const runningRef = useRef(false)
  const [simBalance, setSimBalance] = useState(9913.16)
  const [lastNotifyBanner, setLastNotifyBanner] = useState(null)
  const [transactions, setTransactions] = useState([])
  const [journal, setJournal] = useState([
    { time: new Date().toTimeString().slice(0, 8), msg: 'Bot Builder Studio prêt (blocs interactifs & interpréteur AST actifs).', type: 'info' },
  ])
  const [simStats, setSimStats] = useState({
    runs: 0,
    wins: 0,
    losses: 0,
    totalStake: 0,
    totalPayout: 0,
    profit: 0,
    currentStake: 1,
    martingaleLevel: 0,
    consecutiveLosses: 0,
    consecutiveWins: 0,
    statusText: 'Bot is not running',
  })

  useEffect(() => {
    const t = setInterval(() => setClockTime(new Date().toTimeString().slice(0, 8)), 1000)
    return () => clearInterval(t)
  }, [])

  const addJournal = useCallback((msg, type = 'info') => {
    const time = new Date().toTimeString().slice(0, 8)
    setJournal((prev) => [{ time, msg, type }, ...prev.slice(0, 89)])
  }, [])

  const loadBuilderData = useCallback(async () => {
    setLoadingBots(true)
    try {
      const [botsRes, accRes] = await Promise.all([
        derivAPI.getBots().catch(() => null),
        derivAPI.getAccounts().catch(() => null),
      ])
      if (botsRes?.data?.bots) setSavedBots(botsRes.data.bots)
      if (accRes?.data?.accounts) {
        const list = accRes.data.accounts
        setDemoAccounts(list)
        const demo = list.find((a) => a.isDemo) || list[0]
        if (demo && !selectedDemoId) setSelectedDemoId(demo._id)
      }
    } finally {
      setLoadingBots(false)
    }
  }, [selectedDemoId])

  useEffect(() => {
    loadBuilderData()
  }, [loadBuilderData])

  const handleAstChange = useCallback((nextAst) => {
    setAst(nextAst)
    setSyncStatus('dirty')
    const idx = historyIdxRef.current
    const sliced = historyRef.current.slice(0, idx + 1)
    sliced.push(nextAst)
    if (sliced.length > 30) sliced.shift()
    historyRef.current = sliced
    historyIdxRef.current = sliced.length - 1
  }, [])

  const hydrateFromBot = useCallback((bot, asNewDraft = false) => {
    if (!bot) return
    const ownerId = bot.createdBy || null
    const readOnly = Boolean(bot.isReadOnly && !isAdmin && (!ownerId || !user?._id || String(ownerId) !== String(user._id)))
    const loadedAst = getInitialAstFromBot(bot)

    setCurrentBotId(asNewDraft ? null : bot._id || null)
    setBotOwnerId(asNewDraft ? user?._id || null : ownerId)
    setBotIsReadOnly(asNewDraft ? false : readOnly)
    setBotName(bot.name || 'New Bot')
    setBotDescription(bot.description || '')
    setBotVisibility(bot.visibility === 'private' ? 'private' : 'template')
    setAst(loadedAst)
    historyRef.current = [loadedAst]
    historyIdxRef.current = 0
    setSyncStatus('saved')
    setWorkspaceTab('builder')
    setScreen('workspace')
  }, [isAdmin, user?._id])

  useEffect(() => {
    if (initialBot) hydrateFromBot(initialBot)
  }, [initialBot, hydrateFromBot])

  const buildPayload = (overrides = {}) => {
    const primary = extractPrimarySettingsFromAst(ast)
    const cleanName = overrides.name ?? botName
    const vis = overrides.visibility ?? botVisibility
    return {
      name: cleanName,
      description: overrides.description ?? botDescription,
      visibility: vis,
      contractType: primary.contractType || 'CALL',
      symbols: [ast.tradeDef?.symbol || 'R_10'],
      fileType: 'xml',
      fileName: `${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.xml`,
      fileContent: astToXml(ast),
      defaultSettings: {
        initialStake: primary.initialStake,
        maxStake: Math.max((primary.initialStake || 1) * 40, 50),
        takeProfit: primary.takeProfit,
        stopLoss: primary.stopLoss,
        duration: primary.duration,
        durationUnit: primary.durationUnit,
        barrier: primary.barrier,
        martingaleEnabled: primary.martingaleEnabled,
        martingaleMultiplier: primary.martingaleMultiplier,
        martiStart: primary.martiStart,
        maxMartingaleSteps: primary.maxMartingaleSteps,
      },
      parsedLogic: {
        workspaceAst: ast,
      },
    }
  }

  const handleSaveBot = async (overrideMeta = null) => {
    if (!canEdit) {
      addJournal('Lecture seule : ce template appartient à un autre utilisateur et ne peut pas être modifié.', 'error')
      return
    }
    setSyncStatus('saving')
    try {
      const payload = buildPayload(overrideMeta || {})
      const res = currentBotId
        ? await derivAPI.updateBuilderBot(currentBotId, payload)
        : await derivAPI.createBuilderBot(payload)
      const saved = res?.data?.bot
      if (saved?._id) {
        setCurrentBotId(saved._id)
        setBotOwnerId(saved.createdBy || user?._id || null)
        setHasNewBadge(false)
      }
      setSyncStatus('saved')
      addJournal(`Robot "${payload.name}" enregistré (${payload.visibility === 'private' ? 'Privé' : 'Template'}).`, 'success')
      loadBuilderData()
      if (onBotPublished) onBotPublished()
    } catch (err) {
      setSyncStatus('error')
      addJournal(err.response?.data?.error || err.message || 'Erreur lors de la sauvegarde.', 'error')
    }
  }

  const handleWizardComplete = async ({ name, description, visibility }) => {
    const freshAst = createDefaultWorkspaceAst({ symbol: 'R_10', contractType: 'CALL' })
    const draft = {
      name,
      description,
      visibility,
      symbols: ['R_10'],
      contractType: 'CALL',
      parsedLogic: { workspaceAst: freshAst },
    }
    hydrateFromBot(draft, true)
    setHasNewBadge(true)

    if (localStorage.getItem('token')) {
      try {
        setSyncStatus('saving')
        const res = await derivAPI.createBuilderBot({
          ...draft,
          fileType: 'xml',
          fileContent: astToXml(freshAst),
        })
        if (res?.data?.bot?._id) {
          setCurrentBotId(res.data.bot._id)
          setBotOwnerId(res.data.bot.createdBy || user?._id || null)
          setSyncStatus('saved')
          loadBuilderData()
          if (onBotPublished) onBotPublished()
        }
      } catch (_) {
        setSyncStatus('dirty')
      }
    }
    addJournal(`Nouveau robot "${name}" créé (${visibility === 'private' ? 'Privé' : 'Template'}).`, 'success')
  }

  // Import XML/JSON into AST
  const handleFileSelect = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (ev) => {
      const text = ev.target?.result
      if (typeof text !== 'string') return
      const symMatch = text.match(/<field\s+name=["']SYMBOL_LIST["']>([^<]+)<\/field>/i)
      const ctMatch = text.match(/<field\s+name=["']PURCHASE_LIST["']>([^<]+)<\/field>/i) || text.match(/<field\s+name=["']TRADETYPE_LIST["']>([^<]+)<\/field>/i)
      const imported = createDefaultWorkspaceAst({
        symbol: symMatch ? symMatch[1].trim() : ast.tradeDef?.symbol || 'R_10',
        contractType: ctMatch && ctMatch[1] !== 'Both' ? ctMatch[1].trim() : 'CALL',
      })
      handleAstChange(imported)
      addJournal(`Fichier importé dans les blocs : ${file.name}`, 'success')
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  const handleDownloadXml = () => {
    const xml = astToXml(ast)
    const blob = new Blob([xml], { type: 'text/xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${(botName || 'royalbot').replace(/[^a-z0-9]/gi, '_')}.xml`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  // Real AST Execution Loop (walks connected blocks in Order: RunOnce -> TradeOptions -> BeforePurchase -> DuringPurchase -> AfterPurchase)
  const runAstExecutionLoop = async () => {
    runningRef.current = true
    setIsRunning(true)

    const interpreter = new BotBlockInterpreter(ast, {
      accountBalance: selectedAcc ? Number(selectedAcc.balance || 0) : simBalance,
      onLog: (msg, type) => addJournal(msg, type || 'info'),
      onNotify: (note) => setLastNotifyBanner(note),
    })

    await interpreter.runOnceAtStart()
    const symbol = ast.tradeDef?.symbol || 'R_10'
    let tickStream = [1000.12, 1000.18, 1000.14, 1000.21, 1000.29]

    let cycleCount = 0
    while (runningRef.current && cycleCount < 500) {
      cycleCount += 1

      // 1. Update ticks (live Deriv ticks if account connected, else simulated market ticks)
      if (selectedDemoId) {
        try {
          const tickRes = await derivAPI.getTicks(symbol)
          if (Array.isArray(tickRes?.data?.history?.prices) && tickRes.data.history.prices.length > 0) {
            tickStream = tickRes.data.history.prices.map(Number)
          }
        } catch (_) {}
      } else {
        const last = tickStream[tickStream.length - 1]
        const nextTick = +(last + (Math.random() - 0.49) * 0.65).toFixed(3)
        tickStream = [...tickStream.slice(-49), nextTick]
      }

      // 2. Evaluate (1) Define Trade Options
      const opts = await interpreter.evalTradeOptions(tickStream)

      // 3. Evaluate (2) Watch and purchase your contract
      let proposalQuote = { payout: +(opts.stake * 1.95).toFixed(2), askPrice: opts.stake }
      const beforeRes = await interpreter.evalBeforePurchase(tickStream, proposalQuote)

      if (!runningRef.current) break

      if (beforeRes.restartOptions) {
        addJournal('Restart trade options demandé par bloc (2).', 'info')
        await new Promise((r) => setTimeout(r, 700))
        continue
      }

      if (!beforeRes.contractType) {
        // Condition in Before Purchase wasn't true on this tick -> wait next tick
        await new Promise((r) => setTimeout(r, 1100))
        continue
      }

      // Virtual Hook check before real trade
      const vh = interpreter.virtualHook
      if (vh.enabled && vh.virtualLossStreak < vh.trigger) {
        const vWin = Math.random() < 0.45
        if (vh.startWhen === 'loss') {
          vh.virtualLossStreak = vWin ? 0 : vh.virtualLossStreak + 1
        } else {
          vh.virtualLossStreak = vWin ? vh.virtualLossStreak + 1 : 0
        }
        addJournal(`Virtual Hook [${vh.virtualLossStreak}/${vh.trigger}] (${symbol} ${beforeRes.contractType})`, 'info')
        await new Promise((r) => setTimeout(r, 900))
        continue
      }
      if (vh.enabled) vh.virtualLossStreak = 0

      // 4. Execute Contract (real Deriv account if connected, otherwise local AST simulation)
      let contractResult = null
      const stakeUsed = Math.max(0.35, Number(opts.stake || 1))

      if (selectedDemoId) {
        try {
          const buyRes = await derivAPI.manualTrade({
            accountId: selectedDemoId,
            symbol,
            contractType: beforeRes.contractType,
            amount: stakeUsed,
            duration: opts.duration || 5,
            durationUnit: opts.durationUnit || 't',
            barrier: opts.barrier,
          })
          const contractId = buyRes?.data?.trade?.contractId || buyRes?.data?.buyRes?.contract_id
          if (contractId) {
            await interpreter.evalDuringPurchase(tickStream, { sellAvailable: true, unrealizedPl: 0 })
            // Poll settlement
            for (let p = 0; p < 15 && runningRef.current; p++) {
              await new Promise((r) => setTimeout(r, 1500))
              const stRes = await derivAPI.getContractStatus(contractId).catch(() => null)
              const tradeRow = stRes?.data?.trade
              if (tradeRow && (tradeRow.status === 'won' || tradeRow.status === 'lost')) {
                const prof = Number(tradeRow.profit || 0)
                contractResult = {
                  id: contractId,
                  contractId,
                  contractType: beforeRes.contractType,
                  stake: stakeUsed,
                  payout: prof > 0 ? +(stakeUsed + prof).toFixed(2) : 0,
                  profit: prof,
                  isWin: tradeRow.status === 'won',
                  entry: tickStream[tickStream.length - 1],
                  exit: stRes?.data?.status?.exit_tick || '-',
                }
                break
              }
            }
          }
        } catch (err) {
          addJournal(`Erreur API Deriv (${err.response?.data?.error || err.message}), bascule en simulation.`, 'error')
        }
      }

      if (!contractResult) {
        // Evaluate During Purchase mid-contract
        const midTick = +(tickStream[tickStream.length - 1] + (Math.random() - 0.5) * 0.5).toFixed(3)
        tickStream = [...tickStream.slice(-49), midTick]
        const unrealized = +((Math.random() - 0.45) * stakeUsed * 0.5).toFixed(2)
        const duringRes = await interpreter.evalDuringPurchase(tickStream, {
          sellAvailable: true,
          unrealizedPl: unrealized,
          accuPayout: +(stakeUsed * 1.15).toFixed(2),
          accuMultiple: 1.15,
          accuTicks: 2,
          distHigh: 0.42,
          distLow: 0.38,
          barrierWidth: 0.8,
        })

        await new Promise((r) => setTimeout(r, 1100))
        if (!runningRef.current) break

        const entryTick = tickStream[tickStream.length - 1]
        const exitTick = +(entryTick + (Math.random() - 0.48) * 0.8).toFixed(3)
        tickStream = [...tickStream.slice(-49), exitTick]

        const cType = beforeRes.contractType
        let isWin
        if (duringRes.sellAtMarket) {
          isWin = unrealized > 0
        } else if (cType === 'CALL' || cType === 'HIGHER' || cType === 'RUNHIGH') {
          isWin = exitTick > entryTick
        } else if (cType === 'PUT' || cType === 'LOWER' || cType === 'RUNLOW') {
          isWin = exitTick < entryTick
        } else {
          const lastDig = parseInt(exitTick.toFixed(3).replace('.', '').slice(-1), 10) || 0
          if (cType === 'DIGITEVEN') isWin = lastDig % 2 === 0
          else if (cType === 'DIGITODD') isWin = lastDig % 2 === 1
          else if (cType === 'DIGITOVER') isWin = lastDig > Number(opts.barrier ?? 2)
          else if (cType === 'DIGITUNDER') isWin = lastDig < Number(opts.barrier ?? 7)
          else if (cType === 'DIGITDIFF') isWin = lastDig !== Number(opts.barrier ?? 5)
          else if (cType === 'DIGITMATCH') isWin = lastDig === Number(opts.barrier ?? 5)
          else isWin = Math.random() < 0.55
        }

        const payoutRatio = cType === 'DIGITOVER' || cType === 'DIGITUNDER' ? 0.42 : cType === 'DIGITDIFF' ? 0.1 : 0.95
        const profit = duringRes.sellAtMarket
          ? unrealized
          : isWin
          ? +(stakeUsed * payoutRatio).toFixed(2)
          : -stakeUsed

        contractResult = {
          id: `sim_${Date.now()}`,
          contractId: `SIM-${Date.now().toString().slice(-6)}`,
          contractType: cType,
          stake: stakeUsed,
          payout: profit > 0 ? +(stakeUsed + profit).toFixed(2) : 0,
          profit,
          isWin: profit > 0,
          entry: entryTick,
          exit: exitTick,
        }
        setSimBalance((b) => +(b + profit).toFixed(2))
      }

      // Log transaction & stats
      setTransactions((prev) => [
        {
          id: contractResult.id,
          time: new Date().toTimeString().slice(0, 8),
          type: contractResult.contractType,
          market: symbol,
          stake: contractResult.stake,
          profit: contractResult.profit,
          entry: contractResult.entry,
          exit: contractResult.exit,
        },
        ...prev.slice(0, 49),
      ])

      addJournal(
        `#${cycleCount} ${symbol} (${contractResult.contractType}) $${contractResult.stake.toFixed(2)} → ${contractResult.isWin ? `+$${contractResult.profit.toFixed(2)} WIN` : `-$${Math.abs(contractResult.profit).toFixed(2)} LOSS`}`,
        contractResult.isWin ? 'success' : 'error'
      )

      // 5. Evaluate (4) After Purchase
      const afterRes = await interpreter.evalAfterPurchase(contractResult, tickStream)
      const firstSr = Object.values(interpreter.smartRiskInstances)[0]

      setSimStats((prev) => ({
        runs: prev.runs + 1,
        wins: prev.wins + (contractResult.isWin ? 1 : 0),
        losses: prev.losses + (contractResult.isWin ? 0 : 1),
        totalStake: +(prev.totalStake + contractResult.stake).toFixed(2),
        totalPayout: +(prev.totalPayout + contractResult.payout).toFixed(2),
        profit: +(prev.profit + contractResult.profit).toFixed(2),
        currentStake: firstSr?.currentStake ?? opts.stake,
        martingaleLevel: firstSr?.martingaleLevel ?? 0,
        consecutiveLosses: firstSr?.consecutiveLosses ?? 0,
        consecutiveWins: firstSr?.consecutiveWins ?? 0,
        statusText: afterRes.tradeAgain ? `Running (${symbol})` : 'Bot Stopped',
      }))

      if (!afterRes.tradeAgain) {
        addJournal('Condition "Trade Again" non atteinte — arrêt du robot.', 'info')
        break
      }

      await new Promise((r) => setTimeout(r, 800))
    }

    runningRef.current = false
    setIsRunning(false)
  }

  const handleStartStop = () => {
    if (isRunning) {
      runningRef.current = false
      setIsRunning(false)
      addJournal('Robot arrêté par l\'utilisateur.', 'info')
      return
    }
    setTransactions([])
    setSimStats({
      runs: 0, wins: 0, losses: 0, totalStake: 0, totalPayout: 0, profit: 0,
      currentStake: extractPrimarySettingsFromAst(ast).initialStake || 1,
      martingaleLevel: 0, consecutiveLosses: 0, consecutiveWins: 0, statusText: 'Starting...',
    })
    runAstExecutionLoop()
  }

  const handleAdminPublish = async () => {
    setPublishing(true)
    setPublishFeedback('')
    try {
      const payload = buildPayload({ visibility: 'template' })
      payload.tier = publishPlanTier
      payload.winRate = publishWinRate
      if (currentBotId) {
        await adminDerivAPI.updateBot(currentBotId, payload)
      } else {
        const slug = `${botName}-${Date.now().toString().slice(-4)}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
        await adminDerivAPI.createBot({ ...payload, slug })
      }
      setPublishFeedback('Robot publié dans le catalogue Deriv !')
      loadBuilderData()
      if (onBotPublished) onBotPublished()
      setTimeout(() => setShowPublishModal(false), 1800)
    } catch (err) {
      setPublishFeedback(err.response?.data?.error || err.message)
    } finally {
      setPublishing(false)
    }
  }

  const selectedAcc = demoAccounts.find((a) => a._id === selectedDemoId)
  const displayBalance = selectedAcc
    ? Number(selectedAcc.balance || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : simBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

  if (screen === 'wizard') {
    return (
      <BotCreateWizard
        onCancel={() => setScreen(currentBotId ? 'workspace' : 'lobby')}
        onComplete={handleWizardComplete}
      />
    )
  }

  if (screen === 'lobby') {
    const builderBots = savedBots.filter((b) => !b.isSystem || b.strategyType === 'bot_builder_custom' || b.createdBy)
    const myBots = builderBots.filter((b) => b.isOwner || (user?._id && b.createdBy && String(b.createdBy) === String(user._id)))
    const templateBots = builderBots.filter((b) => b.visibility === 'template' && !myBots.some((m) => String(m._id) === String(b._id)))

    return (
      <div className="rounded-2xl bg-[#f4f6f8] text-slate-900 border border-slate-200 shadow-xl overflow-hidden min-h-[640px] flex flex-col">
        <div className="bg-white border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-700 flex items-center justify-center">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">Bot Builder Studio</h2>
              <p className="text-xs text-slate-500">Assemblez et connectez vos blocs visuels pour créer votre logique de robot.</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <input ref={fileInputRef} type="file" accept=".xml,.json" onChange={handleFileSelect} className="hidden" />
            <button
              type="button"
              onClick={() => {
                setScreen('workspace')
                fileInputRef.current?.click()
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Import XML</span>
            </button>

            <button
              type="button"
              onClick={() => setScreen('wizard')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1ea463] hover:bg-[#198f55] text-white text-xs font-bold shadow-sm transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create Bot</span>
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6 flex-1">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-800">Mes Robots ({myBots.length})</h3>
              {loadingBots && <RefreshCw className="w-3.5 h-3.5 animate-spin text-slate-400" />}
            </div>

            {myBots.length === 0 ? (
              <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center space-y-3">
                <div className="w-12 h-12 rounded-full bg-emerald-500/15 text-emerald-700 flex items-center justify-center mx-auto">
                  <Sparkles className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">Aucun robot personnalisé pour l&apos;instant</h4>
                  <p className="text-xs text-slate-500 mt-1">
                    Cliquez sur <strong>Create Bot</strong> pour créer un robot avec l&apos;assistant en 2 étapes et assembler vos blocs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setScreen('wizard')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1ea463] hover:bg-[#198f55] text-white text-xs font-bold shadow-sm cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Bot</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {myBots.map((bot) => (
                  <div key={bot._id} className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs hover:shadow-md transition flex flex-col justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm text-slate-900 truncate">{bot.name}</span>
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          bot.visibility === 'private' ? 'bg-slate-100 text-slate-700' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}>
                          {bot.visibility === 'private' ? <EyeOff className="w-2.5 h-2.5" /> : <GitFork className="w-2.5 h-2.5" />}
                          {bot.visibility === 'private' ? 'Private' : 'Template'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 line-clamp-2">{bot.description || 'Blockly AST strategy'}</p>
                      <div className="text-[10px] font-mono text-slate-500 pt-1">
                        {bot.symbols?.[0] || 'R_10'} • {bot.contractType || 'CALL'} • Stake ${bot.defaultSettings?.initialStake ?? 1}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                      <button type="button" onClick={() => hydrateFromBot(bot)} className="flex-1 py-1.5 rounded-lg bg-[#1ea463] hover:bg-[#198f55] text-white text-xs font-bold cursor-pointer">
                        Ouvrir &amp; Éditer
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!confirm(`Supprimer le robot « ${bot.name} » ?`)) return
                          await derivAPI.deleteBuilderBot(bot._id).catch(() => {})
                          loadBuilderData()
                        }}
                        className="p-1.5 rounded-lg border border-slate-200 text-rose-500 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-extrabold text-slate-800 flex items-center gap-2">
              <GitFork className="w-4 h-4 text-emerald-600" />
              <span>Templates Partagés ({templateBots.length})</span>
              <span className="text-[11px] font-normal text-slate-500">— Visualisation &amp; exécution uniquement (non modifiables)</span>
            </h3>

            {templateBots.length === 0 ? (
              <div className="bg-white/70 rounded-xl border border-slate-200 p-4 text-xs text-slate-500">
                Aucun template partagé par d&apos;autres utilisateurs pour le moment.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {templateBots.map((bot) => (
                  <div key={bot._id} className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-col justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm text-slate-900 truncate">{bot.name}</span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                          <Lock className="w-2.5 h-2.5" /> Lecture seule
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 line-clamp-2">{bot.description || 'Template communautaire prêt à tourner.'}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => hydrateFromBot(bot)}
                      className="w-full py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Voir &amp; Faire Tourner</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="rounded-2xl bg-[#f6f7f9] text-slate-900 border border-slate-200 shadow-2xl overflow-hidden flex flex-col min-h-[840px] font-sans">
      {/* ── 1. TOP BAR HEADER ── */}
      <div className="bg-white border-b border-slate-200 px-4 py-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button type="button" onClick={() => setScreen('lobby')} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="font-extrabold text-sm text-slate-900 truncate max-w-[190px]">{botName}</span>

          {canEdit ? (
            <>
              <button
                type="button"
                onClick={() => handleSaveBot()}
                title="Enregistrer le robot"
                className={`p-1 rounded-md hover:bg-slate-100 cursor-pointer ${
                  syncStatus === 'saving' ? 'text-blue-500 animate-pulse' : syncStatus === 'dirty' ? 'text-amber-500' : 'text-slate-400 hover:text-emerald-600'
                }`}
              >
                <Cloud className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowSettingsModal(true)}
                title="Paramètres & Visibilité"
                className="p-1 rounded-md hover:bg-slate-100 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <Settings className="w-4 h-4" />
              </button>
            </>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
              <Lock className="w-3 h-3" /> Read-Only Template
            </span>
          )}
        </div>

        <div className="inline-flex items-center bg-[#f1f3f5] p-1 rounded-xl border border-slate-200/70">
          {[
            { id: 'builder', label: 'Builder' },
            { id: 'monitor', label: 'Monitor' },
            { id: 'stats', label: 'Stats' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setWorkspaceTab(tab.id)}
              className={`px-4 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                workspaceTab === tab.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right leading-tight">
            {demoAccounts.length > 0 ? (
              <select
                value={selectedDemoId}
                onChange={(e) => setSelectedDemoId(e.target.value)}
                className="text-[10px] text-slate-500 font-semibold bg-transparent outline-none cursor-pointer block ml-auto"
              >
                {demoAccounts.map((a) => (
                  <option key={a._id} value={a._id}>
                    {a.isDemo ? 'Demo account' : 'Real account'} ({a.loginId})
                  </option>
                ))}
                <option value="">Simulated Demo</option>
              </select>
            ) : (
              <div className="text-[10px] text-slate-500 font-semibold">Demo account</div>
            )}
            <div className="font-mono font-extrabold text-sm text-slate-900">
              {displayBalance} <span className="text-[10px] font-semibold text-slate-600">USD</span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleStartStop}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold text-white shadow-sm transition cursor-pointer ${
              isRunning ? 'bg-rose-600 hover:bg-rose-500' : 'bg-[#1ea463] hover:bg-[#198f55]'
            }`}
          >
            {isRunning ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span>{isRunning ? 'Stop' : 'Start'}</span>
          </button>
        </div>
      </div>

      {/* ── 2. SECONDARY TOOLBAR ── */}
      <div className="bg-white border-b border-slate-200 px-4 py-1.5 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-1 text-slate-600">
          <button type="button" onClick={() => setToolboxOpen((v) => !v)} title="Boîte à outils" className="p-1.5 rounded hover:bg-slate-100 cursor-pointer"><Bot className="w-4 h-4" /></button>
          <button type="button" onClick={() => handleAstChange(createDefaultWorkspaceAst())} title="Réinitialiser les blocs" className="p-1.5 rounded hover:bg-slate-100 cursor-pointer"><RefreshCw className="w-4 h-4" /></button>

          <button
            type="button"
            disabled={!canEdit}
            onClick={() => handleSaveBot()}
            title="Enregistrer"
            className={`relative p-1.5 rounded hover:bg-slate-100 ${!canEdit ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
          >
            <Save className="w-4 h-4" />
            {hasNewBadge && canEdit && (
              <span className="absolute -top-1 -right-2 px-1 rounded bg-[#1ea463] text-white text-[8px] font-extrabold">NEW</span>
            )}
          </button>

          <input ref={fileInputRef} type="file" accept=".xml,.json" onChange={handleFileSelect} className="hidden" />
          {canEdit && (
            <button type="button" onClick={() => fileInputRef.current?.click()} title="Importer XML" className="p-1.5 rounded hover:bg-slate-100 cursor-pointer">
              <FolderOpen className="w-4 h-4" />
            </button>
          )}
          <button type="button" onClick={handleDownloadXml} title="Exporter XML" className="p-1.5 rounded hover:bg-slate-100 cursor-pointer"><Download className="w-4 h-4" /></button>

          <span className="h-4 w-px bg-slate-200 mx-1.5" />

          <button
            type="button"
            disabled={!canEdit || historyIdxRef.current <= 0}
            onClick={() => {
              if (!canEdit || historyIdxRef.current <= 0) return
              historyIdxRef.current -= 1
              setAst(historyRef.current[historyIdxRef.current])
            }}
            className="p-1.5 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            <Undo className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={!canEdit || historyIdxRef.current >= historyRef.current.length - 1}
            onClick={() => {
              if (!canEdit || historyIdxRef.current >= historyRef.current.length - 1) return
              historyIdxRef.current += 1
              setAst(historyRef.current[historyIdxRef.current])
            }}
            className="p-1.5 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            <Redo className="w-4 h-4" />
          </button>

          <span className="h-4 w-px bg-slate-200 mx-1.5" />

          <button type="button" onClick={() => setZoomLevel((z) => Math.min(130, z + 10))} className="p-1.5 rounded hover:bg-slate-100 cursor-pointer"><ZoomIn className="w-4 h-4" /></button>
          <button type="button" onClick={() => setZoomLevel((z) => Math.max(70, z - 10))} className="p-1.5 rounded hover:bg-slate-100 cursor-pointer"><ZoomOut className="w-4 h-4" /></button>
          <button type="button" onClick={() => setZoomLevel(100)} className="p-1.5 rounded hover:bg-slate-100 cursor-pointer"><Crosshair className="w-4 h-4" /></button>
          <button type="button" onClick={() => setZoomLevel(90)} className="p-1.5 rounded hover:bg-slate-100 cursor-pointer"><Maximize2 className="w-4 h-4" /></button>

          <span className="h-4 w-px bg-slate-200 mx-1.5" />

          <button type="button" onClick={() => setCollapsedBlocks((c) => !c)} className="p-1.5 rounded hover:bg-slate-100 cursor-pointer"><FoldVertical className="w-4 h-4" /></button>

          <span className="h-4 w-px bg-slate-200 mx-1.5" />

          <button type="button" onClick={() => setShowCodeModal(true)} className="p-1.5 rounded hover:bg-slate-100 cursor-pointer"><FileCode className="w-4 h-4" /></button>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(astToXml(ast))
              setCodeCopied(true)
              setTimeout(() => setCodeCopied(false), 1800)
            }}
            className="p-1.5 rounded hover:bg-slate-100 cursor-pointer"
          >
            {codeCopied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button type="button" onClick={() => setScreen('wizard')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 text-[11px] font-bold cursor-pointer">
            <Plus className="w-3.5 h-3.5" />
            <span>Create Bot</span>
          </button>
          {isAdmin && (
            <button type="button" onClick={() => setShowPublishModal(true)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white hover:bg-slate-800 text-[11px] font-bold cursor-pointer">
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Catalogue Admin</span>
            </button>
          )}
        </div>
      </div>

      {/* ── 3. WORKSPACE BODY ── */}
      {workspaceTab === 'builder' && (
        <InteractiveBlockWorkspace
          ast={ast}
          onChangeAst={handleAstChange}
          canEdit={canEdit}
          zoomLevel={zoomLevel}
          collapsedBlocks={collapsedBlocks}
          toolboxOpen={toolboxOpen}
          onToggleToolbox={() => setToolboxOpen((v) => !v)}
          searchBlock={searchBlock}
          onSearchBlockChange={setSearchBlock}
        />
      )}

      {workspaceTab === 'monitor' && (
        <div className="flex-1 bg-[#f6f7f9] p-6 space-y-5 overflow-auto">
          {lastNotifyBanner && (
            <div className={`px-4 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-between ${
              lastNotifyBanner.color === 'green' ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : lastNotifyBanner.color === 'red' ? 'bg-rose-50 border-rose-300 text-rose-800'
                : 'bg-amber-50 border-amber-300 text-amber-900'
            }`}>
              <span>Notify: &ldquo;{lastNotifyBanner.text}&rdquo;</span>
              <span className="font-mono text-[11px]">{simStats.statusText}</span>
            </div>
          )}

          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {[
              { label: 'Market', val: ast.tradeDef?.symbol || 'R_10' },
              { label: 'Current Stake', val: `$${Number(simStats.currentStake || 1).toFixed(2)}` },
              { label: 'Martingale Level', val: simStats.martingaleLevel },
              { label: 'Wins / Losses', val: `${simStats.wins} / ${simStats.losses}` },
              { label: 'Net P/L', val: `${simStats.profit >= 0 ? '+' : ''}$${Number(simStats.profit).toFixed(2)}` },
            ].map((item) => (
              <div key={item.label} className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs">
                <div className="text-[10px] font-bold text-slate-400 uppercase">{item.label}</div>
                <div className="text-sm font-extrabold font-mono text-slate-900 mt-1">{item.val}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                <span className="font-bold text-xs text-slate-800">Live Transactions ({transactions.length})</span>
              </div>
              <div className="overflow-x-auto max-h-[380px]">
                <table className="w-full text-xs text-left font-mono">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 text-[10px] uppercase">
                    <tr>
                      <th className="py-2 px-3">Time</th>
                      <th className="py-2 px-3">Contract</th>
                      <th className="py-2 px-3">Market</th>
                      <th className="py-2 px-3">Stake</th>
                      <th className="py-2 px-3 text-right">Profit/Loss</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {transactions.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50">
                        <td className="py-2 px-3 text-slate-500">{t.time}</td>
                        <td className="py-2 px-3 font-bold text-slate-800">{t.type}</td>
                        <td className="py-2 px-3 text-slate-600">{t.market}</td>
                        <td className="py-2 px-3">${Number(t.stake).toFixed(2)}</td>
                        <td className={`py-2 px-3 text-right font-bold ${t.profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {t.profit >= 0 ? `+$${Number(t.profit).toFixed(2)}` : `-$${Math.abs(Number(t.profit)).toFixed(2)}`}
                        </td>
                      </tr>
                    ))}
                    {transactions.length === 0 && (
                      <tr><td colSpan="5" className="py-10 text-center text-slate-400 font-sans">Cliquez sur <strong>Start</strong> pour exécuter votre arbre de blocs.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-slate-100 font-bold text-xs text-slate-800">Execution Journal</div>
              <div className="p-3 space-y-2 max-h-[380px] overflow-y-auto font-mono text-[11px]">
                {journal.map((j, i) => (
                  <div key={i} className={`p-2 rounded-lg border ${j.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : j.type === 'error' ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                    <span className="text-[10px] opacity-60 mr-1.5">[{j.time}]</span><span>{j.msg}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {workspaceTab === 'stats' && (
        <div className="flex-1 bg-[#f6f7f9] p-6 space-y-6 overflow-auto">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 max-w-4xl">
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
              <div className="text-xs text-slate-500 font-semibold">No. of runs</div>
              <div className="text-2xl font-extrabold font-mono text-slate-900 mt-1">{simStats.runs}</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
              <div className="text-xs text-slate-500 font-semibold">Wins / Losses</div>
              <div className="text-2xl font-extrabold font-mono mt-1">
                <span className="text-emerald-600">{simStats.wins}</span><span className="text-slate-300 mx-1">/</span><span className="text-rose-600">{simStats.losses}</span>
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
              <div className="text-xs text-slate-500 font-semibold">Total Stake / Payout</div>
              <div className="text-lg font-extrabold font-mono text-slate-900 mt-1">${Number(simStats.totalStake).toFixed(2)} / ${Number(simStats.totalPayout).toFixed(2)}</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
              <div className="text-xs text-slate-500 font-semibold">Total Profit / Loss</div>
              <div className={`text-2xl font-extrabold font-mono mt-1 ${simStats.profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                {simStats.profit >= 0 ? '+' : ''}${Number(simStats.profit).toFixed(2)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── 4. STATUS BAR ── */}
      <div className="bg-white border-t border-slate-200 px-4 py-1.5 flex items-center justify-between text-[11px] text-slate-500">
        <div className="flex items-center gap-3">
          <span className="font-mono font-bold text-slate-700">V3.14.3</span>
          <span>Powered by <strong className="text-rose-500 font-extrabold italic">deriv</strong></span>
        </div>
        <div className="flex items-center gap-3 font-mono">
          <span className={`w-2 h-2 rounded-full ${isRunning ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
          <Bell className="w-3.5 h-3.5 text-slate-500 cursor-pointer" onClick={() => setWorkspaceTab('monitor')} />
          <button type="button" onClick={() => setSoundEnabled((s) => !s)} className="cursor-pointer">
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-slate-500" /> : <VolumeX className="w-3.5 h-3.5 text-slate-400" />}
          </button>
          <Monitor className="w-3.5 h-3.5 text-slate-500 cursor-pointer" onClick={() => setWorkspaceTab('stats')} />
          <span className="inline-flex items-center gap-1 text-emerald-600 font-sans font-bold"><Wifi className="w-3.5 h-3.5" /><span>Deriv</span></span>
          <span className="text-slate-600">{clockTime}</span>
        </div>
      </div>

      {/* ── MODALS ── */}
      <BotSettingsModal
        isOpen={showSettingsModal}
        name={botName}
        description={botDescription}
        visibility={botVisibility}
        onClose={() => setShowSettingsModal(false)}
        onSave={({ name, description, visibility }) => {
          setBotName(name)
          setBotDescription(description)
          setBotVisibility(visibility)
          handleSaveBot({ name, description, visibility })
        }}
      />

      {showCodeModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-2xl max-w-3xl w-full p-5 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2 font-bold text-sm"><FileCode className="w-4 h-4 text-emerald-600" /><span>DBot XML Structure ({botName})</span></div>
              <button type="button" onClick={() => setShowCodeModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <textarea readOnly value={astToXml(ast)} rows={18} className="w-full bg-slate-900 text-emerald-300 font-mono text-xs p-3 rounded-xl border border-slate-800 outline-none" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => { navigator.clipboard.writeText(astToXml(ast)); setCodeCopied(true); setTimeout(() => setCodeCopied(false), 1800) }} className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-bold cursor-pointer">
                {codeCopied ? 'Copied!' : 'Copy XML'}
              </button>
              <button type="button" onClick={() => setShowCodeModal(false)} className="px-4 py-2 rounded-lg bg-[#1ea463] text-white text-xs font-bold cursor-pointer">Close</button>
            </div>
          </div>
        </div>
      )}

      {showPublishModal && isAdmin && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-bold text-sm">Publier dans le Catalogue Deriv (Admin)</h3>
              <button type="button" onClick={() => setShowPublishModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            {publishFeedback && (
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" /><span>{publishFeedback}</span>
              </div>
            )}
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold block mb-1">Palier d&apos;Accès</label>
                <select value={publishPlanTier} onChange={(e) => setPublishPlanTier(e.target.value)} className="w-full p-2 rounded-lg border border-slate-300 bg-slate-50 font-semibold">
                  <option value="all">Tous les utilisateurs</option>
                  <option value="deriv-starter">Plan Starter</option>
                  <option value="deriv-pro">Plan Pro</option>
                  <option value="deriv-vip">Plan VIP</option>
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1">Win Rate estimé</label>
                <input type="text" value={publishWinRate} onChange={(e) => setPublishWinRate(e.target.value)} className="w-full p-2 rounded-lg border border-slate-300 bg-slate-50 font-mono" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setShowPublishModal(false)} className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold cursor-pointer">Annuler</button>
              <button type="button" disabled={publishing} onClick={handleAdminPublish} className="px-4 py-2 rounded-lg bg-[#1ea463] text-white text-xs font-bold cursor-pointer">
                {publishing ? 'Publication...' : 'Confirmer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
