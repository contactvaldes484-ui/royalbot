import React, { useState, useEffect, useRef, useCallback } from 'react'
import {
  Play, Square, RefreshCw, FolderOpen, Save, Download, Undo, Redo,
  ZoomIn, ZoomOut, Plus, Trash2, UploadCloud, CheckCircle2, AlertCircle,
  Copy, Check, FileCode, Settings, Eye, EyeOff, GitFork, Lock,
  ChevronLeft, Bot, Cloud, Crosshair, Maximize2, FoldVertical,
  Bell, Volume2, VolumeX, Monitor, Wifi, Sparkles, X
} from 'lucide-react'
import { adminDerivAPI, derivAPI } from '../../lib/api'
import useStore from '../../store/useStore'
import { BotCreateWizard, BotSettingsModal } from './BotCreateWizard'
import SmartRiskBlockCanvas from './SmartRiskBlockCanvas'

function getContractFromPurchase(purchaseChoice, tradeType) {
  if (purchaseChoice) return purchaseChoice
  if (tradeType === 'digits_even_odd') return 'DIGITEVEN'
  if (tradeType === 'digits_over_under') return 'DIGITOVER'
  if (tradeType === 'digits_matches_differs') return 'DIGITMATCH'
  if (tradeType === 'runs') return 'RUNHIGH'
  return 'CALL'
}

function getTradeTypeFromContract(contractType) {
  const ct = String(contractType || '').toUpperCase()
  if (ct === 'DIGITEVEN' || ct === 'DIGITODD') return 'digits_even_odd'
  if (ct === 'DIGITOVER' || ct === 'DIGITUNDER') return 'digits_over_under'
  if (ct === 'DIGITMATCH' || ct === 'DIGITDIFF') return 'digits_matches_differs'
  if (ct === 'RUNHIGH' || ct === 'RUNLOW') return 'runs'
  return 'rise_fall'
}

