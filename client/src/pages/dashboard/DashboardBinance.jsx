import React, { useState, useEffect, useRef } from 'react'
import { Navigate, Link, useLocation } from 'react-router-dom'
import { Input } from '../../components/ui/input'
import useStore from '../../store/useStore'
import { binanceAPI, bybitAPI } from '../../lib/api'
import { formatCurrency, formatDate } from '../../lib/utils'
import {
  BN, BnPage, BnCard, BnButton, BnBadge, BnTabs, BinanceLogo, CryptoTicker, pnlColor,
} from '../../components/binance/BinanceKit'
import BinanceConnectGuide from '../../components/guides/BinanceConnectGuide'
import {
  Plus, Trash2, Play, Square, Pause, Settings, Loader2, Check,
  AlertCircle, TrendingUp, Crown, Zap, BarChart3, Activity, Eye, EyeOff,
  ChevronDown, ChevronUp, RefreshCw, Wifi, ShieldCheck, FlaskConical,
  Bot, Coins, Lock, ArrowUpDown, Gauge, Clock,
} from 'lucide-react'

const PLAN_RANK = { free: 0, starter: 1, premium: 1, pro: 2, vip: 3, institutional: 4 }
const TIER_ICON = { free: Zap, starter: TrendingUp, pro: TrendingUp, vip: Crown, institutional: BarChart3 }
const MARKETS = [
  { value: 'both', label: 'Spot + Futures' },
  { value: 'spot', label: 'Spot' },
  { value: 'futures', label: 'Futures' },
]

function BybitLogo({ size = 20 }) {
  return (
    <div
      className="inline-flex items-center justify-center font-black rounded select-none shrink-0"
      style={{
        width: size,
        height: size,
        background: '#F7A600',
        color: '#000',
        fontSize: Math.max(8, Math.floor(size * 0.42)),
        letterSpacing: '-0.5px',
        fontWeight: 900
      }}
      title="Bybit"
    >
      BY
    </div>
  )
}

export default function DashboardBinance() {
  const location = useLocation()
  const { user, platformSettings } = useStore()
  const isOwner = user?.email?.toLowerCase().trim() === 'valdeslando15@gmail.com'
  const isAdmin = isOwner || user?.role === 'admin' || user?.role === 'super_admin'
  const isPublicEnabled = Boolean(platformSettings?.binanceRobotsPublicEnabled || platformSettings?.bybitRobotsPublicEnabled)
  const [tab, setTab] = useState('accounts')
  const [accounts, setAccounts] = useState([])
  const [robots, setRobots] = useState([])
  const [sessions, setSessions] = useState([])
  const [stats, setStats] = useState(null)
  const [trades, setTrades] = useState([])
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState(null)

  const [connectExchange, setConnectExchange] = useState('binance') // 'binance' | 'bybit'
  const [showConnectForm, setShowConnectForm] = useState(false)
  const connectFormRef = useRef(null)
  const launchPanelRef = useRef(null)
  const [connectForm, setConnectForm] = useState({ apiKey: '', apiSecret: '', label: '', market: 'both', isTestnet: true })
  const [showSecret, setShowSecret] = useState(false)
  const [connectLoading, setConnectLoading] = useState(false)

  const [selectedAccount, setSelectedAccount] = useState('')
  const [selectedRobot, setSelectedRobot] = useState('')
  const [launchMarket, setLaunchMarket] = useState('spot')
  const [robotSettings, setRobotSettings] = useState({
    riskPercent: 1,
    maxOpenTrades: 3,
    maxTradesPerDay: 20,
    leverage: 5,
    sizingMode: 'lot',
    lotSize: 0.01,
    fixedNotionalUsd: 10,
    lotMultiplier: 1,
    autoSlTp: true,
    slPercent: 1.5,
    tpPercent: 2.5,
  })
  const [showSettings, setShowSettings] = useState(true)
  const [startLoading, setStartLoading] = useState(false)
  const [editSessionModal, setEditSessionModal] = useState(null)
  const [savingSessionEdit, setSavingSessionEdit] = useState(false)

  const showMsg = (type, text) => { setMessage({ type, text }); setTimeout(() => setMessage(null), 6000) }

  const fetchAll = async () => {
    try {
      const [accsRes, bybitRes, robotsRes, sessRes, statsRes] = await Promise.all([
        binanceAPI.getAccounts(),
        bybitAPI.getAccounts().catch(() => ({ data: { accounts: [] } })),
        binanceAPI.getRobots(),
        binanceAPI.getSessions(),
        binanceAPI.getStats(),
      ])
      const bnAccs = (accsRes.data.accounts || []).map(a => ({ ...a, exchange: 'binance' }))
      const byAccs = (bybitRes?.data?.accounts || []).map(a => ({ ...a, exchange: 'bybit' }))
      setAccounts([...bnAccs, ...byAccs])
      setRobots(robotsRes.data.robots || [])
      setSessions(sessRes.data.sessions || [])
      setStats(statsRes.data.stats || null)
    } catch (err) { console.error('Binance fetch error:', err) }
    finally { setLoading(false) }
  }

  const fetchTrades = async () => {
    try { const r = await binanceAPI.getTrades({ limit: 50 }); setTrades(r.data.trades || []) }
    catch (err) { /* silencieux */ }
  }

  useEffect(() => { fetchAll() }, [])
  useEffect(() => {
    const params = new URLSearchParams(location.search)
    if (params.get('connect') === '1' || params.get('testnet') === '1') {
      const ex = params.get('exchange') === 'bybit' ? 'bybit' : 'binance'
      const mkt = ['spot', 'futures', 'both'].includes(params.get('market')) ? params.get('market') : 'both'
      setTab('accounts')
      setConnectExchange(ex)
      setConnectForm(prev => ({ ...prev, isTestnet: params.get('testnet') !== '0', market: mkt }))
      setShowConnectForm(true)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }, [location.search])

  const openTestnetConnectForm = (ex = 'binance', mkt = 'spot') => {
    setTab('accounts')
    setConnectExchange(ex === 'bybit' ? 'bybit' : 'binance')
    setConnectForm(prev => ({ ...prev, isTestnet: true, market: mkt || 'spot' }))
    setShowConnectForm(true)
    setTimeout(() => {
      connectFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 80)
  }

  useEffect(() => {
    if (showConnectForm && !loading) {
      const t = setTimeout(() => {
        connectFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, 100)
      return () => clearTimeout(t)
    }
  }, [showConnectForm, loading])

  useEffect(() => {
    if (tab === 'robots' && selectedRobot && selectedAccount) {
      const t = setTimeout(() => {
        launchPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, 120)
      return () => clearTimeout(t)
    }
  }, [tab, selectedRobot, selectedAccount])

  useEffect(() => { if (tab === 'trades') fetchTrades() }, [tab])

  useEffect(() => {
    if (!sessions.length) return
    const id = setInterval(() => {
      binanceAPI.getSessions().then(r => setSessions(r.data.sessions || [])).catch(() => {})
      binanceAPI.getStats().then(r => setStats(r.data.stats || null)).catch(() => {})
      if (tab === 'trades') fetchTrades()
    }, 8000)
    return () => clearInterval(id)
  }, [sessions.length, tab])

  const handleConnect = async (e) => {
    e.preventDefault()
    if (!isAdmin && !isPublicEnabled) {
      showMsg('error', 'La connexion aux comptes Binance et Bybit est temporairement réservée aux administrateurs.')
      return
    }
    setConnectLoading(true)
    try {
      if (connectExchange === 'bybit') {
        const res = await bybitAPI.connectAccount({
          apiKey: connectForm.apiKey.trim(),
          apiSecret: connectForm.apiSecret.trim(),
          label: connectForm.label.trim() || 'Mon compte Bybit',
          isTestnet: connectForm.isTestnet,
        })
        showMsg('success', `Compte Bybit « ${res.data.account?.label || 'Bybit'} » connecté ✅`)
      } else {
        const res = await binanceAPI.connectAccount(connectForm)
        showMsg('success', `Compte « ${res.data.account?.label || 'Binance'} » connecté ✅`)
      }
      setShowConnectForm(false)
      setConnectForm({ apiKey: '', apiSecret: '', label: '', market: 'both', isTestnet: true })
      await fetchAll()
    } catch (err) {
      showMsg('error', err.response?.data?.error || 'Connexion échouée. Vérifiez vos clés API.')
    } finally { setConnectLoading(false) }
  }

  const handleDelete = async (id) => {
    const acc = accounts.find(a => a._id === id)
    if (!window.confirm('Supprimer ce compte ? Les robots actifs sur ce compte seront arrêtés.')) return
    try {
      if (acc?.exchange === 'bybit') {
        await bybitAPI.deleteAccount(id)
      } else {
        await binanceAPI.deleteAccount(id)
      }
      showMsg('success', 'Compte supprimé.')
      await fetchAll()
    } catch (err) { showMsg('error', err.response?.data?.error || 'Erreur lors de la suppression.') }
  }

  const handleTest = async (id) => {
    const acc = accounts.find(a => a._id === id)
    try {
      const r = acc?.exchange === 'bybit' ? await bybitAPI.testAccount(id) : await binanceAPI.testAccount(id)
      showMsg(r.data.status === 'active' ? 'success' : 'error',
        r.data.status === 'active' ? 'Connexion OK ✅' : 'Connexion en erreur.')
      await fetchAll()
    } catch (err) { showMsg('error', 'Test de connexion échoué.') }
  }

  const accountHasSpot = (acc) => Boolean(acc?.permissions?.spot)
  const accountHasFutures = (acc) => Boolean(acc?.permissions?.futures || acc?.permissions?.linear)
  const hasConnectedSpot = accounts.some(accountHasSpot)
  const hasConnectedFutures = accounts.some(accountHasFutures)
  const hasActiveTestnetSpot = accounts.some(a => a.isTestnet && accountHasSpot(a))
  const hasActiveTestnetFutures = accounts.some(a => a.isTestnet && accountHasFutures(a))

  const canUseRobot = (tier) => {
    const plan = user?.subscription?.plan || 'free'
    return (PLAN_RANK[plan] || 0) >= (PLAN_RANK[tier] || 0)
  }

  const getRobotAccess = (robot) => {
    const mkts = Array.isArray(robot?.markets) && robot.markets.length ? robot.markets : ['spot']
    const supportsSpot = mkts.includes('spot')
    const supportsFutures = mkts.includes('futures')
    const isFuturesOnly = supportsFutures && !supportsSpot

    // Robots 100% Futures : restent bloqués jusqu'à la connexion d'un compte Futures (réel ou Testnet Futures)
    if (isFuturesOnly) {
      if (!hasConnectedFutures) {
        return {
          allowed: false,
          reason: 'Compte Binance Futures (ou Testnet Futures) requis',
        }
      }
      const futuresUnlocked = isAdmin || Boolean(platformSettings?.allRobotsFree) || hasActiveTestnetFutures || canUseRobot(robot.tier)
      if (!futuresUnlocked) {
        return {
          allowed: false,
          reason: `Abonnement ${robot.planRequired?.toUpperCase()} requis`,
        }
      }
      return { allowed: true, reason: '' }
    }

    // Robots Spot & Spot/Futures : débloqués pour tester dès qu'un compte Testnet Spot est connecté
    const spotUnlocked =
      isAdmin ||
      Boolean(platformSettings?.allRobotsFree) ||
      hasActiveTestnetSpot ||
      (supportsFutures && hasActiveTestnetFutures) ||
      canUseRobot(robot.tier)

    if (!spotUnlocked) {
      return {
        allowed: false,
        reason: `Abonnement ${robot.planRequired?.toUpperCase()} requis`,
      }
    }
    return { allowed: true, reason: '' }
  }

  const selectRobot = (robot) => {
    const access = getRobotAccess(robot)
    if (!access.allowed) {
      showMsg('error', access.reason)
      return
    }

    const mkts = Array.isArray(robot?.markets) && robot.markets.length ? robot.markets : ['spot']
    const supportsSpot = mkts.includes('spot')
    const supportsFutures = mkts.includes('futures')
    const isFuturesOnly = supportsFutures && !supportsSpot

    let targetAcc = accounts.find(a => a._id === selectedAccount) || null
    if (isFuturesOnly) {
      if (!accountHasFutures(targetAcc)) {
        targetAcc = accounts.find(accountHasFutures) || targetAcc
      }
    } else if (supportsSpot) {
      if (!targetAcc || (!accountHasSpot(targetAcc) && !(supportsFutures && accountHasFutures(targetAcc)))) {
        targetAcc = accounts.find(accountHasSpot) || accounts.find(accountHasFutures) || accounts[0] || null
      }
    }

    if (targetAcc && targetAcc._id !== selectedAccount) {
      setSelectedAccount(targetAcc._id)
    }

    if (isFuturesOnly) {
      setLaunchMarket('futures')
    } else if (targetAcc && accountHasSpot(targetAcc)) {
      setLaunchMarket('spot')
    } else if (targetAcc && accountHasFutures(targetAcc) && supportsFutures) {
      setLaunchMarket('futures')
    } else {
      setLaunchMarket(mkts[0] || 'spot')
    }

    setSelectedRobot(robot.key)
    setTimeout(() => {
      launchPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 90)
  }

  const handleStartRobot = async () => {
    if (!selectedAccount || !selectedRobot) return
    const selectedAccObj = accounts.find(a => a._id === selectedAccount)
    if (!isAdmin && !isPublicEnabled && !selectedAccObj?.isTestnet) {
      showMsg('error', 'Les robots Binance & Bybit en réel sont réservés à l\'administrateur. Utilisez un compte Testnet pour tester gratuitement.')
      return
    }
    setStartLoading(true)
    try {
      const robot = robots.find(r => r.key === selectedRobot)
      const payload = {
        accountId: selectedAccount,
        robotKey: selectedRobot,
        market: launchMarket,
        settings: {
          exchange: selectedAccObj?.exchange || 'binance',
          symbols: robot?.symbols || [],
          timeframe: robot?.timeframe || '5m',
          maxOpenTrades: robotSettings.maxOpenTrades,
          leverage: launchMarket === 'futures' ? robotSettings.leverage : 1,
          sizingMode: robotSettings.sizingMode,
          lotSize: robotSettings.sizingMode === 'lot' ? Number(robotSettings.lotSize || 0.01) : 0.01,
          fixedNotionalUsd: robotSettings.sizingMode === 'fixed' ? robotSettings.fixedNotionalUsd : undefined,
          lotMultiplier: robotSettings.sizingMode === 'multiplier' ? robotSettings.lotMultiplier : undefined,
          autoSlTp: Boolean(robotSettings.autoSlTp),
          slPercent: Number(robotSettings.slPercent || 1.5),
          tpPercent: Number(robotSettings.tpPercent || 2.5),
        },
        risk: {
          riskPercent: robotSettings.riskPercent,
          maxTradesPerDay: Number(robotSettings.maxTradesPerDay || 20),
        },
      }
      await binanceAPI.startSession(payload)
      showMsg('success', 'Robot lancé 🚀')
      setSelectedRobot('')
      setTab('sessions')
      await fetchAll()
    } catch (err) { showMsg('error', err.response?.data?.error || 'Erreur au démarrage.') }
    finally { setStartLoading(false) }
  }

  const handleSaveSessionEdit = async (e) => {
    e.preventDefault()
    if (!editSessionModal) return
    setSavingSessionEdit(true)
    try {
      await binanceAPI.updateSessionSettings(editSessionModal.sessionId, {
        sizingMode: editSessionModal.sizingMode,
        lotSize: Number(editSessionModal.lotSize || 0.01),
        autoSlTp: Boolean(editSessionModal.autoSlTp),
        slPercent: Number(editSessionModal.slPercent || 1.5),
        tpPercent: Number(editSessionModal.tpPercent || 2.5),
        maxTradesPerDay: Number(editSessionModal.maxTradesPerDay || 20),
        maxOpenTrades: Number(editSessionModal.maxOpenTrades || 3),
        leverage: Number(editSessionModal.leverage || 5),
      })
      showMsg('success', 'Paramètres Lot, SL & TP mis à jour ✅')
      setEditSessionModal(null)
      await fetchAll()
    } catch (err) {
      showMsg('error', err.response?.data?.error || 'Erreur lors de la mise à jour.')
    } finally {
      setSavingSessionEdit(false)
    }
  }

  const handleStop = async (id) => {
    try { await binanceAPI.stopSession(id); showMsg('success', 'Robot arrêté.'); await fetchAll() }
    catch (err) { showMsg('error', 'Erreur à l\'arrêt.') }
  }
  const handlePause = async (id) => {
    try { await binanceAPI.pauseSession(id); await fetchAll() }
    catch (err) { showMsg('error', 'Erreur.') }
  }
  const handleResume = async (id) => {
    try { await binanceAPI.resumeSession(id); await fetchAll() }
    catch (err) { showMsg('error', 'Erreur.') }
  }
  const handleCloseTrade = async (tradeId) => {
    try {
      await binanceAPI.closeTrade(tradeId)
      showMsg('success', 'Position clôturée ✅')
      await fetchAll()
      if (tab === 'trades') await fetchTrades()
    } catch (err) {
      showMsg('error', err.response?.data?.error || 'Erreur lors de la clôture.')
    }
  }

  const selectedRobotObj = robots.find(r => r.key === selectedRobot)
  const selectedAccountObj = accounts.find(a => a._id === selectedAccount) || null
  const winRate = (s) => (s?.totalTrades > 0 ? ((s.wins / s.totalTrades) * 100).toFixed(0) : 0)

  const tabs = [
    { id: 'accounts', label: 'Comptes', icon: Wifi },
    { id: 'robots', label: 'Robots crypto', icon: Bot },
    { id: 'sessions', label: 'Sessions', icon: Play, count: sessions.length },
    { id: 'trades', label: 'Trades', icon: ArrowUpDown },
    { id: 'stats', label: 'Performances', icon: TrendingUp },
  ]

  if (loading) return (
    <BnPage><div className="flex items-center justify-center py-24"><Loader2 className="h-8 w-8 animate-spin" style={{ color: BN.yellow }} /></div></BnPage>
  )

  const sub = (s) => ({ color: BN.sub })

  return (
    <BnPage>
      <div className="space-y-5">
        {/* ── HERO ── */}
        <BnCard className="overflow-hidden">
          <div className="p-5 sm:p-6" style={{ background: `linear-gradient(135deg, ${BN.surface} 0%, ${BN.surface2} 100%)` }}>
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div className="flex items-start gap-4">
                <div className="shrink-0 flex items-center gap-1.5 p-2 rounded-2xl" style={{ background: `${BN.yellow}1A` }}>
                  <BinanceLogo size={34} />
                  <BybitLogo size={34} />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1 className="text-2xl font-bold" style={{ color: BN.text }}>Binance &amp; Bybit Trading</h1>
                    <BnBadge color={BN.yellow}>Binance Crypto</BnBadge>
                    <span className="text-xs px-2 py-0.5 rounded font-bold" style={{ background: '#F7A60026', color: '#F7A600' }}>Bybit Crypto + Forex</span>
                  </div>
                  <p className="text-sm mt-1 max-w-xl" style={{ color: BN.sub }}>
                    Des <strong style={{ color: BN.text }}>robots automatiques</strong> qui tradent vos comptes <strong style={{ color: BN.yellow }}>Binance</strong> et <strong style={{ color: '#F7A600' }}>Bybit</strong> —
                    <strong style={{ color: BN.green }}> Spot</strong>, <strong style={{ color: BN.green }}> Futures</strong> et <strong style={{ color: BN.green }}> Forex Bybit</strong>. Mêmes stratégies algorithmiques, connexions sécurisées indépendantes.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <BnButton variant="dark" size="sm" onClick={fetchAll}><RefreshCw className="h-4 w-4" /> Actualiser</BnButton>
                <BnButton
                  variant="primary"
                  size="sm"
                  disabled={!isAdmin && !isPublicEnabled}
                  className={!isAdmin && !isPublicEnabled ? 'opacity-60 cursor-not-allowed' : ''}
                  onClick={() => {
                    if (isAdmin || isPublicEnabled) setShowConnectForm(!showConnectForm)
                  }}
                  title={!isAdmin && !isPublicEnabled ? 'Phase de finalisation réservée aux administrateurs' : ''}
                >
                  <Plus className="h-4 w-4" /> Connecter un compte {!isAdmin && !isPublicEnabled ? '(Bientôt)' : ''}
                </BnButton>
              </div>
            </div>

            {/* Ticker live crypto */}
            <div className="mt-4">
              <CryptoTicker compact />
            </div>

            {/* Bandeau confiance */}
            <div className="mt-4 flex items-center gap-x-5 gap-y-1.5 flex-wrap text-xs" style={{ color: BN.sub }}>
              <span className="flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5" style={{ color: BN.green }} /> Clés API chiffrées AES-256-GCM</span>
              <span className="flex items-center gap-1.5"><Lock className="h-3.5 w-3.5" style={{ color: BN.green }} /> Retrait désactivé (lecture + trading)</span>
              <span className="flex items-center gap-1.5"><Coins className="h-3.5 w-3.5" style={{ color: BN.yellow }} /> Vos fonds restent sur vos exchanges</span>
            </div>
          </div>
        </BnCard>

        {/* Bannière Mode Testeur Admin */}
        {isAdmin && !isPublicEnabled && (
          <div className="p-3.5 rounded-xl border border-purple-500/40 bg-purple-950/30 flex items-center justify-between text-xs text-purple-200">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-purple-400 shrink-0" />
              <span><strong>Mode Testeur Administrateur :</strong> Vous avez l'accès exclusif pour tester ces robots. Vous pouvez les activer pour les utilisateurs à tout moment dans <strong>/admin</strong> (onglet Paramètres).</span>
            </div>
          </div>
        )}

        {/* Bannière Bientôt disponible pour les utilisateurs */}
        {!isAdmin && !isPublicEnabled && (
          <div className="p-6 rounded-2xl border border-amber-500/40 bg-gradient-to-r from-amber-950/40 via-slate-900 to-slate-950 text-center space-y-3">
            <div className="inline-flex p-3 rounded-2xl bg-amber-500/10 text-amber-400">
              <Clock className="w-8 h-8" />
            </div>
            <h2 className="text-lg font-bold text-white">Robots Binance &amp; Bybit — Bientôt Disponibles</h2>
            <p className="text-sm text-slate-400 max-w-xl mx-auto">
              Nos développeurs travaillent encore sur le calibrage des stratégies Binance &amp; Bybit afin de vous garantir une rentabilité maximale. Seul l'administrateur y a accès pour la phase de test.
            </p>
            <div className="pt-1">
              <Link to="/dashboard/deriv">
                <BnButton variant="primary" size="sm">
                  Utiliser les Robots Deriv SmartTrader (100% Fonctionnels) →
                </BnButton>
              </Link>
            </div>
          </div>
        )}

        {/* ── Stats rapides ── */}
        {stats && (
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            {[
              { label: 'P&L Total', value: formatCurrency(stats.totalPnl), color: pnlColor(stats.totalPnl) },
              { label: 'P&L du jour', value: formatCurrency(stats.dailyPnl), color: pnlColor(stats.dailyPnl) },
              { label: 'Win Rate', value: `${stats.winRate || 0}%`, color: BN.yellow },
              { label: 'Trades', value: stats.trades || 0, color: BN.text },
              { label: 'Positions ouv.', value: stats.openPositions || 0, color: BN.green },
              { label: 'Drawdown max', value: formatCurrency(stats.maxDrawdown), color: BN.red },
            ].map((s, i) => (
              <BnCard key={i}><div className="p-3 text-center">
                <p className="text-[11px] mb-1" style={{ color: BN.sub }}>{s.label}</p>
                <p className="text-base font-bold" style={{ color: s.color }}>{s.value}</p>
              </div></BnCard>
            ))}
          </div>
        )}

        {/* ── Message ── */}
        {message && (
          <div className="p-3 rounded-lg flex items-center gap-2 text-sm"
            style={{ background: message.type === 'success' ? `${BN.green}1A` : `${BN.red}1A`, color: message.type === 'success' ? BN.green : BN.red }}>
            {message.type === 'success' ? <Check className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
            {message.text}
          </div>
        )}

        {/* ── Formulaire de connexion ── */}
        {showConnectForm && (
          <div ref={connectFormRef}>
          <BnCard style={{ borderColor: connectExchange === 'bybit' ? '#F7A600' : BN.yellow }}>
            <div className="p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <h3 className="text-base font-semibold flex items-center gap-2" style={{ color: BN.text }}>
                  {connectExchange === 'bybit' ? <BybitLogo size={22} /> : <BinanceLogo size={22} />}
                  Connecter un compte {connectExchange === 'bybit' ? 'Bybit (Crypto + Forex)' : 'Binance (Crypto)'}
                </h3>
                <div className="flex gap-1 p-1 rounded-lg self-start sm:self-auto" style={{ background: BN.surface2 }}>
                  <button
                    type="button"
                    onClick={() => { setConnectExchange('binance'); setConnectForm(f => ({ ...f, label: '' })) }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all"
                    style={{
                      background: connectExchange === 'binance' ? BN.yellow : 'transparent',
                      color: connectExchange === 'binance' ? '#000' : BN.sub,
                    }}
                  >
                    <BinanceLogo size={14} /> Binance
                  </button>
                  <button
                    type="button"
                    onClick={() => { setConnectExchange('bybit'); setConnectForm(f => ({ ...f, label: '' })) }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all"
                    style={{
                      background: connectExchange === 'bybit' ? '#F7A600' : 'transparent',
                      color: connectExchange === 'bybit' ? '#000' : BN.sub,
                    }}
                  >
                    <BybitLogo size={14} /> Bybit
                  </button>
                </div>
              </div>

              <form onSubmit={handleConnect} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="text-sm font-medium mb-1.5 block" style={{ color: BN.text }}>
                      Clé API (API Key {connectExchange === 'bybit' ? 'Bybit' : 'Binance'})
                    </label>
                    <BnInput
                      placeholder={connectExchange === 'bybit' ? 'Votre API Key Bybit' : 'Votre API Key Binance'}
                      value={connectForm.apiKey}
                      onChange={e => setConnectForm({ ...connectForm, apiKey: e.target.value })}
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-sm font-medium mb-1.5 block" style={{ color: BN.text }}>
                      Clé secrète (API Secret {connectExchange === 'bybit' ? 'Bybit' : 'Binance'})
                    </label>
                    <div className="relative">
                      <BnInput
                        type={showSecret ? 'text' : 'password'}
                        placeholder={connectExchange === 'bybit' ? 'Votre API Secret Bybit' : 'Votre API Secret Binance'}
                        value={connectForm.apiSecret}
                        onChange={e => setConnectForm({ ...connectForm, apiSecret: e.target.value })}
                        required
                      />
                      <button type="button" onClick={() => setShowSecret(!showSecret)} className="absolute right-3 top-1/2 -translate-y-1/2" style={{ color: BN.sub }}>
                        {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-1.5 block" style={{ color: BN.text }}>Surnom <span style={{ color: BN.sub }}>(optionnel)</span></label>
                    <BnInput
                      placeholder={connectExchange === 'bybit' ? 'Mon compte Bybit' : 'Mon compte Binance'}
                      value={connectForm.label}
                      onChange={e => setConnectForm({ ...connectForm, label: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-1.5 block" style={{ color: BN.text }}>Marché</label>
                    {connectExchange === 'bybit' ? (
                      <div className="flex h-10 items-center px-3 rounded-lg text-sm" style={{ background: BN.surface2, color: BN.text, border: `1px solid ${BN.border}` }}>
                        Unified (Spot + Futures + Forex)
                      </div>
                    ) : (
                      <select value={connectForm.market} onChange={e => setConnectForm({ ...connectForm, market: e.target.value })}
                        className="flex h-10 w-full rounded-lg px-3 text-sm outline-none"
                        style={{ background: BN.surface2, color: BN.text, border: `1px solid ${BN.border}` }}>
                        {MARKETS.map(m => <option key={m.value} value={m.value} style={{ background: BN.surface2 }}>{m.label}</option>)}
                      </select>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3 flex-wrap">
                  <button type="button" onClick={() => setConnectForm({ ...connectForm, isTestnet: true })}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors"
                    style={{
                      border: `2px solid ${connectForm.isTestnet ? (connectExchange === 'bybit' ? '#F7A600' : BN.yellow) : BN.border}`,
                      color: connectForm.isTestnet ? (connectExchange === 'bybit' ? '#F7A600' : BN.yellow) : BN.sub,
                      background: connectForm.isTestnet ? `${BN.yellow}10` : 'transparent'
                    }}>
                    <FlaskConical className="h-4 w-4" /> Testnet (recommandé pour tester)
                  </button>
                  <button type="button" onClick={() => setConnectForm({ ...connectForm, isTestnet: false })}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors"
                    style={{
                      border: `2px solid ${!connectForm.isTestnet ? BN.green : BN.border}`,
                      color: !connectForm.isTestnet ? BN.green : BN.sub,
                      background: !connectForm.isTestnet ? `${BN.green}10` : 'transparent'
                    }}>
                    <Wifi className="h-4 w-4" /> Live (argent réel)
                  </button>
                </div>

                <div className="p-3 rounded-lg text-xs space-y-1" style={{ background: `${BN.yellow}0D`, border: `1px solid ${BN.yellow}33`, color: BN.sub }}>
                  <p>🔒 Vos clés sont <strong style={{ color: BN.text }}>chiffrées (AES-256-GCM)</strong> et jamais affichées en clair.</p>
                  {connectExchange === 'bybit' ? (
                    <>
                      <p>⚠️ Bybit : Dans <strong style={{ color: BN.text }}>Bybit &gt; Profil &gt; API Management &gt; Créer clé (Transactions Système)</strong>.</p>
                      <p>Activez <strong style={{ color: BN.text }}>Lecture et Écriture</strong> sur <strong style={{ color: BN.text }}>Contrats (Linear)</strong> et <strong style={{ color: BN.text }}>Spot</strong>. Gardez <strong style={{ color: BN.red }}>Retrait décoché</strong>.</p>
                      {connectForm.isTestnet && <p>🧪 Bybit Testnet : créez vos clés sur <strong style={{ color: '#F7A600' }}>testnet.bybit.com</strong>.</p>}
                    </>
                  ) : (
                    <>
                      <p>⚠️ Binance : Activez uniquement <strong style={{ color: BN.text }}>Lecture</strong> et <strong style={{ color: BN.text }}>Trading Spot/Futures</strong>. La permission <strong style={{ color: BN.text }}>Retrait</strong> doit rester <strong style={{ color: BN.red }}>désactivée</strong>.</p>
                      {connectForm.isTestnet && <p>🧪 Binance Testnet : clés sur <strong style={{ color: BN.yellow }}>testnet.binance.vision</strong> / <strong style={{ color: BN.yellow }}>testnet.binancefuture.com</strong>.</p>}
                    </>
                  )}
                </div>

                <div className="flex gap-2">
                  <BnButton type="submit" variant="primary" disabled={connectLoading}>
                    {connectLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wifi className="h-4 w-4" />}
                    Connecter &amp; tester {connectExchange === 'bybit' ? 'Bybit' : 'Binance'}
                  </BnButton>
                  <BnButton type="button" variant="ghost" onClick={() => setShowConnectForm(false)}>Annuler</BnButton>
                </div>
              </form>
            </div>
          </BnCard>
          </div>
        )}

        {/* ── Tabs ── */}
        <BnTabs tabs={tabs} active={tab} onChange={setTab} />

        {/* ── Comptes ── */}
        {tab === 'accounts' && (
          <div className="space-y-4">
            {accounts.length === 0 ? (
              <BnCard><div className="py-16 text-center px-4">
                <div className="inline-flex rounded-2xl p-4 mb-4 gap-3 items-center" style={{ background: `${BN.yellow}14` }}>
                  <BinanceLogo size={36} />
                  <BybitLogo size={36} />
                </div>
                <h3 className="text-lg font-semibold mb-2" style={{ color: BN.text }}>Aucun compte connecté</h3>
                <p className="text-sm mb-5 max-w-md mx-auto" style={{ color: BN.sub }}>Connectez votre compte Binance ou Bybit via vos clés API pour laisser les robots trader automatiquement à votre place.</p>
                <div className="flex items-center justify-center gap-3 flex-wrap">
                  <BnButton
                    variant="primary"
                    disabled={!isAdmin && !isPublicEnabled}
                    className={!isAdmin && !isPublicEnabled ? 'opacity-60 cursor-not-allowed' : ''}
                    onClick={() => {
                      if (isAdmin || isPublicEnabled) {
                        setConnectExchange('binance')
                        setShowConnectForm(true)
                      }
                    }}
                  >
                    <Plus className="h-4 w-4" /> Connecter Binance {!isAdmin && !isPublicEnabled ? '(Bientôt)' : ''}
                  </BnButton>
                  <button
                    disabled={!isAdmin && !isPublicEnabled}
                    onClick={() => {
                      if (isAdmin || isPublicEnabled) {
                        setConnectExchange('bybit')
                        setShowConnectForm(true)
                      }
                    }}
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${!isAdmin && !isPublicEnabled ? 'opacity-60 cursor-not-allowed' : ''}`}
                    style={{ background: '#F7A600', color: '#000' }}
                  >
                    <Plus className="h-4 w-4" /> Connecter Bybit {!isAdmin && !isPublicEnabled ? '(Bientôt)' : ''}
                  </button>
                </div>
              </div></BnCard>
            ) : null}

            {/* Guide illustré (Testnet & Live) */}
            {accounts.length === 0 ? (
              <BinanceConnectGuide variant="full" initialExchange="binance_testnet" onOpenTestnetConnect={openTestnetConnectForm} />
            ) : (
              <BinanceConnectGuide variant="compact" initialExchange="binance_testnet" onOpenTestnetConnect={openTestnetConnectForm} />
            )}

            {accounts.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {accounts.map(acc => {
                  const isBybit = acc.exchange === 'bybit'
                  return (
                    <BnCard key={acc._id} style={{ borderColor: isBybit ? '#F7A60033' : BN.border }}>
                      <div className="p-5">
                        <div className="flex items-start justify-between mb-4">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ background: isBybit ? '#F7A60020' : `${BN.yellow}1A` }}>
                              {isBybit ? <BybitLogo size={22} /> : <BinanceLogo size={22} />}
                            </div>
                            <div>
                              <div className="flex items-center gap-1.5">
                                <p className="font-semibold text-sm" style={{ color: BN.text }}>{acc.label || (isBybit ? 'Bybit' : 'Binance')}</p>
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded" style={{ background: isBybit ? '#F7A60022' : `${BN.yellow}22`, color: isBybit ? '#F7A600' : BN.yellow }}>
                                  {isBybit ? 'BYBIT' : 'BINANCE'}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="text-xs capitalize" style={{ color: BN.sub }}>{acc.market || 'Unified'}</span>
                                {acc.isTestnet
                                  ? <BnBadge color={BN.yellow}><FlaskConical className="h-2.5 w-2.5" />Testnet</BnBadge>
                                  : <BnBadge color={BN.green}>Live</BnBadge>}
                              </div>
                            </div>
                          </div>
                          <BnBadge color={acc.status === 'active' ? BN.green : BN.sub}>
                            {acc.status === 'active' ? 'Actif' : acc.status || 'inactif'}
                          </BnBadge>
                        </div>
                        <div className="grid grid-cols-2 gap-2 mb-4">
                          <div className="p-2 rounded-lg" style={{ background: BN.surface2 }}>
                            <p className="text-xs" style={{ color: BN.sub }}>Spot USDT</p>
                            <p className="font-semibold text-sm" style={{ color: BN.text }}>{formatCurrency(acc.spotUSDT || 0)}</p>
                          </div>
                          <div className="p-2 rounded-lg" style={{ background: BN.surface2 }}>
                            <p className="text-xs" style={{ color: BN.sub }}>{isBybit ? 'Linear / Forex USDT' : 'Futures USDT'}</p>
                            <p className="font-semibold text-sm" style={{ color: BN.text }}>{formatCurrency(acc.futuresUSDT || 0)}</p>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1 mb-4">
                          {acc.permissions?.spot && <BnBadge color={BN.green}>Spot ✓</BnBadge>}
                          {(acc.permissions?.futures || acc.permissions?.linear) && <BnBadge color={BN.green}>{isBybit ? 'Linear/Forex ✓' : 'Futures ✓'}</BnBadge>}
                          {acc.permissions?.withdraw === false && <BnBadge color={BN.green}>Retrait off ✓</BnBadge>}
                        </div>
                        <div className="flex gap-2">
                          <BnButton variant="primary" size="sm" className="flex-1" onClick={() => { setSelectedAccount(acc._id); setTab('robots') }}>
                            <Play className="h-3 w-3" /> Lancer Robot
                          </BnButton>
                          <BnButton variant="dark" size="sm" onClick={() => handleTest(acc._id)} title="Tester la connexion"><RefreshCw className="h-3 w-3" /></BnButton>
                          <BnButton variant="danger" size="sm" onClick={() => handleDelete(acc._id)}><Trash2 className="h-3 w-3" /></BnButton>
                        </div>
                      </div>
                    </BnCard>
                  )
                })}
              </div>
            )}
          </div>
        )}


        {/* ── Robots ── */}
        {tab === 'robots' && (
          <div className="space-y-5">
            <div className="flex items-center gap-2 text-sm" style={{ color: BN.sub }}>
              <Bot className="h-4 w-4" style={{ color: BN.yellow }} />
              Chaque robot trade des <strong style={{ color: BN.text }}>paires crypto Binance</strong> (USDT) en automatique selon sa stratégie.
            </div>
            {accounts.length === 0 && (
              <div className="space-y-2">
                <div className="p-3 rounded-lg text-sm flex items-center gap-2" style={{ background: `${BN.yellow}12`, color: BN.yellow }}>
                  <AlertCircle className="h-4 w-4" /> Connecte d'abord un compte Binance pour pouvoir lancer un robot.
                </div>
                <BinanceConnectGuide variant="compact" />
              </div>
            )}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {robots.map(robot => {
                const Icon = TIER_ICON[robot.tier] || Zap
                const access = getRobotAccess(robot)
                const canUse = access.allowed
                const isSelected = selectedRobot === robot.key
                const mkts = Array.isArray(robot.markets) && robot.markets.length ? robot.markets : ['spot']
                const isFuturesOnly = mkts.includes('futures') && !mkts.includes('spot')
                return (
                  <BnCard key={robot.key} hover={canUse}
                    style={{ borderColor: isSelected ? BN.yellow : BN.border, opacity: canUse ? 1 : 0.6 }}
                    onClick={() => selectRobot(robot)}>
                    <div className="p-5">
                      <div className="flex items-start justify-between mb-3">
                        <div className="w-12 h-12 rounded-xl flex items-center justify-center" style={{ background: `${BN.yellow}1A` }}>
                          <Icon className="h-6 w-6" style={{ color: BN.yellow }} />
                        </div>
                        <div className="flex items-center gap-2">
                          <BnBadge color={BN.yellow}>{robot.badge}</BnBadge>
                          {isSelected && <Check className="h-4 w-4" style={{ color: BN.yellow }} />}
                          {!canUse && <Lock className="h-4 w-4" style={{ color: BN.sub }} />}
                        </div>
                      </div>
                      <h3 className="font-bold mb-2" style={{ color: BN.text }}>{robot.name}</h3>
                      <div className="grid grid-cols-3 gap-2 mb-3">
                        <Metric label="Win Rate" value={robot.winRate} color={BN.green} />
                        <Metric label="Marché" value={mkts.join('/')} color={isFuturesOnly && !hasConnectedFutures ? BN.sub : BN.yellow} upper />
                        <Metric label="Capital min" value={`$${robot.minCapital}`} color={BN.text} />
                      </div>
                      <div className="flex flex-wrap gap-1 mb-3">
                        {(robot.symbols || []).slice(0, 3).map(s => (
                          <span key={s} className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold" style={{ background: BN.surface2, color: BN.yellow }}>{s}</span>
                        ))}
                        {(robot.symbols || []).length > 3 && <span className="px-1.5 py-0.5 rounded text-[10px]" style={{ background: BN.surface2, color: BN.sub }}>+{robot.symbols.length - 3}</span>}
                        <span className="px-1.5 py-0.5 rounded text-[10px]" style={{ background: BN.surface2, color: BN.sub }}>{robot.timeframe}</span>
                      </div>
                      <div className="text-xs" style={{ color: BN.sub }}>Stratégie : <span style={{ color: BN.text }} className="font-medium">{robot.strategy}</span></div>
                      {!canUse && (
                        <div className="mt-2 text-xs font-medium flex items-center gap-1" style={{ color: BN.yellow }}>
                          <Lock className="h-3 w-3 shrink-0" />
                          <span>{access.reason}</span>
                        </div>
                      )}
                      {canUse && hasActiveTestnetSpot && !isFuturesOnly && !hasConnectedFutures && mkts.includes('futures') && (
                        <div className="mt-2 text-[11px] font-medium" style={{ color: BN.green }}>
                          ✓ Débloqué en mode Testnet Spot
                        </div>
                      )}
                    </div>
                  </BnCard>
                )
              })}
            </div>

            {/* Panneau de lancement */}
            <div ref={launchPanelRef}>
            {selectedRobot && selectedAccount && selectedRobotObj && (
              <BnCard style={{ borderColor: BN.green }}>
                <div className="p-5">
                  <h3 className="font-semibold mb-4 text-sm" style={{ color: BN.text }}>Lancer le robot sur le compte sélectionné</h3>
                  <div className="flex items-center gap-3 mb-4 flex-wrap">
                    {accounts.length > 1 ? (
                      <select
                        value={selectedAccount}
                        onChange={(e) => {
                          const nextAcc = accounts.find(a => a._id === e.target.value)
                          setSelectedAccount(e.target.value)
                          if (nextAcc && launchMarket === 'futures' && !accountHasFutures(nextAcc) && accountHasSpot(nextAcc)) {
                            setLaunchMarket('spot')
                          } else if (nextAcc && launchMarket === 'spot' && !accountHasSpot(nextAcc) && accountHasFutures(nextAcc)) {
                            setLaunchMarket('futures')
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg text-sm outline-none"
                        style={{ background: BN.surface2, color: BN.text, border: `1px solid ${BN.border}` }}
                      >
                        {accounts.map(a => (
                          <option key={a._id} value={a._id}>
                            {a.label || (a.exchange === 'bybit' ? 'Bybit' : 'Binance')} {a.isTestnet ? '(Testnet)' : '(Live)'} — {[accountHasSpot(a) ? 'Spot' : null, accountHasFutures(a) ? 'Futures' : null].filter(Boolean).join('/') || 'Compte'}
                          </option>
                        ))}
                      </select>
                    ) : (
                      accounts.filter(a => a._id === selectedAccount).map(a => (
                        <div key={a._id} className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm" style={{ background: BN.surface2, color: BN.text }}>
                          <BinanceLogo size={16} /> {a.label || 'Binance'} {a.isTestnet && <span className="text-[10px]" style={{ color: BN.yellow }}>(testnet)</span>}
                        </div>
                      ))
                    )}
                    <span style={{ color: BN.sub }} className="text-sm">→</span>
                    <BnBadge color={BN.yellow}>{selectedRobotObj.name}</BnBadge>
                  </div>

                  <div className="mb-4">
                    <label className="text-xs mb-1.5 block" style={{ color: BN.sub }}>Marché d'exécution</label>
                    <div className="flex gap-2 flex-wrap">
                      {(selectedRobotObj.markets || ['spot']).map(m => {
                        const marketSupportedByAccount = m === 'futures'
                          ? accountHasFutures(selectedAccountObj)
                          : accountHasSpot(selectedAccountObj)
                        return (
                          <button key={m} type="button"
                            disabled={!marketSupportedByAccount}
                            onClick={() => marketSupportedByAccount && setLaunchMarket(m)}
                            className="px-3 py-1.5 rounded-lg text-sm capitalize transition-colors inline-flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
                            style={{
                              border: `2px solid ${launchMarket === m ? BN.yellow : BN.border}`,
                              color: launchMarket === m ? BN.yellow : BN.sub,
                              background: launchMarket === m ? `${BN.yellow}10` : 'transparent',
                            }}>
                            {!marketSupportedByAccount && <Lock className="h-3 w-3" />}
                            <span>{m}</span>
                            {!marketSupportedByAccount && (
                              <span className="text-[10px] normal-case">(compte {m === 'futures' ? 'Futures' : 'Spot'} requis)</span>
                            )}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <button className="flex items-center gap-2 text-sm mb-3 transition-colors" style={{ color: BN.sub }} onClick={() => setShowSettings(!showSettings)}>
                    <Settings className="h-4 w-4" /> Paramètres &amp; risque
                    {showSettings ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                  </button>

                  {showSettings && (
                    <div className="p-3 rounded-lg mb-4 space-y-3" style={{ border: `1px solid ${BN.border}` }}>
                      {/* Mode d'ajustement des lots (Lot standard 0.01 par défaut) */}
                      <div>
                        <label className="text-xs flex items-center gap-1 mb-1.5" style={{ color: BN.sub }}><Coins className="h-3 w-3" /> Taille du Lot (Standard 0.01 par défaut)</label>
                        <div className="flex gap-2 flex-wrap">
                          {[
                            { v: 'lot', l: 'Lot standard (0.01)' },
                            { v: 'fixed', l: 'Montant fixe (USDT)' },
                            { v: 'risk', l: 'Auto (risque %)' },
                            { v: 'multiplier', l: 'Multiplicateur' },
                          ].map(o => (
                            <button key={o.v} type="button" onClick={() => setRobotSettings({ ...robotSettings, sizingMode: o.v })}
                              className="px-2.5 py-1.5 rounded-lg text-xs transition-colors"
                              style={{ border: `2px solid ${robotSettings.sizingMode === o.v ? BN.yellow : BN.border}`, color: robotSettings.sizingMode === o.v ? BN.yellow : BN.sub, background: robotSettings.sizingMode === o.v ? `${BN.yellow}10` : 'transparent' }}>
                              {o.l}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {robotSettings.sizingMode === 'lot' && (
                          <div>
                            <label className="text-xs" style={{ color: BN.sub }}>Lot (0.01 = 10 USDT)</label>
                            <BnInput type="number" value={robotSettings.lotSize} onChange={e => setRobotSettings({ ...robotSettings, lotSize: +e.target.value })} className="h-8 text-xs font-mono" min={0.01} max={50} step={0.01} />
                          </div>
                        )}
                        {robotSettings.sizingMode === 'risk' && (
                          <div><label className="text-xs" style={{ color: BN.sub }}>Risque % / trade</label><BnInput type="number" value={robotSettings.riskPercent} onChange={e => setRobotSettings({ ...robotSettings, riskPercent: +e.target.value })} className="h-8 text-xs" min={0.1} max={10} step={0.1} /></div>
                        )}
                        {robotSettings.sizingMode === 'fixed' && (
                          <div><label className="text-xs" style={{ color: BN.sub }}>Montant / trade (USDT)</label><BnInput type="number" value={robotSettings.fixedNotionalUsd} onChange={e => setRobotSettings({ ...robotSettings, fixedNotionalUsd: +e.target.value })} className="h-8 text-xs" min={5} step={1} /></div>
                        )}
                        {robotSettings.sizingMode === 'multiplier' && (
                          <>
                            <div><label className="text-xs" style={{ color: BN.sub }}>Risque % base</label><BnInput type="number" value={robotSettings.riskPercent} onChange={e => setRobotSettings({ ...robotSettings, riskPercent: +e.target.value })} className="h-8 text-xs" min={0.1} max={10} step={0.1} /></div>
                            <div><label className="text-xs" style={{ color: BN.sub }}>Multiplicateur ×</label><BnInput type="number" value={robotSettings.lotMultiplier} onChange={e => setRobotSettings({ ...robotSettings, lotMultiplier: +e.target.value })} className="h-8 text-xs" min={0.1} max={10} step={0.1} /></div>
                          </>
                        )}
                        <div><label className="text-xs" style={{ color: BN.sub }}>Max trades simult.</label><BnInput type="number" value={robotSettings.maxOpenTrades} onChange={e => setRobotSettings({ ...robotSettings, maxOpenTrades: +e.target.value })} className="h-8 text-xs" min={1} max={10} /></div>
                        <div><label className="text-xs" style={{ color: BN.sub }}>Max trades / jour</label><BnInput type="number" value={robotSettings.maxTradesPerDay} onChange={e => setRobotSettings({ ...robotSettings, maxTradesPerDay: +e.target.value })} className="h-8 text-xs" min={1} max={200} /></div>
                        {launchMarket === 'futures' && (
                          <div><label className="text-xs flex items-center gap-1" style={{ color: BN.sub }}><Gauge className="h-3 w-3" />Levier</label><BnInput type="number" value={robotSettings.leverage} onChange={e => setRobotSettings({ ...robotSettings, leverage: +e.target.value })} className="h-8 text-xs" min={1} max={50} /></div>
                        )}
                      </div>

                      {/* Stop Loss & Take Profit Automatique ou Personnalisé */}
                      <div className="p-2.5 rounded-lg space-y-2" style={{ background: BN.surface2, border: `1px solid ${BN.border}` }}>
                        <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: BN.text }}>
                          <input
                            type="checkbox"
                            checked={robotSettings.autoSlTp !== false}
                            onChange={(e) => setRobotSettings({ ...robotSettings, autoSlTp: e.target.checked })}
                            className="accent-yellow-400"
                          />
                          <span className="font-semibold" style={{ color: BN.yellow }}>SL &amp; TP Automatique (ATR adaptatif)</span>
                          <span className="text-[10px]" style={{ color: BN.sub }}>— décochez pour personnaliser votre SL et TP</span>
                        </label>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-[11px]" style={{ color: BN.sub }}>Stop Loss (%) {robotSettings.autoSlTp ? '(auto)' : '*'}</label>
                            <BnInput
                              type="number"
                              disabled={robotSettings.autoSlTp !== false}
                              value={robotSettings.slPercent}
                              onChange={e => setRobotSettings({ ...robotSettings, slPercent: +e.target.value })}
                              className="h-8 text-xs font-mono disabled:opacity-45"
                              min={0.2} max={25} step={0.1}
                            />
                          </div>
                          <div>
                            <label className="text-[11px]" style={{ color: BN.sub }}>Take Profit (%) {robotSettings.autoSlTp ? '(auto)' : '*'}</label>
                            <BnInput
                              type="number"
                              disabled={robotSettings.autoSlTp !== false}
                              value={robotSettings.tpPercent}
                              onChange={e => setRobotSettings({ ...robotSettings, tpPercent: +e.target.value })}
                              className="h-8 text-xs font-mono disabled:opacity-45"
                              min={0.2} max={50} step={0.1}
                            />
                          </div>
                        </div>
                      </div>

                      <p className="text-[11px]" style={{ color: BN.sub }}>💡 Capital minimum : <strong style={{ color: BN.text }}>10 USDT</strong> · Lot standard : <strong style={{ color: BN.yellow }}>0.01</strong> (modifiable à tout moment). Le Stop Loss et le Take Profit sont toujours appliqués automatiquement.</p>
                    </div>
                  )}

                  <div className="flex gap-3">
                    <BnButton variant="success" onClick={handleStartRobot} disabled={startLoading}>
                      {startLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                      Lancer le Robot
                    </BnButton>
                    <BnButton variant="ghost" onClick={() => setSelectedRobot('')}>Annuler</BnButton>
                  </div>
                </div>
              </BnCard>
            )}
            </div>

            {(!selectedAccount || !selectedRobot) && (
              <p className="text-sm text-center" style={{ color: BN.sub }}>
                {!selectedAccount ? '← Sélectionne d\'abord un compte dans l\'onglet Comptes' : 'Sélectionne un robot ci-dessus pour continuer.'}
              </p>
            )}
          </div>
        )}

        {/* ── Sessions ── */}
        {tab === 'sessions' && (
          <div className="space-y-4">
            {sessions.length === 0 ? (
              <BnCard><div className="py-16 text-center">
                <Activity className="h-12 w-12 mx-auto mb-4" style={{ color: BN.sub }} />
                <h3 className="text-lg font-semibold mb-2" style={{ color: BN.text }}>Aucune session active</h3>
                <p className="text-sm mb-4" style={{ color: BN.sub }}>Lance un robot depuis l'onglet Robots crypto.</p>
                <BnButton variant="dark" onClick={() => setTab('robots')}>Aller aux Robots</BnButton>
              </div></BnCard>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {sessions.map(session => {
                  const robot = robots.find(r => r.key === session.robotKey)
                  const Icon = TIER_ICON[robot?.tier] || Zap
                  const st = session.stats || {}
                  const paused = session.status === 'paused'
                  return (
                    <BnCard key={session._id}>
                      <div className="p-5">
                        <div className="flex items-start justify-between mb-4">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: `${BN.yellow}1A` }}>
                              <Icon className="h-5 w-5" style={{ color: BN.yellow }} />
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <p className="font-semibold text-sm" style={{ color: BN.text }}>{robot?.name || session.robotKey}</p>
                                <div className={`w-2 h-2 rounded-full ${paused ? '' : 'animate-pulse'}`} style={{ background: paused ? BN.yellow : BN.green }} />
                              </div>
                              <p className="text-xs capitalize" style={{ color: BN.sub }}>
                                <span className="font-semibold" style={{ color: session.exchange === 'bybit' ? '#F7A600' : BN.yellow }}>
                                  {session.exchange === 'bybit' ? 'Bybit' : 'Binance'}
                                </span> : {session.exchange === 'bybit' ? (session.bybitAccount?.label || 'Compte Bybit') : (session.binanceAccount?.label || 'Compte Binance')} — {session.market}
                                {Boolean(session.exchange === 'bybit' ? session.bybitAccount?.isTestnet : session.binanceAccount?.isTestnet) && (
                                  <span style={{ color: BN.yellow }}> (testnet)</span>
                                )}
                              </p>
                            </div>
                          </div>
                          <BnBadge color={paused ? BN.yellow : BN.green}>{paused ? 'En pause' : 'Actif'}</BnBadge>
                        </div>
                        <div className="grid grid-cols-3 gap-2 mb-3">
                          <SessStat value={formatCurrency(st.totalPnl || 0)} label="P&L clôturé" color={pnlColor(st.totalPnl || 0)} />
                          <SessStat value={st.totalTrades || 0} label="Trades" color={BN.text} />
                          <SessStat value={`${winRate(st)}%`} label="Win Rate" color={BN.yellow} />
                        </div>

                        {/* ── POSITIONS OUVERTES EN TEMPS RÉEL (GAIN / PERTE LIVE) ── */}
                        {Array.isArray(session.openTrades) && session.openTrades.length > 0 ? (
                          <div className="mb-4 rounded-xl p-3 space-y-2" style={{ background: BN.surface2, border: `1px solid ${Number(session.floatingPnl || 0) >= 0 ? BN.green : BN.red}55` }}>
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="text-[11px] font-bold uppercase tracking-wide flex items-center gap-1.5" style={{ color: BN.text }}>
                                <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: Number(session.floatingPnl || 0) >= 0 ? BN.green : BN.red }} />
                                {session.openTrades.length} position{session.openTrades.length > 1 ? 's' : ''} en cours
                              </span>
                              <span
                                className="px-2 py-0.5 rounded-md text-xs font-extrabold font-mono"
                                style={{
                                  background: Number(session.floatingPnl || 0) >= 0 ? `${BN.green}22` : `${BN.red}22`,
                                  color: Number(session.floatingPnl || 0) >= 0 ? BN.green : BN.red,
                                }}
                              >
                                {Number(session.floatingPnl || 0) >= 0 ? 'EN GAIN' : 'EN PERTE'} ({Number(session.floatingPnl || 0) >= 0 ? '+' : ''}{formatCurrency(session.floatingPnl || 0)})
                              </span>
                            </div>
                            <div className="space-y-1.5">
                              {session.openTrades.map((tr) => {
                                const fp = Number(tr.floatingPnl || 0)
                                const fpPct = Number(tr.floatingPnlPct || 0)
                                const isGain = fp >= 0
                                return (
                                  <div key={tr._id} className="flex items-center justify-between gap-2 text-xs px-2.5 py-1.5 rounded-lg" style={{ background: BN.surface }}>
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="font-mono font-bold" style={{ color: BN.yellow }}>{tr.symbol}</span>
                                        <BnBadge color={tr.side === 'BUY' ? BN.green : BN.red}>{tr.side}</BnBadge>
                                        <span className="text-[10px] font-mono" style={{ color: BN.sub }}>
                                          Entrée {tr.entryPrice} → Live <strong style={{ color: BN.text }}>{tr.currentPrice || tr.entryPrice}</strong>
                                        </span>
                                      </div>
                                      {(tr.sl || tr.tp) && (
                                        <div className="text-[10px] font-mono mt-0.5" style={{ color: BN.sub }}>
                                          SL: {tr.sl ?? '—'} | TP: {tr.tp ?? '—'}
                                        </div>
                                      )}
                                    </div>
                                    <div className="text-right shrink-0 flex items-center gap-2">
                                      <div>
                                        <div className="font-mono font-extrabold text-xs" style={{ color: isGain ? BN.green : BN.red }}>
                                          {isGain ? '+' : ''}{formatCurrency(fp)}
                                        </div>
                                        <div className="text-[10px] font-bold" style={{ color: isGain ? BN.green : BN.red }}>
                                          {isGain ? 'PROFIT' : 'PERTE'} ({isGain ? '+' : ''}{fpPct.toFixed(2)}%)
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => handleCloseTrade(tr._id)}
                                        className="px-2 py-1 rounded text-[10px] font-bold cursor-pointer"
                                        style={{ background: `${BN.red}22`, color: BN.red }}
                                        title="Clôturer cette position"
                                      >
                                        Clôturer
                                      </button>
                                    </div>
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        ) : (
                          <div className="mb-3 px-3 py-2 rounded-lg text-[11px] flex items-center justify-between" style={{ background: BN.surface2, color: BN.sub }}>
                            <span>Aucune position ouverte actuellement</span>
                            <span style={{ color: BN.yellow }}>Scan en direct actif…</span>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5 mb-3 text-[11px] font-mono" style={{ color: BN.sub }}>
                          <span className="px-2 py-0.5 rounded" style={{ background: BN.surface2, color: BN.yellow }}>
                            Lot {session.settings?.lotSize || 0.01}
                          </span>
                          <span className="px-2 py-0.5 rounded" style={{ background: BN.surface2, color: BN.text }}>
                            {session.settings?.autoSlTp !== false ? 'SL/TP Auto ATR' : `SL ${session.settings?.slPercent || 1.5}% / TP ${session.settings?.tpPercent || 2.5}%`}
                          </span>
                          {(session.settings?.symbols || []).slice(0, 4).map(s => (
                            <span key={s} className="px-1.5 py-0.5 rounded text-[10px] font-semibold" style={{ background: BN.surface2, color: BN.yellow }}>{s}</span>
                          ))}
                        </div>
                        <div className="flex gap-2 flex-wrap">
                          <BnButton
                            variant="dark"
                            size="sm"
                            onClick={() => setEditSessionModal({
                              sessionId: session._id,
                              robotName: robot?.name || session.robotKey,
                              market: session.market,
                              sizingMode: session.settings?.sizingMode || 'lot',
                              lotSize: session.settings?.lotSize || 0.01,
                              autoSlTp: session.settings?.autoSlTp !== false,
                              slPercent: session.settings?.slPercent || 1.5,
                              tpPercent: session.settings?.tpPercent || 2.5,
                              maxTradesPerDay: session.risk?.maxTradesPerDay || 20,
                              maxOpenTrades: session.settings?.maxOpenTrades || 3,
                              leverage: session.settings?.leverage || 5,
                            })}
                          >
                            <Settings className="h-3 w-3" /> Lot / SL / TP
                          </BnButton>
                          {paused ? (
                            <BnButton variant="success" size="sm" className="flex-1" onClick={() => handleResume(session._id)}><Play className="h-3 w-3" /> Reprendre</BnButton>
                          ) : (
                            <BnButton variant="dark" size="sm" className="flex-1" onClick={() => handlePause(session._id)}><Pause className="h-3 w-3" /> Pause</BnButton>
                          )}
                          <BnButton variant="danger" size="sm" onClick={() => handleStop(session._id)}><Square className="h-3 w-3" /> Stop</BnButton>
                        </div>
                      </div>
                    </BnCard>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* ── Trades ── */}
        {tab === 'trades' && (
          <BnCard>
            <div className="p-5 flex items-center justify-between" style={{ borderBottom: `1px solid ${BN.border}` }}>
              <h3 className="text-base font-semibold" style={{ color: BN.text }}>Historique des trades crypto</h3>
              <BnButton variant="dark" size="sm" onClick={fetchTrades}><RefreshCw className="h-3 w-3" /> Actualiser</BnButton>
            </div>
            <div className="p-3">
              {trades.length === 0 ? (
                <p className="text-center py-10 text-sm" style={{ color: BN.sub }}>Aucun trade pour le moment.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm min-w-[680px]">
                    <thead>
                      <tr className="text-left text-xs uppercase" style={{ color: BN.sub, borderBottom: `1px solid ${BN.border}` }}>
                        {['Date', 'Paire', 'Sens', 'Marché', 'Entrée', 'Actuel / Sortie', 'P&L Temps Réel', 'Statut', 'Action'].map(h => <th key={h} className="py-2 pr-3 font-medium">{h}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {trades.map(t => {
                        const isOpen = t.status === 'open'
                        const liveVal = isOpen ? Number(t.floatingPnl || 0) : Number(t.pnl || 0)
                        const livePct = isOpen ? Number(t.floatingPnlPct || 0) : Number(t.pnlPct || 0)
                        const isGain = liveVal >= 0
                        return (
                          <tr key={t._id} style={{ borderBottom: `1px solid ${BN.border}88` }}>
                            <td className="py-2 pr-3 whitespace-nowrap" style={{ color: BN.sub }}>{formatDate(t.openedAt)}</td>
                            <td className="py-2 pr-3 font-mono font-semibold" style={{ color: BN.yellow }}>{t.symbol}</td>
                            <td className="py-2 pr-3"><BnBadge color={t.side === 'BUY' ? BN.green : BN.red}>{t.side}</BnBadge></td>
                            <td className="py-2 pr-3 capitalize" style={{ color: BN.sub }}>{t.market}</td>
                            <td className="py-2 pr-3 font-mono text-xs" style={{ color: BN.text }}>{t.entryPrice ?? '—'}</td>
                            <td className="py-2 pr-3 font-mono text-xs" style={{ color: isOpen ? BN.yellow : BN.text }}>
                              {isOpen ? (t.currentPrice ?? t.entryPrice ?? '—') : (t.exitPrice ?? '—')}
                            </td>
                            <td className="py-2 pr-3 font-semibold whitespace-nowrap" style={{ color: isGain ? BN.green : BN.red }}>
                              <span>{isGain ? '+' : ''}{formatCurrency(liveVal)}</span>
                              <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold" style={{ background: isGain ? `${BN.green}22` : `${BN.red}22`, color: isGain ? BN.green : BN.red }}>
                                {isOpen ? (isGain ? 'EN GAIN' : 'EN PERTE') : (isGain ? 'GAGNÉ' : 'PERDU')} ({isGain ? '+' : ''}{livePct.toFixed(2)}%)
                              </span>
                            </td>
                            <td className="py-2 pr-3"><BnBadge color={isOpen ? BN.green : t.status === 'closed' ? BN.sub : BN.red}>{isOpen ? 'EN COURS' : t.status}</BnBadge></td>
                            <td className="py-2 pr-3">
                              {isOpen && (
                                <button
                                  type="button"
                                  onClick={() => handleCloseTrade(t._id)}
                                  className="px-2 py-1 rounded text-[11px] font-bold cursor-pointer"
                                  style={{ background: `${BN.red}22`, color: BN.red }}
                                >
                                  Clôturer
                                </button>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </BnCard>
        )}

        {/* ── Statistiques ── */}
        {tab === 'stats' && (
          <BnCard>
            <div className="p-5" style={{ borderBottom: `1px solid ${BN.border}` }}>
              <h3 className="text-base font-semibold" style={{ color: BN.text }}>Performances Binance</h3>
            </div>
            <div className="p-5">
              {stats ? (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
                  <BigStat label="P&L Total" value={formatCurrency(stats.totalPnl)} color={pnlColor(stats.totalPnl)} />
                  <BigStat label="P&L du jour" value={formatCurrency(stats.dailyPnl)} color={pnlColor(stats.dailyPnl)} />
                  <BigStat label="Win Rate" value={`${stats.winRate || 0}%`} color={BN.yellow} />
                  <BigStat label="Total Trades" value={stats.trades || 0} color={BN.text} />
                  <BigStat label="Volume tradé" value={formatCurrency(stats.volume)} color={BN.text} />
                  <BigStat label="Drawdown max" value={formatCurrency(stats.maxDrawdown)} color={BN.red} />
                  <BigStat label="ROI" value={`${stats.roi || 0}%`} color={BN.green} />
                  <BigStat label="Positions ouvertes" value={stats.openPositions || 0} color={BN.green} />
                </div>
              ) : <p className="text-center py-8" style={{ color: BN.sub }}>Aucune donnée disponible.</p>}
            </div>
          </BnCard>
        )}
        {/* ── Modal Modification Lot, SL & TP d'une session active ── */}
        {editSessionModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <form onSubmit={handleSaveSessionEdit} className="w-full max-w-md rounded-2xl p-5 space-y-4 shadow-2xl" style={{ background: BN.surface, border: `1px solid ${BN.border}` }}>
              <div className="flex items-center justify-between pb-2" style={{ borderBottom: `1px solid ${BN.border}` }}>
                <div>
                  <h3 className="font-bold text-sm" style={{ color: BN.text }}>Modifier Lot, SL &amp; TP</h3>
                  <p className="text-xs" style={{ color: BN.yellow }}>{editSessionModal.robotName}</p>
                </div>
                <button type="button" onClick={() => setEditSessionModal(null)} className="text-xs px-2 py-1 rounded" style={{ color: BN.sub }}>✕</button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block mb-1" style={{ color: BN.sub }}>Lot (std 0.01 = 10 USDT)</label>
                  <BnInput type="number" step="0.01" min="0.01" max="50" value={editSessionModal.lotSize} onChange={(e) => setEditSessionModal(m => ({ ...m, sizingMode: 'lot', lotSize: +e.target.value }))} className="h-9 text-xs font-mono" />
                </div>
                <div>
                  <label className="block mb-1" style={{ color: BN.sub }}>Max Trades / Jour</label>
                  <BnInput type="number" min="1" max="200" value={editSessionModal.maxTradesPerDay} onChange={(e) => setEditSessionModal(m => ({ ...m, maxTradesPerDay: +e.target.value }))} className="h-9 text-xs font-mono" />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs p-2.5 rounded-lg cursor-pointer" style={{ background: BN.surface2, color: BN.text }}>
                <input type="checkbox" checked={editSessionModal.autoSlTp} onChange={(e) => setEditSessionModal(m => ({ ...m, autoSlTp: e.target.checked }))} className="accent-yellow-400" />
                <span className="font-semibold" style={{ color: BN.yellow }}>SL &amp; TP Automatique (ATR)</span>
              </label>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block mb-1" style={{ color: BN.sub }}>Stop Loss (%)</label>
                  <BnInput type="number" step="0.1" min="0.2" max="25" disabled={editSessionModal.autoSlTp} value={editSessionModal.slPercent} onChange={(e) => setEditSessionModal(m => ({ ...m, slPercent: +e.target.value }))} className="h-9 text-xs font-mono disabled:opacity-45" />
                </div>
                <div>
                  <label className="block mb-1" style={{ color: BN.sub }}>Take Profit (%)</label>
                  <BnInput type="number" step="0.1" min="0.2" max="50" disabled={editSessionModal.autoSlTp} value={editSessionModal.tpPercent} onChange={(e) => setEditSessionModal(m => ({ ...m, tpPercent: +e.target.value }))} className="h-9 text-xs font-mono disabled:opacity-45" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2" style={{ borderTop: `1px solid ${BN.border}` }}>
                <BnButton type="button" variant="ghost" size="sm" onClick={() => setEditSessionModal(null)}>Annuler</BnButton>
                <BnButton type="submit" variant="primary" size="sm" disabled={savingSessionEdit}>
                  {savingSessionEdit ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Enregistrer'}
                </BnButton>
              </div>
            </form>
          </div>
        )}
      </div>
    </BnPage>
  )
}

// ── Sous-composants ──
function BnInput(props) {
  const { className = '', style, ...rest } = props
  return (
    <input {...rest}
      className={`flex h-10 w-full rounded-lg px-3 text-sm outline-none transition-colors ${className}`}
      style={{ background: BN.surface2, color: BN.text, border: `1px solid ${BN.border}`, ...style }}
      onFocus={(e) => (e.currentTarget.style.borderColor = BN.yellow)}
      onBlur={(e) => (e.currentTarget.style.borderColor = BN.border)}
    />
  )
}

function Metric({ label, value, color, upper }) {
  return (
    <div className="text-center">
      <p className={`text-sm font-bold ${upper ? 'uppercase' : ''}`} style={{ color }}>{value}</p>
      <p className="text-[10px]" style={{ color: BN.sub }}>{label}</p>
    </div>
  )
}

function SessStat({ value, label, color }) {
  return (
    <div className="text-center p-2 rounded-lg" style={{ background: BN.surface2 }}>
      <p className="font-bold" style={{ color }}>{value}</p>
      <p className="text-xs" style={{ color: BN.sub }}>{label}</p>
    </div>
  )
}

function BigStat({ label, value, color }) {
  return (
    <div>
      <p className="text-sm" style={{ color: BN.sub }}>{label}</p>
      <p className="text-2xl font-bold" style={{ color }}>{value}</p>
    </div>
  )
}