export default function BotBuilder({ initialBot, onBotPublished }) {
  const user = useStore((s) => s.user)
  const isOwnerEmail = String(user?.email || '').toLowerCase().trim() === 'valdeslando15@gmail.com'
  const isAdmin = isOwnerEmail || user?.role === 'admin' || user?.role === 'super_admin'

  // Screen mode: 'lobby' | 'wizard' | 'workspace'
  const [screen, setScreen] = useState(initialBot ? 'workspace' : 'lobby')
  const [workspaceTab, setWorkspaceTab] = useState('builder') // 'builder' | 'monitor' | 'stats'

  // Saved bots fetched for Lobby / Switcher
  const [savedBots, setSavedBots] = useState([])
  const [loadingBots, setLoadingBots] = useState(false)

  // Current active bot metadata
  const [currentBotId, setCurrentBotId] = useState(initialBot?._id || null)
  const [botOwnerId, setBotOwnerId] = useState(initialBot?.createdBy || null)
  const [botIsReadOnly, setBotIsReadOnly] = useState(Boolean(initialBot?.isReadOnly && !isAdmin))
  const [botName, setBotName] = useState(initialBot?.name || 'Rise/Fall Scalper')
  const [botDescription, setBotDescription] = useState(initialBot?.description || '')
  const [botVisibility, setBotVisibility] = useState(initialBot?.visibility === 'template' ? 'template' : 'private')
  const [syncStatus, setSyncStatus] = useState('saved') // 'saved' | 'dirty' | 'saving' | 'error'
  const [hasNewBadge, setHasNewBadge] = useState(true)

  // Permissions: creator or admin can edit; other users viewing a Template get Read-Only (View & Run only)
  const canEdit = !botIsReadOnly && (!botOwnerId || isAdmin || (user?._id && String(botOwnerId) === String(user._id)))

  // UI workspace controls
  const [toolboxOpen, setToolboxOpen] = useState(true)
  const [searchBlock, setSearchBlock] = useState('')
  const [activeCategory, setActiveCategory] = useState('tools')
  const [zoomLevel, setZoomLevel] = useState(100)
  const [collapsedBlocks, setCollapsedBlocks] = useState(false)
  const [showCodeModal, setShowCodeModal] = useState(false)
  const [showSettingsModal, setShowSettingsModal] = useState(false)
  const [codeCopied, setCodeCopied] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [clockTime, setClockTime] = useState(() => new Date().toTimeString().slice(0, 8))

  // Block (1): Trade contract & Smart Risk parameters (defaults match Screenshots 3, 4, 5)
  const [marketCategory, setMarketCategory] = useState('synthetic_index')
  const [marketSubcat, setMarketSubcat] = useState('continuous_indices')
  const [selectedMarket, setSelectedMarket] = useState(initialBot?.symbols?.[0] || 'R_10')
  const [tradeType, setTradeType] = useState(getTradeTypeFromContract(initialBot?.contractType || 'CALL'))
  const [contractType, setContractType] = useState(initialBot?.contractType || 'Both')
  const [candleInterval, setCandleInterval] = useState('1 minute')
  const [restartOnError, setRestartOnError] = useState(true)
  const [restartLastTradeOnError, setRestartLastTradeOnError] = useState(true)
  const [skillMode, setSkillMode] = useState('Sequential Skill')

  const [smartRiskVar, setSmartRiskVar] = useState('smartRisk')
  const [smartRiskMode, setSmartRiskMode] = useState('Martingale')
  const [stake, setStake] = useState(String(initialBot?.defaultSettings?.initialStake ?? 1))
  const [takeProfit, setTakeProfit] = useState(String(initialBot?.defaultSettings?.takeProfit ?? 5))
  const [stopLoss, setStopLoss] = useState(String(initialBot?.defaultSettings?.stopLoss ?? 25))
  const [compoundLevel, setCompoundLevel] = useState(String(initialBot?.defaultSettings?.smartRisk?.compoundLevel ?? 0))
  const [martingaleFactor, setMartingaleFactor] = useState(String(initialBot?.defaultSettings?.martingaleMultiplier ?? 2.2))
  const [martingaleStartAfterLoss, setMartingaleStartAfterLoss] = useState(String(initialBot?.defaultSettings?.martiStart ?? 1))
  const [martingaleSplit, setMartingaleSplit] = useState(String(initialBot?.defaultSettings?.smartRisk?.martingaleSplit ?? 1))
  const [martingaleMaxLevel, setMartingaleMaxLevel] = useState(String(initialBot?.defaultSettings?.maxMartingaleSteps ?? 5))
  const [resetOnMaxLevel, setResetOnMaxLevel] = useState(initialBot?.defaultSettings?.smartRisk?.resetOnMaxLevel ?? true)
  const [stopLossGuard, setStopLossGuard] = useState(initialBot?.defaultSettings?.smartRisk?.stopLossGuard ?? false)

  const [durationUnit, setDurationUnit] = useState(
    initialBot?.defaultSettings?.durationUnit === 'm'
      ? 'Minutes'
      : initialBot?.defaultSettings?.durationUnit === 's'
      ? 'Seconds'
      : 'Ticks'
  )
  const [duration, setDuration] = useState(String(initialBot?.defaultSettings?.duration ?? 5))
  const [barrier, setBarrier] = useState(String(initialBot?.defaultSettings?.barrier ?? '2'))
  const [queryField, setQueryField] = useState('Stake')

  // Block (2), (3), (4)
  const [purchaseChoice, setPurchaseChoice] = useState(
    initialBot?.contractType && initialBot.contractType !== 'Both' ? initialBot.contractType : 'CALL'
  )
  const [notifyColor, setNotifyColor] = useState('yellow')
  const [notifySound, setNotifySound] = useState('Silent')
  const [notifyMessage, setNotifyMessage] = useState('Waiting Result')
  const [resultTolerance, setResultTolerance] = useState('0.1')
  const [continueQueryField, setContinueQueryField] = useState('Continue Trade')
  const [stopMessage, setStopMessage] = useState('Bot Stopped')

  // Raw XML & parsed XML variables
  const [rawCode, setRawCode] = useState(initialBot?.fileContent || '')
  const [xmlVariables, setXmlVariables] = useState([])
  const fileInputRef = useRef(null)

  // Admin publish modal (preserved for AdminDeriv)
  const [showPublishModal, setShowPublishModal] = useState(false)
  const [publishPlanTier, setPublishPlanTier] = useState('all')
  const [publishWinRate, setPublishWinRate] = useState('78-85%')
  const [publishing, setPublishing] = useState(false)
  const [publishFeedback, setPublishFeedback] = useState('')

  // Execution & Account State (Connected Deriv account OR Local Demo simulator)
  const [demoAccounts, setDemoAccounts] = useState([])
  const [selectedDemoId, setSelectedDemoId] = useState('')
  const [demoSession, setDemoSession] = useState(null)
  const [isRunning, setIsRunning] = useState(false)
  const [simBalance, setSimBalance] = useState(9913.16)
  const [lastNotifyBanner, setLastNotifyBanner] = useState(null)
  const [transactions, setTransactions] = useState([])
  const [journal, setJournal] = useState([
    { time: new Date().toTimeString().slice(0, 8), msg: 'Bot Builder Studio prêt (Smart Risk Martingale configuré).', type: 'info' },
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

  // Undo / Redo snapshot history
  const historyRef = useRef([])
  const historyIdxRef = useRef(-1)
  const simTimerRef = useRef(null)

  // Live clock in bottom status bar
  useEffect(() => {
    const t = setInterval(() => setClockTime(new Date().toTimeString().slice(0, 8)), 1000)
    return () => clearInterval(t)
  }, [])

  const addJournal = useCallback((msg, type = 'info') => {
    const time = new Date().toTimeString().slice(0, 8)
    setJournal((prev) => [{ time, msg, type }, ...prev.slice(0, 79)])
  }, [])

  // Load user bots & Deriv accounts
  const loadBuilderData = useCallback(async () => {
    setLoadingBots(true)
    try {
      const [botsRes, accRes] = await Promise.all([
        derivAPI.getBots().catch(() => null),
        derivAPI.getAccounts().catch(() => null),
      ])
      if (botsRes?.data?.bots) {
        setSavedBots(botsRes.data.bots)
      }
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

  // Populate workspace from a bot object
  const hydrateFromBot = useCallback((bot, asNewDraft = false) => {
    if (!bot) return
    const ds = bot.defaultSettings || {}
    const sr = ds.smartRisk || {}
    const ownerId = bot.createdBy || null
    const readOnly = Boolean(bot.isReadOnly && !isAdmin && (!ownerId || !user?._id || String(ownerId) !== String(user._id)))

    setCurrentBotId(asNewDraft ? null : bot._id || null)
    setBotOwnerId(asNewDraft ? user?._id || null : ownerId)
    setBotIsReadOnly(asNewDraft ? false : readOnly)
    setBotName(bot.name || 'New Bot')
    setBotDescription(bot.description || '')
    setBotVisibility(bot.visibility === 'private' ? 'private' : 'template')

    const sym = bot.symbols?.[0] || 'R_10'
    setSelectedMarket(sym)
    if (sym.startsWith('frx')) {
      setMarketCategory('forex')
      setMarketSubcat('major_pairs')
    } else if (sym.startsWith('cry')) {
      setMarketCategory('cryptocurrency')
      setMarketSubcat('crypto_usd')
    } else if (sym.startsWith('BOOM') || sym.startsWith('CRASH')) {
      setMarketCategory('synthetic_index')
      setMarketSubcat('crash_boom')
    } else if (sym.startsWith('JUMP')) {
      setMarketCategory('synthetic_index')
      setMarketSubcat('jump_indices')
    } else {
      setMarketCategory('synthetic_index')
      setMarketSubcat('continuous_indices')
    }

    const ct = bot.contractType || 'CALL'
    setTradeType(getTradeTypeFromContract(ct))
    setContractType(sr.contractTypeChoice || (ct === 'Both' ? 'Both' : ct))
    setPurchaseChoice(ct !== 'Both' ? ct : 'CALL')
    setCandleInterval(sr.candleInterval || '1 minute')
    setRestartOnError(sr.restartOnError ?? true)
    setRestartLastTradeOnError(sr.restartLastTradeOnError ?? true)
    setSkillMode(sr.skillMode || 'Sequential Skill')

    setSmartRiskVar(sr.varName || 'smartRisk')
    setSmartRiskMode(sr.mode || 'Martingale')
    setStake(String(ds.initialStake ?? 1))
    setTakeProfit(String(ds.takeProfit ?? 5))
    setStopLoss(String(ds.stopLoss ?? 25))
    setCompoundLevel(String(sr.compoundLevel ?? 0))
    setMartingaleFactor(String(ds.martingaleMultiplier ?? 2.2))
    setMartingaleStartAfterLoss(String(ds.martiStart ?? sr.startAfterLoss ?? 1))
    setMartingaleSplit(String(sr.martingaleSplit ?? 1))
    setMartingaleMaxLevel(String(ds.maxMartingaleSteps ?? sr.maxLevel ?? 5))
    setResetOnMaxLevel(sr.resetOnMaxLevel ?? true)
    setStopLossGuard(sr.stopLossGuard ?? false)

    setDurationUnit(ds.durationUnit === 'm' ? 'Minutes' : ds.durationUnit === 's' ? 'Seconds' : 'Ticks')
    setDuration(String(ds.duration ?? 5))
    setBarrier(String(ds.barrier ?? '2'))
    setNotifyColor(sr.notifyColor || 'yellow')
    setNotifySound(sr.notifySound || 'Silent')
    setNotifyMessage(sr.notifyMessage || 'Waiting Result')
    setResultTolerance(String(sr.resultTolerance ?? '0.1'))
    setStopMessage(sr.stopMessage || 'Bot Stopped')
    setRawCode(bot.fileContent || '')
    setSyncStatus('saved')
    setWorkspaceTab('builder')
    setScreen('workspace')
  }, [isAdmin, user?._id])

  useEffect(() => {
    if (initialBot) hydrateFromBot(initialBot)
  }, [initialBot, hydrateFromBot])

  // Snapshot for Undo/Redo
  const getSnapshot = useCallback(() => ({
    marketCategory, marketSubcat, selectedMarket, tradeType, contractType, candleInterval,
    restartOnError, restartLastTradeOnError, skillMode, smartRiskVar, smartRiskMode,
    stake, takeProfit, stopLoss, compoundLevel, martingaleFactor, martingaleStartAfterLoss,
    martingaleSplit, martingaleMaxLevel, resetOnMaxLevel, stopLossGuard,
    durationUnit, duration, barrier, purchaseChoice, notifyColor, notifySound,
    notifyMessage, resultTolerance, stopMessage,
  }), [
    marketCategory, marketSubcat, selectedMarket, tradeType, contractType, candleInterval,
    restartOnError, restartLastTradeOnError, skillMode, smartRiskVar, smartRiskMode,
    stake, takeProfit, stopLoss, compoundLevel, martingaleFactor, martingaleStartAfterLoss,
    martingaleSplit, martingaleMaxLevel, resetOnMaxLevel, stopLossGuard,
    durationUnit, duration, barrier, purchaseChoice, notifyColor, notifySound,
    notifyMessage, resultTolerance, stopMessage,
  ])

  const applySnapshot = (snap) => {
    if (!snap) return
    setMarketCategory(snap.marketCategory)
    setMarketSubcat(snap.marketSubcat)
    setSelectedMarket(snap.selectedMarket)
    setTradeType(snap.tradeType)
    setContractType(snap.contractType)
    setCandleInterval(snap.candleInterval)
    setRestartOnError(snap.restartOnError)
    setRestartLastTradeOnError(snap.restartLastTradeOnError)
    setSkillMode(snap.skillMode)
    setSmartRiskVar(snap.smartRiskVar)
    setSmartRiskMode(snap.smartRiskMode)
    setStake(snap.stake)
    setTakeProfit(snap.takeProfit)
    setStopLoss(snap.stopLoss)
    setCompoundLevel(snap.compoundLevel)
    setMartingaleFactor(snap.martingaleFactor)
    setMartingaleStartAfterLoss(snap.martingaleStartAfterLoss)
    setMartingaleSplit(snap.martingaleSplit)
    setMartingaleMaxLevel(snap.martingaleMaxLevel)
    setResetOnMaxLevel(snap.resetOnMaxLevel)
    setStopLossGuard(snap.stopLossGuard)
    setDurationUnit(snap.durationUnit)
    setDuration(snap.duration)
    setBarrier(snap.barrier)
    setPurchaseChoice(snap.purchaseChoice)
    setNotifyColor(snap.notifyColor)
    setNotifySound(snap.notifySound)
    setNotifyMessage(snap.notifyMessage)
    setResultTolerance(snap.resultTolerance)
    setStopMessage(snap.stopMessage)
  }

  // Generate DBot XML representing the exact 4 blocks + Smart Risk settings
  const generateXmlFromState = useCallback(() => {
    const activeContract = getContractFromPurchase(purchaseChoice, tradeType)
    const xml = `<xml xmlns="http://www.w3.org/1999/xhtml" collection="false">
  <variables>
    <variable type="" id="smartRisk">${smartRiskVar}</variable>
  </variables>
  <!-- (1) Define your trade contract -->
  <block type="trade_definition" id="trade_def_royalbot" x="20" y="20">
    <field name="SKILL">${skillMode}</field>
    <statement name="TRADE_OPTIONS">
      <block type="trade_definition_market">
        <field name="MARKET_LIST">${marketCategory}</field>
        <field name="SUBMARKET_LIST">${marketSubcat}</field>
        <field name="SYMBOL_LIST">${selectedMarket}</field>
        <next>
          <block type="trade_definition_tradetype">
            <field name="TRADETYPECAT_LIST">${tradeType}</field>
            <field name="TRADETYPE_LIST">${activeContract}</field>
            <field name="CONTRACTTYPE_LIST">${contractType}</field>
            <next>
              <block type="trade_definition_candleinterval">
                <field name="CANDLEINTERVAL_LIST">${candleInterval}</field>
                <next>
                  <block type="trade_definition_restartbuysell">
                    <field name="TIME_MACHINE_ENABLED">${restartOnError ? 'TRUE' : 'FALSE'}</field>
                    <field name="RESTARTONERROR">${restartLastTradeOnError ? 'TRUE' : 'FALSE'}</field>
                  </block>
                </next>
              </block>
            </next>
          </block>
        </next>
      </block>
    </statement>
    <statement name="INITIALIZATION">
      <block type="variables_set">
        <field name="VAR">${smartRiskVar}</field>
        <value name="VALUE">
          <block type="smart_risk_settings">
            <field name="MODE">${smartRiskMode}</field>
            <field name="INVESTMENT">${stake}</field>
            <field name="TAKE_PROFIT">${takeProfit}</field>
            <field name="STOP_LOSS">${stopLoss}</field>
            <field name="COMPOUND_LEVEL">${compoundLevel}</field>
            <field name="MARTINGALE_FACTOR">${martingaleFactor}</field>
            <field name="START_AFTER_LOSS">${martingaleStartAfterLoss}</field>
            <field name="SPLIT">${martingaleSplit}</field>
            <field name="MAX_LEVEL">${martingaleMaxLevel}</field>
            <field name="RESET_ON_MAX_LEVEL">${resetOnMaxLevel ? 'TRUE' : 'FALSE'}</field>
            <field name="STOP_LOSS_GUARD">${stopLossGuard ? 'TRUE' : 'FALSE'}</field>
          </block>
        </value>
      </block>
    </statement>
    <statement name="SUBMARKET">
      <block type="trade_definition_tradeoptions">
        <field name="DURATIONTYPE_LIST">${durationUnit === 'Minutes' ? 'm' : durationUnit === 'Seconds' ? 's' : 't'}</field>
        <value name="DURATION"><shadow type="math_number"><field name="NUM">${duration}</field></shadow></value>
        <value name="AMOUNT"><block type="smart_risk_query"><field name="QUERY">${queryField}</field><field name="VAR">${smartRiskVar}</field></block></value>
        ${['digits_over_under', 'digits_matches_differs'].includes(tradeType) ? `<value name="PREDICTION"><shadow type="math_number"><field name="NUM">${barrier}</field></shadow></value>` : ''}
      </block>
    </statement>
  </block>
  <!-- (2) Watch and purchase your contract -->
  <block type="before_purchase" id="purchase_block" x="20" y="420">
    <statement name="BEFOREPURCHASE_STACK">
      <block type="purchase"><field name="PURCHASE_LIST">${activeContract}</field></block>
    </statement>
  </block>
  <!-- (3) Watch and sell your purchased contract -->
  <block type="during_purchase" id="sell_block" x="20" y="520">
    <statement name="DURINGPURCHASE_STACK">
      <block type="notify">
        <field name="NOTIFICATION_TYPE">${notifyColor}</field>
        <field name="NOTIFICATION_SOUND">${notifySound}</field>
        <value name="MESSAGE"><shadow type="text"><field name="TEXT">${notifyMessage}</field></shadow></value>
      </block>
    </statement>
  </block>
  <!-- (4) Get your trade result and trade again -->
  <block type="after_purchase" id="after_block" x="20" y="620">
    <statement name="AFTERPURCHASE_STACK">
      <block type="smart_risk_result">
        <field name="TOLERANCE">${resultTolerance}</field>
        <field name="VAR">${smartRiskVar}</field>
        <next>
          <block type="controls_if">
            <value name="IF0"><block type="smart_risk_query"><field name="QUERY">${continueQueryField}</field><field name="VAR">${smartRiskVar}</field></block></value>
            <statement name="DO0"><block type="trade_again" /></statement>
            <statement name="ELSE"><block type="text_print"><value name="TEXT"><shadow type="text"><field name="TEXT">${stopMessage}</field></shadow></block></statement>
          </block>
        </next>
      </block>
    </statement>
  </block>
</xml>`
    setRawCode(xml)
    return xml
  }, [
    purchaseChoice, tradeType, smartRiskVar, skillMode, marketCategory, marketSubcat,
    selectedMarket, contractType, candleInterval, restartOnError, restartLastTradeOnError,
    smartRiskMode, stake, takeProfit, stopLoss, compoundLevel, martingaleFactor,
    martingaleStartAfterLoss, martingaleSplit, martingaleMaxLevel, resetOnMaxLevel,
    stopLossGuard, durationUnit, duration, queryField, barrier, notifyColor, notifySound,
    notifyMessage, resultTolerance, continueQueryField, stopMessage,
  ])

  useEffect(() => {
    generateXmlFromState()
    if (screen === 'workspace' && canEdit) {
      setSyncStatus('dirty')
      const snap = getSnapshot()
      const idx = historyIdxRef.current
      const prev = historyRef.current[idx]
      if (!prev || JSON.stringify(prev) !== JSON.stringify(snap)) {
        const sliced = historyRef.current.slice(0, idx + 1)
        sliced.push(snap)
        if (sliced.length > 30) sliced.shift()
        historyRef.current = sliced
        historyIdxRef.current = sliced.length - 1
      }
    }
  }, [generateXmlFromState, getSnapshot, screen, canEdit])

  const buildPayload = (overrides = {}) => {
    const activeContract = getContractFromPurchase(purchaseChoice, tradeType)
    const xml = generateXmlFromState()
    const baseStake = parseFloat(stake) || 1
    const factor = parseFloat(martingaleFactor) || 2.2
    const durUnitChar = durationUnit === 'Minutes' ? 'm' : durationUnit === 'Seconds' ? 's' : 't'

    return {
      name: overrides.name ?? botName,
      description: overrides.description ?? botDescription,
      visibility: overrides.visibility ?? botVisibility,
      contractType: activeContract,
      symbols: [selectedMarket],
      fileType: 'xml',
      fileName: `${(overrides.name ?? botName).toLowerCase().replace(/[^a-z0-9]+/g, '-')}.xml`,
      fileContent: xml,
      defaultSettings: {
        initialStake: baseStake,
        maxStake: Math.max(baseStake * 40, 50),
        takeProfit: parseFloat(takeProfit) || 5,
        stopLoss: parseFloat(stopLoss) || 25,
        duration: parseInt(duration, 10) || 5,
        durationUnit: durUnitChar,
        barrier: ['digits_over_under', 'digits_matches_differs'].includes(tradeType) ? String(barrier || '2') : undefined,
        martingaleEnabled: factor > 1,
        martingaleMultiplier: factor,
        martiStart: parseInt(martingaleStartAfterLoss, 10) || 1,
        maxMartingaleSteps: parseInt(martingaleMaxLevel, 10) || 5,
        smartRisk: {
          varName: smartRiskVar,
          mode: smartRiskMode,
          compoundLevel: parseInt(compoundLevel, 10) || 0,
          martingaleFactor: factor,
          startAfterLoss: parseInt(martingaleStartAfterLoss, 10) || 1,
          martingaleSplit: parseInt(martingaleSplit, 10) || 1,
          maxLevel: parseInt(martingaleMaxLevel, 10) || 5,
          resetOnMaxLevel: Boolean(resetOnMaxLevel),
          stopLossGuard: Boolean(stopLossGuard),
          resultTolerance: parseFloat(resultTolerance) || 0.1,
          skillMode,
          candleInterval,
          contractTypeChoice: contractType,
          restartOnError,
          restartLastTradeOnError,
          notifyColor,
          notifySound,
          notifyMessage,
          stopMessage,
        },
      },
    }
  }

  // Save bot to backend (POST if new, PUT if existing owner)
  const handleSaveBot = async (overrideMeta = null) => {
    if (!canEdit) {
      addJournal('Lecture seule : ce template appartient à un autre utilisateur et ne peut pas être modifié.', 'error')
      return
    }
    setSyncStatus('saving')
    try {
      const payload = buildPayload(overrideMeta || {})
      let res
      if (currentBotId) {
        res = await derivAPI.updateBuilderBot(currentBotId, payload)
      } else {
        res = await derivAPI.createBuilderBot(payload)
      }
      const saved = res?.data?.bot
      if (saved?._id) {
        setCurrentBotId(saved._id)
        setBotOwnerId(saved.createdBy || user?._id || null)
        setHasNewBadge(false)
      }
      setSyncStatus('saved')
      addJournal(`Robot "${payload.name}" enregistré (${payload.visibility === 'private' ? 'Privé' : 'Template lecture seule'}).`, 'success')
      loadBuilderData()
      if (onBotPublished) onBotPublished()
    } catch (err) {
      setSyncStatus('error')
      addJournal(err.response?.data?.error || err.message || 'Erreur lors de l\'enregistrement.', 'error')
    }
  }

  // Complete 2-step Creation Wizard -> Save & Open Workspace with the 4 Smart Risk blocks
  const handleWizardComplete = async ({ name, description, visibility }) => {
    const cleanDefault = {
      name,
      description,
      visibility,
      contractType: 'CALL',
      symbols: ['R_10'],
      defaultSettings: {
        initialStake: 1,
        takeProfit: 5,
        stopLoss: 25,
        duration: 5,
        durationUnit: 't',
        martingaleMultiplier: 2.2,
        martiStart: 1,
        maxMartingaleSteps: 5,
        smartRisk: {
          varName: 'smartRisk',
          mode: 'Martingale',
          compoundLevel: 0,
          martingaleSplit: 1,
          resetOnMaxLevel: true,
          stopLossGuard: false,
          resultTolerance: 0.1,
          skillMode: 'Sequential Skill',
          candleInterval: '1 minute',
          contractTypeChoice: 'Both',
          notifyMessage: 'Waiting Result',
          stopMessage: 'Bot Stopped',
        },
      },
    }

    hydrateFromBot(cleanDefault, true)
    setBotName(name)
    setBotDescription(description)
    setBotVisibility(visibility)
    setHasNewBadge(true)
    setScreen('workspace')

    // Persist immediately if authenticated
    if (localStorage.getItem('token')) {
      try {
        setSyncStatus('saving')
        const res = await derivAPI.createBuilderBot({
          ...cleanDefault,
          fileType: 'xml',
          fileContent: rawCode || '',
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

  // Import XML/JSON file
  const handleFileSelect = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (ev) => {
      const text = ev.target?.result
      if (typeof text !== 'string') return
      setRawCode(text)
      if (text.trim().startsWith('{')) {
        try {
          const data = JSON.parse(text)
          if (data.name) setBotName(data.name)
          if (data.symbol) setSelectedMarket(data.symbol)
          if (data.initialStake || data.stake) setStake(String(data.initialStake || data.stake))
          if (data.takeProfit) setTakeProfit(String(data.takeProfit))
          if (data.stopLoss) setStopLoss(String(data.stopLoss))
        } catch (_) {}
      } else {
        const varRegex = /<block[^>]*type=["']variables_set["'][^>]*>[\s\S]*?<field\s+name=["']VAR["'][^>]*>([^<]+)<\/field>[\s\S]*?<field\s+name=["']NUM["']>(-?[\d.]+)<\/field>/gi
        const vars = []
        let m
        while ((m = varRegex.exec(text)) !== null) {
          vars.push({ name: m[1].trim(), value: m[2] })
        }
        setXmlVariables(vars)
        const symMatch = text.match(/<field\s+name=["']SYMBOL_LIST["']>([^<]+)<\/field>/i)
        if (symMatch) setSelectedMarket(symMatch[1].trim())
        const ctMatch = text.match(/<field\s+name=["']PURCHASE_LIST["']>([^<]+)<\/field>/i) || text.match(/<field\s+name=["']TRADETYPE_LIST["']>([^<]+)<\/field>/i)
        if (ctMatch && ctMatch[1] !== 'Both') {
          setPurchaseChoice(ctMatch[1].trim())
          setTradeType(getTradeTypeFromContract(ctMatch[1].trim()))
        }
      }
      addJournal(`Fichier importé : ${file.name}`, 'success')
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  const handleDownloadXml = () => {
    const xml = generateXmlFromState()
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

  // Poll Deriv live session trades when connected
  useEffect(() => {
    if (!demoSession?._id) return
    const iv = setInterval(async () => {
      try {
        const [tradesRes, accRes] = await Promise.all([
          derivAPI.getTrades().catch(() => null),
          derivAPI.getAccounts().catch(() => null),
        ])
        if (accRes?.data?.accounts) setDemoAccounts(accRes.data.accounts)
        const all = tradesRes?.data?.trades || []
        const sessTrades = all.filter((t) => String(t.session) === String(demoSession._id) || t.botName === botName)
        if (sessTrades.length > 0) {
          const wins = sessTrades.filter((t) => Number(t.profit) > 0).length
          const losses = sessTrades.filter((t) => Number(t.profit) <= 0).length
          const totalStake = sessTrades.reduce((s, t) => s + Number(t.stake || 0), 0)
          const totalProfit = sessTrades.reduce((s, t) => s + Number(t.profit || 0), 0)
          setSimStats((prev) => ({
            ...prev,
            runs: sessTrades.length,
            wins,
            losses,
            totalStake: +totalStake.toFixed(2),
            totalPayout: +(totalStake + totalProfit).toFixed(2),
            profit: +totalProfit.toFixed(2),
            statusText: `Deriv Live (${sessTrades.length} trades)`,
          }))
          setTransactions(
            sessTrades.slice(0, 40).map((t) => ({
              id: t._id || t.contractId || Math.random(),
              time: t.openedAt ? new Date(t.openedAt).toTimeString().slice(0, 8) : new Date().toTimeString().slice(0, 8),
              type: t.contractType || purchaseChoice,
              market: t.symbol || selectedMarket,
              stake: Number(t.stake || 0),
              profit: Number(t.profit || 0),
              entry: t.entrySpot || '-',
              exit: t.exitSpot || t.status || '-',
            }))
          )
        }
      } catch (_) {}
    }, 3000)
    return () => clearInterval(iv)
  }, [demoSession?._id, botName, purchaseChoice, selectedMarket])

  // Local Smart Risk Martingale simulator when no live Deriv session is attached
  useEffect(() => {
    if (!isRunning || demoSession?._id) {
      if (simTimerRef.current) clearInterval(simTimerRef.current)
      return
    }

    simTimerRef.current = setInterval(() => {
      setLastNotifyBanner({ color: notifyColor, text: notifyMessage || 'Waiting Result' })

      const activeContract = getContractFromPurchase(purchaseChoice, tradeType)
      const baseStake = Math.max(0.35, parseFloat(stake) || 1)
      const tp = parseFloat(takeProfit) || 5
      const sl = parseFloat(stopLoss) || 25
      const tol = parseFloat(resultTolerance) || 0.1
      const factor = Math.max(1, parseFloat(martingaleFactor) || 2.2)
      const startAfterLoss = Math.max(1, parseInt(martingaleStartAfterLoss, 10) || 1)
      const splitCount = Math.max(1, parseInt(martingaleSplit, 10) || 1)
      const maxLevel = Math.max(0, parseInt(martingaleMaxLevel, 10) || 5)
      const maxCompound = Math.max(0, parseInt(compoundLevel, 10) || 0)

      setSimStats((prev) => {
        const tradeStake = Number(prev.currentStake || baseStake)
        const winRateProb = activeContract === 'DIGITDIFF' ? 0.88 : activeContract === 'DIGITOVER' ? 0.68 : 0.56
        const payoutRatio = activeContract === 'CALL' || activeContract === 'PUT' || activeContract === 'DIGITEVEN' || activeContract === 'DIGITODD' ? 0.95 : 0.42
        const isWin = Math.random() < winRateProb
        const tradeProfit = isWin ? +(tradeStake * payoutRatio).toFixed(2) : -tradeStake
        const newProfit = +(prev.profit + tradeProfit).toFixed(2)
        const newRuns = prev.runs + 1
        const newWins = prev.wins + (isWin ? 1 : 0)
        const newLosses = prev.losses + (isWin ? 0 : 1)

        setSimBalance((b) => +(b + tradeProfit).toFixed(2))
        setTransactions((tx) => [
          {
            id: `${Date.now()}-${Math.random()}`,
            time: new Date().toTimeString().slice(0, 8),
            type: activeContract,
            market: selectedMarket,
            stake: tradeStake,
            profit: tradeProfit,
            entry: (1000 + Math.random() * 50).toFixed(2),
            exit: (1000 + Math.random() * 50).toFixed(2),
          },
          ...tx.slice(0, 49),
        ])

        addJournal(
          `#${newRuns} ${selectedMarket} (${activeContract}) Stake $${tradeStake.toFixed(2)} → ${isWin ? `+$${tradeProfit.toFixed(2)} WIN` : `-$${Math.abs(tradeProfit).toFixed(2)} LOSS`}`,
          isWin ? 'success' : 'error'
        )

        // Evaluate Smart Risk parameters for next stake
        let nextConsecLoss = isWin ? 0 : prev.consecutiveLosses + 1
        let nextConsecWin = isWin ? prev.consecutiveWins + 1 : 0
        let nextLevel = prev.martingaleLevel
        let nextStake = baseStake
        let guardStop = false

        if (isWin) {
          if (maxCompound > 0 && nextConsecWin <= maxCompound) {
            nextStake = +(tradeStake + Math.max(0, tradeProfit)).toFixed(2)
          } else {
            nextStake = baseStake
            nextConsecWin = 0
          }
          nextLevel = 0
        } else {
          if (nextConsecLoss >= startAfterLoss) {
            nextLevel = prev.martingaleLevel + 1
            if (maxLevel > 0 && nextLevel > maxLevel) {
              if (stopLossGuard) {
                guardStop = true
              } else if (resetOnMaxLevel) {
                nextLevel = 0
                nextStake = baseStake
              } else {
                nextLevel = maxLevel
                nextStake = +((baseStake * Math.pow(factor, maxLevel)) / splitCount).toFixed(2)
              }
            } else {
              nextStake = +((baseStake * Math.pow(factor, nextLevel)) / splitCount).toFixed(2)
            }
          }
        }

        const hitTp = newProfit + tol >= tp
        const hitSl = newProfit <= -sl
        if (hitTp || hitSl || guardStop) {
          setIsRunning(false)
          const reason = hitTp ? `Take Profit atteint (+$${newProfit})` : guardStop ? 'Martingale Stop Loss Guard déclenché' : `Stop Loss atteint ($${newProfit})`
          addJournal(`${stopMessage || 'Bot Stopped'} — ${reason}`, hitTp ? 'success' : 'error')
          setLastNotifyBanner({ color: hitTp ? 'green' : 'red', text: stopMessage || 'Bot Stopped' })
          return {
            ...prev,
            runs: newRuns,
            wins: newWins,
            losses: newLosses,
            totalStake: +(prev.totalStake + tradeStake).toFixed(2),
            totalPayout: +(prev.totalPayout + (isWin ? tradeStake + tradeProfit : 0)).toFixed(2),
            profit: newProfit,
            currentStake: baseStake,
            martingaleLevel: 0,
            consecutiveLosses: 0,
            consecutiveWins: 0,
            statusText: `${stopMessage || 'Bot Stopped'} (${reason})`,
          }
        }

        return {
          runs: newRuns,
          wins: newWins,
          losses: newLosses,
          totalStake: +(prev.totalStake + tradeStake).toFixed(2),
          totalPayout: +(prev.totalPayout + (isWin ? tradeStake + tradeProfit : 0)).toFixed(2),
          profit: newProfit,
          currentStake: nextStake,
          martingaleLevel: nextLevel,
          consecutiveLosses: nextConsecLoss,
          consecutiveWins: nextConsecWin,
          statusText: `Running (${notifyMessage || 'Waiting Result'}) — Stake $${nextStake.toFixed(2)}`,
        }
      })
    }, 2200)

    return () => {
      if (simTimerRef.current) clearInterval(simTimerRef.current)
    }
  }, [
    isRunning, demoSession?._id, purchaseChoice, tradeType, stake, takeProfit, stopLoss,
    resultTolerance, martingaleFactor, martingaleStartAfterLoss, martingaleSplit,
    martingaleMaxLevel, compoundLevel, resetOnMaxLevel, stopLossGuard, selectedMarket,
    notifyColor, notifyMessage, stopMessage, addJournal,
  ])

  const handleStartStop = async () => {
    if (isRunning) {
      if (demoSession?._id) {
        try {
          await derivAPI.stopSession(demoSession._id)
        } catch (_) {}
        setDemoSession(null)
      }
      setIsRunning(false)
      setLastNotifyBanner({ color: 'red', text: stopMessage || 'Bot Stopped' })
      addJournal(stopMessage || 'Bot Stopped', 'info')
      return
    }

    const baseStake = Math.max(0.35, parseFloat(stake) || 1)
    setSimStats({
      runs: 0,
      wins: 0,
      losses: 0,
      totalStake: 0,
      totalPayout: 0,
      profit: 0,
      currentStake: baseStake,
      martingaleLevel: 0,
      consecutiveLosses: 0,
      consecutiveWins: 0,
      statusText: `Starting ${botName}...`,
    })
    setTransactions([])
    setLastNotifyBanner({ color: notifyColor, text: notifyMessage || 'Waiting Result' })

    // If user has a connected Deriv Demo/Real account, start real Deriv session
    if (selectedDemoId) {
      try {
        const res = await derivAPI.startSession({
          accountId: selectedDemoId,
          botId: currentBotId || 'custom-builder',
          settings: {
            botName,
            contractType: getContractFromPurchase(purchaseChoice, tradeType),
            symbol: selectedMarket,
            initialStake: baseStake,
            takeProfit: parseFloat(takeProfit) || 5,
            stopLoss: parseFloat(stopLoss) || 25,
            martingaleEnabled: parseFloat(martingaleFactor) > 1,
            martingaleMultiplier: parseFloat(martingaleFactor) || 2.2,
            martiStart: parseInt(martingaleStartAfterLoss, 10) || 1,
            maxMartingaleSteps: parseInt(martingaleMaxLevel, 10) || 5,
            duration: parseInt(duration, 10) || 5,
            durationUnit: durationUnit === 'Minutes' ? 'm' : durationUnit === 'Seconds' ? 's' : 't',
            barrier: ['digits_over_under', 'digits_matches_differs'].includes(tradeType) ? String(barrier || '2') : undefined,
          },
        })
        if (res?.data?.session) {
          setDemoSession(res.data.session)
          setIsRunning(true)
          addJournal(`Session Deriv démarrée sur ${selectedMarket} (${getContractFromPurchase(purchaseChoice, tradeType)}, Investment $${baseStake}).`, 'success')
          return
        }
      } catch (err) {
        addJournal(`Passage en simulation locale (${err.response?.data?.error || err.message}).`, 'info')
      }
    }

    // Fallback instant demo simulation
    setIsRunning(true)
    addJournal(`Démo démarrée (${selectedMarket} • Smart Risk ${smartRiskMode} • Investment $${baseStake}).`, 'success')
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
      setPublishFeedback('Robot publié dans le catalogue Deriv des utilisateurs !')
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
  const displayBalance = selectedAcc ? Number(selectedAcc.balance || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : simBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const displayAccountType = selectedAcc ? (selectedAcc.isDemo ? 'Demo account' : 'Real account') : 'Demo account'

  // ════════════════════════════════════════════════════════════════════════
  // WIZARD SCREEN (Captures 1 & 2)
  // ════════════════════════════════════════════════════════════════════════
  if (screen === 'wizard') {
    return (
      <BotCreateWizard
        onCancel={() => setScreen(currentBotId ? 'workspace' : 'lobby')}
        onComplete={handleWizardComplete}
      />
    )
  }

  // ════════════════════════════════════════════════════════════════════════
  // LOBBY SCREEN (My Bots + Create Bot + Shared Read-Only Templates)
  // ════════════════════════════════════════════════════════════════════════
  if (screen === 'lobby') {
    const builderBots = savedBots.filter((b) => !b.isSystem || b.strategyType === 'bot_builder_custom' || b.createdBy)
    const myBots = builderBots.filter((b) => b.isOwner || (user?._id && b.createdBy && String(b.createdBy) === String(user._id)))
    const templateBots = builderBots.filter((b) => b.visibility === 'template' && !myBots.some((m) => String(m._id) === String(b._id)))

    return (
      <div className="rounded-2xl bg-[#f4f6f8] text-slate-900 border border-slate-200 shadow-xl overflow-hidden min-h-[640px] flex flex-col">
        {/* Header */}
        <div className="bg-white border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-700 flex items-center justify-center">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">Bot Builder Studio</h2>
              <p className="text-xs text-slate-500">Créez vos robots visuels Smart Risk ou lancez les templates partagés par la communauté.</p>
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

        {/* Body */}
        <div className="p-6 space-y-6 flex-1">
          {/* Mes Robots */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-800 flex items-center gap-2">
                <span>Mes Robots ({myBots.length})</span>
              </h3>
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
                    Cliquez sur <strong>Create Bot</strong> pour nommer votre robot, choisir sa visibilité (Privé ou Template) et configurer les blocs Smart Risk.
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
                          bot.visibility === 'private'
                            ? 'bg-slate-100 text-slate-700'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}>
                          {bot.visibility === 'private' ? <EyeOff className="w-2.5 h-2.5" /> : <GitFork className="w-2.5 h-2.5" />}
                          {bot.visibility === 'private' ? 'Private' : 'Template'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 line-clamp-2">{bot.description || 'Smart Risk Martingale strategy'}</p>
                      <div className="text-[10px] font-mono text-slate-500 pt-1">
                        {bot.symbols?.[0] || 'R_10'} • {bot.contractType || 'CALL'} • Stake ${bot.defaultSettings?.initialStake ?? 1}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => hydrateFromBot(bot)}
                        className="flex-1 py-1.5 rounded-lg bg-[#1ea463] hover:bg-[#198f55] text-white text-xs font-bold cursor-pointer"
                      >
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

          {/* Templates partagés (View & Run only) */}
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
                      <div className="text-[10px] font-mono text-slate-500">
                        {bot.symbols?.[0] || 'R_10'} • {bot.contractType || 'CALL'} • Stake ${bot.defaultSettings?.initialStake ?? 1}
                      </div>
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

  // ════════════════════════════════════════════════════════════════════════
  // WORKSPACE SCREEN (Captures 3, 4, 5)
  // ════════════════════════════════════════════════════════════════════════
  return (
    <div className="rounded-2xl bg-[#f6f7f9] text-slate-900 border border-slate-200 shadow-2xl overflow-hidden flex flex-col min-h-[820px] font-sans">
      {/* ── 1. TOP BAR HEADER (Capture 3) ─────────────────────────────────── */}
      <div className="bg-white border-b border-slate-200 px-4 py-2 flex flex-wrap items-center justify-between gap-3">
        {/* Left: Back + Bot Name + Cloud Sync + Gear Settings */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setScreen('lobby')}
            title="Retour aux robots"
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <span className="font-extrabold text-sm text-slate-900 truncate max-w-[190px]">{botName}</span>

          {canEdit ? (
            <>
              <button
                type="button"
                onClick={() => handleSaveBot()}
                title={syncStatus === 'saved' ? 'Synchronisé' : 'Cliquer pour enregistrer'}
                className={`p-1 rounded-md hover:bg-slate-100 cursor-pointer ${
                  syncStatus === 'saving'
                    ? 'text-blue-500 animate-pulse'
                    : syncStatus === 'dirty'
                    ? 'text-amber-500'
                    : 'text-slate-400 hover:text-emerald-600'
                }`}
              >
                <Cloud className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowSettingsModal(true)}
                title="Paramètres & Visibilité (Private / Template)"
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

        {/* Center Segmented Tabs: Builder | Monitor | Stats */}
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
                workspaceTab === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Right: Account Balance + Green Start Button */}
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
              <div className="text-[10px] text-slate-500 font-semibold">{displayAccountType}</div>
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

      {/* ── 2. SECONDARY ICON TOOLBAR (Capture 3) ───────────────────────────── */}
      <div className="bg-white border-b border-slate-200 px-4 py-1.5 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-1 text-slate-600">
          {/* Group 1: Toolbox, Sync, Save (+ NEW), Import, Export */}
          <button type="button" onClick={() => setToolboxOpen((v) => !v)} title="Boîte à outils" className="p-1.5 rounded hover:bg-slate-100 cursor-pointer">
            <Bot className="w-4 h-4" />
          </button>
          <button type="button" onClick={generateXmlFromState} title="Synchroniser les blocs" className="p-1.5 rounded hover:bg-slate-100 cursor-pointer">
            <RefreshCw className="w-4 h-4" />
          </button>

          <button
            type="button"
            disabled={!canEdit}
            onClick={() => handleSaveBot()}
            title={canEdit ? 'Enregistrer le robot' : 'Lecture seule'}
            className={`relative p-1.5 rounded hover:bg-slate-100 ${!canEdit ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
          >
            <Save className="w-4 h-4" />
            {hasNewBadge && canEdit && (
              <span className="absolute -top-1 -right-2 px-1 rounded bg-[#1ea463] text-white text-[8px] font-extrabold leading-tight">
                NEW
              </span>
            )}
          </button>

          <input ref={fileInputRef} type="file" accept=".xml,.json" onChange={handleFileSelect} className="hidden" />
          {canEdit && (
            <button type="button" onClick={() => fileInputRef.current?.click()} title="Importer XML / JSON" className="p-1.5 rounded hover:bg-slate-100 cursor-pointer">
              <FolderOpen className="w-4 h-4" />
            </button>
          )}
          <button type="button" onClick={handleDownloadXml} title="Exporter XML" className="p-1.5 rounded hover:bg-slate-100 cursor-pointer">
            <Download className="w-4 h-4" />
          </button>

          <span className="h-4 w-px bg-slate-200 mx-1.5" />

          {/* Group 2: Undo / Redo */}
          <button
            type="button"
            disabled={!canEdit || historyIdxRef.current <= 0}
            onClick={() => {
              if (!canEdit || historyIdxRef.current <= 0) return
              historyIdxRef.current -= 1
              applySnapshot(historyRef.current[historyIdxRef.current])
            }}
            title="Annuler"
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
              applySnapshot(historyRef.current[historyIdxRef.current])
            }}
            title="Rétablir"
            className="p-1.5 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            <Redo className="w-4 h-4" />
          </button>

          <span className="h-4 w-px bg-slate-200 mx-1.5" />

          {/* Group 3: Zoom In, Zoom Out, Reset Zoom, Center */}
          <button type="button" onClick={() => setZoomLevel((z) => Math.min(130, z + 10))} title="Zoom +" className="p-1.5 rounded hover:bg-slate-100 cursor-pointer">
            <ZoomIn className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => setZoomLevel((z) => Math.max(70, z - 10))} title="Zoom -" className="p-1.5 rounded hover:bg-slate-100 cursor-pointer">
            <ZoomOut className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => setZoomLevel(100)} title="Réinitialiser Zoom (100%)" className="p-1.5 rounded hover:bg-slate-100 cursor-pointer">
            <Crosshair className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => setZoomLevel(90)} title="Ajuster à l'écran" className="p-1.5 rounded hover:bg-slate-100 cursor-pointer">
            <Maximize2 className="w-4 h-4" />
          </button>

          <span className="h-4 w-px bg-slate-200 mx-1.5" />

          {/* Group 4: Collapse Blocks, Code XML, Copy */}
          <button type="button" onClick={() => setCollapsedBlocks((c) => !c)} title="Réduire / Développer les blocs" className="p-1.5 rounded hover:bg-slate-100 cursor-pointer">
            <FoldVertical className="w-4 h-4" />
          </button>

          <span className="h-4 w-px bg-slate-200 mx-1.5" />

          <button type="button" onClick={() => setShowCodeModal(true)} title="Voir / Éditer le XML" className="p-1.5 rounded hover:bg-slate-100 cursor-pointer">
            <FileCode className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(generateXmlFromState())
              setCodeCopied(true)
              setTimeout(() => setCodeCopied(false), 1800)
            }}
            title="Copier le code XML"
            className="p-1.5 rounded hover:bg-slate-100 cursor-pointer"
          >
            {codeCopied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setScreen('wizard')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 text-[11px] font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Bot</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setShowPublishModal(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white hover:bg-slate-800 text-[11px] font-bold cursor-pointer"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Catalogue Admin</span>
            </button>
          )}
        </div>
      </div>

      {/* ── 3. MAIN TAB BODY: BUILDER | MONITOR | STATS ────────────────────── */}
      {workspaceTab === 'builder' && (
        <SmartRiskBlockCanvas
          canEdit={canEdit}
          zoomLevel={zoomLevel}
          collapsedBlocks={collapsedBlocks}
          toolboxOpen={toolboxOpen}
          onToggleToolbox={() => setToolboxOpen((v) => !v)}
          searchBlock={searchBlock}
          onSearchBlockChange={setSearchBlock}
          activeCategory={activeCategory}
          onSelectCategory={setActiveCategory}
          onToolboxItemClick={(catId, itemName) => {
            addJournal(`Bloc inspecté/activé (${catId}) : ${itemName}`, 'info')
            if (itemName === 'Smart Risk - Settings') setWorkspaceTab('builder')
          }}
          state={{
            marketCategory, marketSubcat, selectedMarket, tradeType, contractType,
            candleInterval, restartOnError, restartLastTradeOnError, skillMode,
            smartRiskVar, smartRiskMode, stake, takeProfit, stopLoss, compoundLevel,
            martingaleFactor, martingaleStartAfterLoss, martingaleSplit, martingaleMaxLevel,
            resetOnMaxLevel, stopLossGuard, durationUnit, duration, barrier, queryField,
            purchaseChoice, notifyColor, notifySound, notifyMessage, resultTolerance,
            continueQueryField, stopMessage, xmlVariables,
          }}
          setters={{
            setMarketCategory, setMarketSubcat, setSelectedMarket, setTradeType,
            setContractType, setCandleInterval, setRestartOnError, setRestartLastTradeOnError,
            setSkillMode, setSmartRiskVar, setSmartRiskMode, setStake, setTakeProfit,
            setStopLoss, setCompoundLevel, setMartingaleFactor, setMartingaleStartAfterLoss,
            setMartingaleSplit, setMartingaleMaxLevel, setResetOnMaxLevel, setStopLossGuard,
            setDurationUnit, setDuration, setBarrier, setQueryField, setPurchaseChoice,
            setNotifyColor, setNotifySound, setNotifyMessage, setResultTolerance,
            setContinueQueryField, setStopMessage,
          }}
        />
      )}

      {workspaceTab === 'monitor' && (
        <div className="flex-1 bg-[#f6f7f9] p-6 space-y-5 overflow-auto">
          {lastNotifyBanner && (
            <div className={`px-4 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-between ${
              lastNotifyBanner.color === 'green'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : lastNotifyBanner.color === 'red'
                ? 'bg-rose-50 border-rose-300 text-rose-800'
                : 'bg-amber-50 border-amber-300 text-amber-900'
            }`}>
              <span>Notify: &ldquo;{lastNotifyBanner.text}&rdquo;</span>
              <span className="font-mono text-[11px]">{simStats.statusText}</span>
            </div>
          )}

          {/* Smart Risk Live State Bar */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {[
              { label: 'Smart Risk Mode', val: smartRiskMode },
              { label: 'Current Stake', val: `$${Number(simStats.currentStake || stake).toFixed(2)}` },
              { label: 'Martingale Level', val: `${simStats.martingaleLevel} / ${martingaleMaxLevel}` },
              { label: 'Compound Wins', val: `${simStats.consecutiveWins} / ${compoundLevel}` },
              { label: 'Loss Streak (Trigger ' + martingaleStartAfterLoss + ')', val: simStats.consecutiveLosses },
            ].map((item) => (
              <div key={item.label} className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs">
                <div className="text-[10px] font-bold text-slate-400 uppercase">{item.label}</div>
                <div className="text-sm font-extrabold font-mono text-slate-900 mt-1">{item.val}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Transactions table */}
            <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                <span className="font-bold text-xs text-slate-800">Live Transactions ({transactions.length})</span>
                <span className="text-[11px] text-slate-400 font-mono">{selectedMarket} • {getContractFromPurchase(purchaseChoice, tradeType)}</span>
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
                      <tr>
                        <td colSpan="5" className="py-10 text-center text-slate-400 font-sans">
                          Cliquez sur <strong>Start</strong> pour exécuter les blocs et suivre les transactions en direct.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Journal */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-slate-100 font-bold text-xs text-slate-800">Execution Journal</div>
              <div className="p-3 space-y-2 max-h-[380px] overflow-y-auto font-mono text-[11px]">
                {journal.map((j, i) => (
                  <div
                    key={i}
                    className={`p-2 rounded-lg border ${
                      j.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : j.type === 'error'
                        ? 'bg-rose-50 border-rose-200 text-rose-800'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    <span className="text-[10px] opacity-60 mr-1.5">[{j.time}]</span>
                    <span>{j.msg}</span>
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
                <span className="text-emerald-600">{simStats.wins}</span>
                <span className="text-slate-300 mx-1">/</span>
                <span className="text-rose-600">{simStats.losses}</span>
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
              <div className="text-xs text-slate-500 font-semibold">Total Stake / Payout</div>
              <div className="text-lg font-extrabold font-mono text-slate-900 mt-1">
                ${Number(simStats.totalStake).toFixed(2)} / ${Number(simStats.totalPayout).toFixed(2)}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
              <div className="text-xs text-slate-500 font-semibold">Total Profit / Loss</div>
              <div className={`text-2xl font-extrabold font-mono mt-1 ${simStats.profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                {simStats.profit >= 0 ? '+' : ''}${Number(simStats.profit).toFixed(2)}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 max-w-4xl space-y-2 text-xs">
            <h4 className="font-bold text-slate-800">Smart Risk Configuration Summary</h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono text-slate-600 pt-1">
              <div>Investment: <strong className="text-slate-900">${stake}</strong></div>
              <div>Take Profit: <strong className="text-emerald-600">${takeProfit}</strong></div>
              <div>Stop Loss: <strong className="text-rose-600">${stopLoss}</strong></div>
              <div>Martingale Factor: <strong className="text-slate-900">x{martingaleFactor}</strong></div>
              <div>Max Level: <strong className="text-slate-900">{martingaleMaxLevel}</strong></div>
              <div>Reset on Max Level: <strong className="text-slate-900">{resetOnMaxLevel ? 'Yes' : 'No'}</strong></div>
            </div>
          </div>
        </div>
      )}

      {/* ── 4. BOTTOM STATUS BAR (Capture 3) ──────────────────────────────── */}
      <div className="bg-white border-t border-slate-200 px-4 py-1.5 flex items-center justify-between text-[11px] text-slate-500">
        <div className="flex items-center gap-3">
          <span className="font-mono font-bold text-slate-700">V3.14.3</span>
          <span>
            Powered by <strong className="text-rose-500 font-extrabold italic">deriv</strong>
          </span>
        </div>

        <div className="flex items-center gap-3 font-mono">
          <span className={`w-2 h-2 rounded-full ${isRunning ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
          <Bell className="w-3.5 h-3.5 text-slate-500 cursor-pointer" onClick={() => setWorkspaceTab('monitor')} />
          <button type="button" onClick={() => setSoundEnabled((s) => !s)} className="cursor-pointer">
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-slate-500" /> : <VolumeX className="w-3.5 h-3.5 text-slate-400" />}
          </button>
          <Monitor className="w-3.5 h-3.5 text-slate-500 cursor-pointer" onClick={() => setWorkspaceTab('stats')} />
          <span className="inline-flex items-center gap-1 text-emerald-600 font-sans font-bold">
            <Wifi className="w-3.5 h-3.5" />
            <span>Deriv</span>
          </span>
          <span className="text-slate-600">{clockTime}</span>
        </div>
      </div>

      {/* ── MODALS ────────────────────────────────────────────────────────── */}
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
              <div className="flex items-center gap-2 font-bold text-sm">
                <FileCode className="w-4 h-4 text-emerald-600" />
                <span>DBot XML Structure ({botName})</span>
              </div>
              <button type="button" onClick={() => setShowCodeModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              readOnly={!canEdit}
              value={rawCode}
              onChange={(e) => setRawCode(e.target.value)}
              rows={18}
              className="w-full bg-slate-900 text-emerald-300 font-mono text-xs p-3 rounded-xl border border-slate-800 outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(rawCode)
                  setCodeCopied(true)
                  setTimeout(() => setCodeCopied(false), 1800)
                }}
                className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-bold cursor-pointer"
              >
                {codeCopied ? 'Copied!' : 'Copy XML'}
              </button>
              <button
                type="button"
                onClick={() => setShowCodeModal(false)}
                className="px-4 py-2 rounded-lg bg-[#1ea463] text-white text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {showPublishModal && isAdmin && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-bold text-sm">Publier dans le Catalogue Deriv (Admin)</h3>
              <button type="button" onClick={() => setShowPublishModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {publishFeedback && (
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{publishFeedback}</span>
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
              <button type="button" onClick={() => setShowPublishModal(false)} className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold cursor-pointer">
                Annuler
              </button>
              <button
                type="button"
                disabled={publishing}
                onClick={handleAdminPublish}
                className="px-4 py-2 rounded-lg bg-[#1ea463] text-white text-xs font-bold cursor-pointer"
              >
                {publishing ? 'Publication...' : 'Confirmer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
