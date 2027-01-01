import React, { useState, useEffect, useCallback } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './ui/card'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { forexRobotsAPI } from '../lib/api'
import {
  TrendingUp, Server, ShieldCheck, Play, Square, RefreshCw, Trash2,
  CreditCard, CheckCircle2, AlertCircle, Lock, Unlock, Clock, Activity,
  X, FileCode2, Loader2, ExternalLink, Sliders, Edit3
} from 'lucide-react'

const FOREX_PAIRS = ['EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCAD', 'USDCHF', 'EURJPY', 'GBPJPY', 'XAUUSD']

export default function ForexMt4Mt5Section({ onSubscriptionChange }) {
  const [robots, setRobots] = useState([])
  const [subInfo, setSubInfo] = useState({
    required: true, isFree: false, hasAccess: false, monthlyPriceXaf: 15000, currency: 'XAF', metaApiConfigured: false,
  })
  const [accounts, setAccounts] = useState([])
  const [sessions, setSessions] = useState([])
  const [loading, setLoading] = useState(true)
  const [msg, setMsg] = useState(null)

  // Connect MT4/MT5 MetaApi form & Demo Simulator
  const [showConnectForm, setShowConnectForm] = useState(false)
  const [connForm, setConnForm] = useState({ platform: 'mt5', login: '', password: '', server: '', brokerName: '' })
  const [connecting, setConnecting] = useState(false)
  const [creatingDemo, setCreatingDemo] = useState(false)
  const [syncingId, setSyncingId] = useState(null)

  // Monthly Subscription modal (iKeePay Mobile Money)
  const [showPayModal, setShowPayModal] = useState(false)
  const [payForm, setPayForm] = useState({ phoneNumber: '', operator: 'orange', country: 'CM', otp: '' })
  const [paying, setPaying] = useState(false)
  const [pendingSubId, setPendingSubId] = useState(null)

  // Launch modal
  const [launchRobot, setLaunchRobot] = useState(null)
  const [launchCfg, setLaunchCfg] = useState({
    accountId: '', symbol: 'AUTO', lotSize: 0.01, maxTradesPerDay: 3, autoSlTp: true, slPips: 18, tpPips: 7,
  })
  const [starting, setStarting] = useState(false)

  // Live edit SL/TP modals (session settings & open trade SL/TP)
  const [editSessionModal, setEditSessionModal] = useState(null)
  const [editTradeModal, setEditTradeModal] = useState(null)
  const [savingSlTp, setSavingSlTp] = useState(false)

  const loadAll = useCallback(async () => {
    try {
      const [rRes, aRes, sRes] = await Promise.all([
        forexRobotsAPI.getRobots(),
        forexRobotsAPI.getAccounts(),
        forexRobotsAPI.getSessions(),
      ])
      const loadedRobots = rRes.data?.robots || []
      const loadedSub = rRes.data?.subscription || {}
      const loadedAccs = aRes.data?.accounts || []
      setRobots(loadedRobots)
      setSubInfo(loadedSub)
      setAccounts(loadedAccs)
      setSessions(sRes.data?.sessions || [])
      if (onSubscriptionChange) onSubscriptionChange(loadedSub, loadedAccs)
    } catch (e) {
      setMsg({ type: 'error', text: e.response?.data?.error || e.message })
    } finally {
      setLoading(false)
    }
  }, [onSubscriptionChange])

  useEffect(() => {
    loadAll()
    const iv = setInterval(() => { loadAll() }, 15000)
    return () => clearInterval(iv)
  }, [loadAll])

  // Poll pending Mobile Money subscription
  useEffect(() => {
    if (!pendingSubId) return
    const iv = setInterval(async () => {
      try {
        const { data } = await forexRobotsAPI.checkSubStatus(pendingSubId)
        if (data?.paymentStatus === 'confirmed' || data?.isActive) {
          setPendingSubId(null)
          setShowPayModal(false)
          setMsg({ type: 'success', text: 'Abonnement mensuel Robots Forex M5 activé avec succès ! Vous pouvez maintenant connecter votre broker MT4/MT5.' })
          loadAll()
        }
      } catch (_) {}
    }, 5000)
    return () => clearInterval(iv)
  }, [pendingSubId, loadAll])

  const handlePaySubscription = async (e) => {
    e.preventDefault()
    setPaying(true)
    setMsg(null)
    try {
      const { data } = await forexRobotsAPI.subscribe({
        paymentMethod: 'ikeepay',
        phoneNumber: payForm.phoneNumber,
        operator: payForm.operator,
        country: payForm.country,
        otp: payForm.otp || undefined,
      })
      if (data.activated) {
        setShowPayModal(false)
        setMsg({ type: 'success', text: data.message || 'Abonnement Forex activé !' })
        await loadAll()
      } else {
        if (data.subscription?._id) setPendingSubId(data.subscription._id)
        if (data.paymentLink) window.open(data.paymentLink, '_blank', 'noopener,noreferrer')
        setMsg({ type: 'info', text: data.message || 'Confirmez le paiement sur votre téléphone.' })
      }
    } catch (err) {
      if (err.response?.data?.code === 'FOREX_SUBSCRIPTION_REQUIRED') setShowPayModal(true)
      setMsg({ type: 'error', text: err.response?.data?.error || err.message })
    } finally {
      setPaying(false)
    }
  }

  const handleConnectAccount = async (e) => {
    e.preventDefault()
    if (!subInfo.hasAccess) {
      setShowPayModal(true)
      return
    }
    setConnecting(true)
    setMsg(null)
    try {
      const { data } = await forexRobotsAPI.connectAccount(connForm)
      setMsg({ type: 'success', text: data.message || 'Compte MT4/MT5 connecté via MetaApi.' })
      setConnForm({ platform: 'mt5', login: '', password: '', server: '', brokerName: '' })
      setShowConnectForm(false)
      await loadAll()
    } catch (err) {
      if (err.response?.data?.code === 'FOREX_SUBSCRIPTION_REQUIRED') setShowPayModal(true)
      setMsg({ type: 'error', text: err.response?.data?.error || err.message })
    } finally {
      setConnecting(false)
    }
  }

  const handleSync = async (id) => {
    setSyncingId(id)
    try {
      await forexRobotsAPI.syncAccount(id)
      await loadAll()
    } catch (err) {
      if (err.response?.data?.code === 'FOREX_SUBSCRIPTION_REQUIRED') setShowPayModal(true)
      setMsg({ type: 'error', text: err.response?.data?.error || err.message })
    } finally {
      setSyncingId(null)
    }
  }

  const handleDeleteAccount = async (id) => {
    if (!confirm('Déconnecter ce compte MT4/MT5 de MetaApi et stopper ses robots ?')) return
    try {
      await forexRobotsAPI.deleteAccount(id)
      await loadAll()
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.error || err.message })
    }
  }

  const handleActivateDemo = async (robotToOpenAfter = null) => {
    setCreatingDemo(true)
    setMsg(null)
    try {
      const { data } = await forexRobotsAPI.createDemoAccount()
      setMsg({ type: 'success', text: data.message || 'Compte Démo Live M5 ($10,000) prêt gratuitement !' })
      await loadAll()
      if (robotToOpenAfter && data.account?._id) {
        const isSingleAsset = Array.isArray(robotToOpenAfter.allowedPairs) && robotToOpenAfter.allowedPairs.length === 1
        setLaunchRobot(robotToOpenAfter)
        setLaunchCfg({
          accountId: data.account._id,
          symbol: isSingleAsset ? robotToOpenAfter.allowedPairs[0] : (robotToOpenAfter.defaultPair || 'AUTO'),
          lotSize: robotToOpenAfter.defaultLot || 0.01,
          maxTradesPerDay: robotToOpenAfter.defaultMaxTradesPerDay || 3,
          autoSlTp: true,
          slPips: robotToOpenAfter.defaultSlPips || 18,
          tpPips: robotToOpenAfter.defaultTpPips || 7,
        })
      }
    } catch (err) {
      if (err.response?.data?.code === 'FOREX_SUBSCRIPTION_REQUIRED') setShowPayModal(true)
      setMsg({ type: 'error', text: err.response?.data?.error || err.message })
    } finally {
      setCreatingDemo(false)
    }
  }

  const handleResetDemo = async (id) => {
    setSyncingId(id)
    try {
      const { data } = await forexRobotsAPI.resetDemoAccount(id)
      setMsg({ type: 'success', text: data.message || 'Solde Démo réinitialisé à $10,000.' })
      await loadAll()
    } catch (err) {
      if (err.response?.data?.code === 'FOREX_SUBSCRIPTION_REQUIRED') setShowPayModal(true)
      setMsg({ type: 'error', text: err.response?.data?.error || err.message })
    } finally {
      setSyncingId(null)
    }
  }

  const openLaunch = async (robot) => {
    if (!accounts.length) {
      await handleActivateDemo(robot)
      return
    }
    const isSingleAsset = Array.isArray(robot.allowedPairs) && robot.allowedPairs.length === 1
    setLaunchRobot(robot)
    setLaunchCfg({
      accountId: accounts[0]._id,
      symbol: isSingleAsset ? robot.allowedPairs[0] : (robot.defaultPair || 'AUTO'),
      lotSize: robot.defaultLot || 0.01,
      maxTradesPerDay: robot.defaultMaxTradesPerDay || 3,
      autoSlTp: true,
      slPips: robot.defaultSlPips || 18,
      tpPips: robot.defaultTpPips || 7,
    })
  }

  const handleStartRobot = async (e) => {
    e.preventDefault()
    if (!launchRobot) return
    setStarting(true)
    setMsg(null)
    try {
      const { data } = await forexRobotsAPI.startSession({
        robotId: launchRobot._id,
        accountId: launchCfg.accountId,
        symbol: launchCfg.symbol,
        lotSize: Number(launchCfg.lotSize),
        maxTradesPerDay: Number(launchCfg.maxTradesPerDay),
        autoSlTp: Boolean(launchCfg.autoSlTp),
        slPips: Number(launchCfg.slPips),
        tpPips: Number(launchCfg.tpPips),
      })
      setMsg({ type: 'success', text: data.message || `${launchRobot.name} démarré en M5 !` })
      setLaunchRobot(null)
      await loadAll()
    } catch (err) {
      if (err.response?.data?.code === 'FOREX_SUBSCRIPTION_REQUIRED') setShowPayModal(true)
      setMsg({ type: 'error', text: err.response?.data?.error || err.message })
    } finally {
      setStarting(false)
    }
  }

  const handleSaveSessionSettings = async (e) => {
    e.preventDefault()
    if (!editSessionModal) return
    setSavingSlTp(true)
    setMsg(null)
    try {
      const { data } = await forexRobotsAPI.updateSessionSettings(editSessionModal.sessionId, {
        symbol: editSessionModal.symbol,
        autoSlTp: Boolean(editSessionModal.autoSlTp),
        slPips: Number(editSessionModal.slPips),
        tpPips: Number(editSessionModal.tpPips),
        maxTradesPerDay: Number(editSessionModal.maxTradesPerDay),
        lotSize: Number(editSessionModal.lotSize),
      })
      setMsg({ type: 'success', text: data.message || 'Paramètres SL/TP mis à jour.' })
      setEditSessionModal(null)
      await loadAll()
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.error || err.message })
    } finally {
      setSavingSlTp(false)
    }
  }

  const handleSaveTradeSlTp = async (e) => {
    e.preventDefault()
    if (!editTradeModal) return
    setSavingSlTp(true)
    setMsg(null)
    try {
      const { data } = await forexRobotsAPI.updateTradeSlTp(editTradeModal.sessionId, editTradeModal.ticket, {
        sl: Number(editTradeModal.sl),
        tp: Number(editTradeModal.tp),
      })
      setMsg({ type: 'success', text: data.message || 'SL et TP de la position mis à jour.' })
      setEditTradeModal(null)
      await loadAll()
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.error || err.message })
    } finally {
      setSavingSlTp(false)
    }
  }

  const handleStopSession = async (id) => {
    try {
      await forexRobotsAPI.stopSession(id)
      await loadAll()
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.error || err.message })
    }
  }

  const handleClosePosition = async (sessionId, ticket) => {
    try {
      await forexRobotsAPI.closePosition(sessionId, ticket)
      await loadAll()
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.error || err.message })
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-7 w-7 animate-spin text-cyan-400" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {msg && (
        <div className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
          msg.type === 'error'
            ? 'bg-red-500/10 border-red-500/30 text-red-400'
            : msg.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              : 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300'
        }`}>
          <span className="flex items-center gap-2">
            {msg.type === 'error' ? <AlertCircle className="h-4 w-4 shrink-0" /> : <CheckCircle2 className="h-4 w-4 shrink-0" />}
            {msg.text}
          </span>
          <button onClick={() => setMsg(null)}><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {/* ── MODE DÉMO GRATUIT & CONNEXION BROKER MT4/MT5 (ABONNEMENT) ── */}
      <Card className="border border-cyan-500/40 bg-gradient-to-r from-cyan-500/10 via-background to-emerald-500/5">
        <CardContent className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Unlock className="h-4 w-4 text-emerald-400" />
              <h3 className="font-bold text-sm">
                Test Démo Live Gratuit ($10 000) &amp; Connexion Broker MT4/MT5
              </h3>
              <Badge variant="success" className="text-[10px]">Démo 100% Gratuit</Badge>
              <Badge variant={subInfo.hasAccess ? 'success' : 'secondary'} className="text-[10px]">
                {subInfo.isFree
                  ? 'Broker Réel : Gratuit'
                  : subInfo.hasAccess
                    ? 'Broker Réel : Abonnement Actif'
                    : `Broker Réel : ${Number(subInfo.monthlyPriceXaf || 15000).toLocaleString()} XAF/mois`}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {subInfo.hasAccess
                ? `Testez librement nos ${robots.length || 6} robots scalping M5 (incluant Smart Grid Multi-Paires & Gold XAUUSD Exclusif, tous compatibles dès $10 de capital) en Démo Live sur les vraies cotations du marché, ou connectez votre vrai broker MT4/MT5 via MetaApi.${subInfo.endDate && !subInfo.isFree ? ` Abonnement actif jusqu'au ${new Date(subInfo.endDate).toLocaleDateString('fr-FR')}.` : ''}`
                : `Testez gratuitement nos ${robots.length || 6} robots scalping M5 (dès $10 de capital minimum, lot standard 0.01) sur les vraies bougies du marché avec un Compte Démo Live ($10 000). L'abonnement mensuel s'applique uniquement si vous connectez votre propre broker MT4/MT5 réel.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!accounts.some(a => a.isDemoSimulator) && (
              <Button size="sm" variant="gradient" onClick={() => handleActivateDemo(null)} disabled={creatingDemo} className="text-xs font-bold">
                {creatingDemo ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Play className="h-3.5 w-3.5 mr-1.5" />}
                Activer Compte Démo Live ($10 000)
              </Button>
            )}
            {subInfo.hasAccess ? (
              <Button size="sm" variant="outline" onClick={() => setShowConnectForm(v => !v)} className="text-xs border-cyan-500/40 text-cyan-300">
                <Server className="h-3.5 w-3.5 mr-1.5" />
                {showConnectForm ? 'Masquer connexion MT4/MT5' : 'Connecter mon Broker MT4/MT5'}
              </Button>
            ) : (
              <Button size="sm" variant="outline" onClick={() => setShowPayModal(true)} className="text-xs border-amber-500/50 text-amber-300">
                <Lock className="h-3.5 w-3.5 mr-1.5" />
                Connecter Broker Réel ({Number(subInfo.monthlyPriceXaf || 15000).toLocaleString()} XAF/mois)
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ── CONNEXION BROKER MT4 / MT5 VIA METAAPI CLOUD BRIDGE (OPTION A) ── */}
      {(showConnectForm || accounts.length > 0) && (
        <Card className="border-cyan-500/30">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm flex items-center gap-2">
                  <Server className="h-4 w-4 text-cyan-400" />
                  Cloud Bridge MetaApi — Comptes MT4 / MT5 Connectés
                </CardTitle>
                <CardDescription className="text-xs">
                  Aucun logiciel à installer ni VPS requis : notre serveur cloud exécute et protège vos positions directement sur votre broker.
                </CardDescription>
              </div>
              {subInfo.hasAccess && !showConnectForm && (
                <Button size="sm" variant="outline" className="text-xs" onClick={() => setShowConnectForm(true)}>
                  + Ajouter un compte MT4/MT5
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {showConnectForm && (
              <form onSubmit={handleConnectAccount} className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                  <div>
                    <label className="font-semibold block mb-1">Plateforme *</label>
                    <select
                      value={connForm.platform}
                      onChange={(e) => setConnForm(f => ({ ...f, platform: e.target.value }))}
                      className="w-full h-9 px-3 rounded-md border bg-background text-xs font-semibold"
                    >
                      <option value="mt5">MetaTrader 5 (MT5)</option>
                      <option value="mt4">MetaTrader 4 (MT4)</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-semibold block mb-1">Login ID *</label>
                    <Input
                      required
                      placeholder="Ex: 12345678"
                      value={connForm.login}
                      onChange={(e) => setConnForm(f => ({ ...f, login: e.target.value }))}
                      className="font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="font-semibold block mb-1">Mot de passe trading *</label>
                    <Input
                      required
                      type="password"
                      placeholder="Mot de passe trader (non investisseur)"
                      value={connForm.password}
                      onChange={(e) => setConnForm(f => ({ ...f, password: e.target.value }))}
                      className="font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="font-semibold block mb-1">Serveur Broker *</label>
                    <Input
                      required
                      placeholder="Ex: XMGlobal-MT5 2 / Exness-MT5Real14"
                      value={connForm.server}
                      onChange={(e) => setConnForm(f => ({ ...f, server: e.target.value }))}
                      className="font-mono text-xs"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-muted-foreground">
                    Utilisez le mot de passe de trading (pas le mot de passe investisseur) pour autoriser l'exécution automatique avec SL/TP.
                  </span>
                  <div className="flex gap-2">
                    <Button type="button" size="sm" variant="ghost" onClick={() => setShowConnectForm(false)}>Annuler</Button>
                    <Button type="submit" size="sm" variant="gradient" disabled={connecting}>
                      {connecting ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Server className="h-3.5 w-3.5 mr-1.5" />}
                      Connecter via MetaApi
                    </Button>
                  </div>
                </div>
              </form>
            )}

            {accounts.length > 0 && (
              <div className="grid md:grid-cols-2 gap-3">
                {accounts.map((acc) => (
                  <div key={acc._id} className="p-3.5 rounded-xl border bg-card/70 flex items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge className="text-[10px] uppercase">{acc.isDemoSimulator ? 'DÉMO LIVE' : acc.platform}</Badge>
                        <span className="font-bold text-xs truncate">#{acc.login} — {acc.server}</span>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                          acc.connectionStatus === 'connected' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/20 text-amber-300'
                        }`}>
                          {acc.connectionStatus === 'connected' ? 'Connecté' : acc.connectionStatus}
                        </span>
                      </div>
                      <div className="text-[11px] text-muted-foreground flex flex-wrap gap-3 font-mono">
                        <span>Balance: <strong className="text-foreground">{Number(acc.balance || 0).toFixed(2)} {acc.currency || 'USD'}</strong></span>
                        <span>Equity: <strong className="text-emerald-400">{Number(acc.equity || 0).toFixed(2)} {acc.currency || 'USD'}</strong></span>
                        <span>{acc.isDemoSimulator ? '🆓 Marché M5 Réel' : acc.tradeAllowed === false ? '⚠️ Lecture seule' : '✅ Trading autorisé'}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {acc.isDemoSimulator && (
                        <Button size="sm" variant="outline" className="h-7 px-2 text-[10px]" onClick={() => handleResetDemo(acc._id)} disabled={syncingId === acc._id}>
                          Reset $10k
                        </Button>
                      )}
                      <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => handleSync(acc._id)} disabled={syncingId === acc._id}>
                        <RefreshCw className={`h-3 w-3 ${syncingId === acc._id ? 'animate-spin' : ''}`} />
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 px-2 text-red-400 hover:text-red-300" onClick={() => handleDeleteAccount(acc._id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* ── GRILLE DES ROBOTS FOREX SCALPING M5 (INCL. SMART GRID & GOLD XAUUSD, CAPITAL MIN $10) ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {robots.map((r) => {
          const isGoldOnly = r.strategyKey === 'gold_apex_m5' || (Array.isArray(r.allowedPairs) && r.allowedPairs.length === 1 && r.allowedPairs[0] === 'XAUUSD')
          const isSmartGrid = r.strategyKey === 'smart_grid_m5'
          return (
          <Card key={r._id} className={`relative overflow-hidden border-2 transition-all ${
            isGoldOnly
              ? 'border-amber-500/45 hover:border-amber-400/80 bg-gradient-to-br from-amber-500/5 via-background to-yellow-500/5'
              : isSmartGrid
                ? 'border-violet-500/45 hover:border-violet-400/80 bg-gradient-to-br from-violet-500/5 via-background to-cyan-500/5'
                : 'border-cyan-500/25 hover:border-cyan-400/50'
          }`}>
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap mb-1">
                    <Badge className="bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 text-[10px]">
                      <Clock className="h-3 w-3 mr-1" /> M5 (5 min)
                    </Badge>
                    <Badge className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                      Capital min : ${r.minCapitalUsd || 10}
                    </Badge>
                    {isGoldOnly && (
                      <Badge className="bg-amber-500/25 text-amber-300 border border-amber-500/40 text-[10px] font-bold">
                        🥇 GOLD XAUUSD · ≥1 trade/j
                      </Badge>
                    )}
                    {isSmartGrid && (
                      <Badge className="bg-violet-500/25 text-violet-300 border border-violet-500/40 text-[10px] font-bold">
                        ⚡ Grid Protégé Auto
                      </Badge>
                    )}
                    <Badge variant="outline" className="text-[10px] uppercase">
                      {r.platformSupport === 'both' ? 'MT4 & MT5' : r.platformSupport}
                    </Badge>
                    {r.hasEaFile && (
                      <Badge className="bg-violet-500/20 text-violet-300 border border-violet-500/30 text-[10px]">
                        <FileCode2 className="h-3 w-3 mr-1" /> {r.robotFileName}
                      </Badge>
                    )}
                  </div>
                  <CardTitle className="text-base">{r.name}</CardTitle>
                  <CardDescription className="text-xs mt-0.5">{r.subtitle}</CardDescription>
                </div>
                <div className="text-right shrink-0 px-2.5 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30">
                  <span className="text-[10px] text-emerald-300 block">Win Rate Testé</span>
                  <span className="text-sm font-black font-mono text-emerald-400">{Number(r.winRate || 80).toFixed(2)}%</span>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 pt-0">
              <p className="text-xs text-muted-foreground leading-relaxed">{r.strategyDescription}</p>
              {r.backtestSummary && (
                <div className="p-2.5 rounded-lg bg-emerald-950/30 border border-emerald-500/20 text-[11px] text-emerald-300">
                  {r.backtestSummary}
                </div>
              )}
              <div className="flex flex-wrap gap-1.5">
                {(r.indicators || []).map((ind, idx) => (
                  <span key={idx} className="text-[10px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground border">
                    {ind}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-5 gap-1.5 p-2.5 rounded-lg bg-muted/40 text-center text-[11px]">
                <div>
                  <span className="text-[10px] text-muted-foreground block">Marché</span>
                  <span className="font-mono font-bold">{r.defaultPair === 'AUTO' ? 'AUTO 9' : r.defaultPair}</span>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground block">Lot std</span>
                  <span className="font-mono font-bold">{r.defaultLot}</span>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground block">SL / TP</span>
                  <span className="font-mono font-bold">Auto</span>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground block">Max/jour</span>
                  <span className="font-mono font-bold">{r.defaultMaxTradesPerDay}</span>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground block">Min. Cap</span>
                  <span className="font-mono font-bold text-emerald-400">${r.minCapitalUsd || 10}</span>
                </div>
              </div>

              <Button
                onClick={() => openLaunch(r)}
                className="w-full text-xs font-bold"
                variant="gradient"
                disabled={creatingDemo}
              >
                <Play className="h-3.5 w-3.5 mr-1.5" />
                {accounts.length > 0
                  ? (isGoldOnly ? 'Configurer Lot, SL/TP & Lancer Gold M5' : 'Configurer Lot, SL/TP, Paire & Lancer (M5)')
                  : 'Tester gratuitement en Démo Live M5 ($10 000)'}
              </Button>
            </CardContent>
          </Card>
          )
        })}
      </div>

      {/* ── SESSIONS ACTIVES & TRADES EXÉCUTÉS SUR MT4/MT5 ── */}
      {sessions.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <Activity className="h-4 w-4 text-emerald-400" />
              Sessions &amp; Positions Exécutées MT4 / MT5 (M5)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {sessions.map((s) => (
              <div key={s._id} className="p-3.5 rounded-xl border bg-slate-950/40 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`w-2 h-2 rounded-full ${s.status === 'running' ? 'bg-emerald-500 animate-pulse' : 'bg-slate-500'}`} />
                    <span className="font-bold text-xs">{s.robotName}</span>
                    <Badge variant="outline" className="text-[10px] font-mono">
                      {s.symbol === 'AUTO' ? '🌐 TOUTES PAIRES (AUTO)' : s.symbol} • M5
                    </Badge>
                    <Badge className={`text-[10px] ${s.account?.isDemoSimulator ? 'bg-cyan-500/20 text-cyan-300' : 'bg-emerald-500/20 text-emerald-300'}`}>
                      {s.account?.isDemoSimulator ? 'DÉMO LIVE GRATUIT' : 'BROKER MT4/MT5'}
                    </Badge>
                    <span className="text-[11px] font-mono text-muted-foreground">
                      Lot {s.lotSize} | {s.autoSlTp !== false ? 'SL/TP Auto (ATR)' : `SL ${s.slPips}p | TP ${s.tpPips}p`} | Trades/j: {s.tradesToday}/{s.maxTradesPerDay} | PnL clôturé: <strong className={Number(s.netPnl || 0) >= 0 ? 'text-emerald-400' : 'text-red-400'}>{Number(s.netPnl || 0) >= 0 ? '+' : ''}${Number(s.netPnl || 0).toFixed(2)}</strong>
                      {(s.trades || []).some((t) => t.status === 'open') && (() => {
                        const flt = s.floatingPnl !== undefined && s.floatingPnl !== null
                          ? Number(s.floatingPnl)
                          : (s.trades || []).filter((t) => t.status === 'open').reduce((acc, t) => acc + Number(t.pnl || 0), 0)
                        const isPos = flt >= 0
                        return (
                          <span className={`ml-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-bold ${isPos ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'}`}>
                            {isPos ? 'EN PROFIT' : 'EN PERTE'} ({isPos ? '+' : ''}${flt.toFixed(2)})
                          </span>
                        )
                      })()}
                    </span>
                  </div>
                  {s.status === 'running' && (
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/10"
                        onClick={() => setEditSessionModal({
                          sessionId: s._id,
                          robotSlug: s.robotSlug || '',
                          robotName: s.robotName,
                          symbol: s.symbol || 'AUTO',
                          autoSlTp: s.autoSlTp !== false,
                          slPips: s.slPips || 18,
                          tpPips: s.tpPips || 7,
                          maxTradesPerDay: s.maxTradesPerDay || 3,
                          lotSize: s.lotSize || 0.01,
                        })}
                      >
                        <Sliders className="h-3 w-3 mr-1" /> Modifier SL/TP
                      </Button>
                      <Button size="sm" variant="destructive" className="h-7 text-xs" onClick={() => handleStopSession(s._id)}>
                        <Square className="h-3 w-3 mr-1" /> Stopper
                      </Button>
                    </div>
                  )}
                </div>
                <div className="text-[11px] text-cyan-300 font-mono">
                  Signal M5 : {s.lastSignal || 'Analyse en cours...'}
                  {s.lastError ? <span className="text-red-400 ml-2">| Erreur : {s.lastError}</span> : null}
                </div>
                {Array.isArray(s.trades) && s.trades.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11px] font-mono">
                      <thead>
                        <tr className="text-muted-foreground border-b border-slate-800 text-left">
                          <th className="py-1 pr-2">Ticket</th>
                          <th className="py-1 pr-2">Sens</th>
                          <th className="py-1 pr-2">Paire</th>
                          <th className="py-1 pr-2">Lot</th>
                          <th className="py-1 pr-2">Entrée</th>
                          <th className="py-1 pr-2">Prix actuel</th>
                          <th className="py-1 pr-2">SL / TP</th>
                          <th className="py-1 pr-2">PnL (Profit/Perte)</th>
                          <th className="py-1 pr-2">Statut</th>
                          <th className="py-1 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {s.trades.slice(0, 10).map((t, idx) => {
                          const pnlVal = Number(t.pnl || 0)
                          const isProfit = pnlVal >= 0
                          const curPx = t.status === 'open' ? (t.currentPrice || t.entryPrice) : (t.closePrice || t.currentPrice || '—')
                          return (
                          <tr key={t.ticket || idx} className="border-b border-slate-900">
                            <td className="py-1 pr-2">
                              #{String(t.ticket).slice(-6)}
                              {t.gridLevel > 1 && (
                                <span className="ml-1 px-1 py-0.5 rounded text-[9px] bg-violet-500/25 text-violet-300 font-bold">
                                  G{t.gridLevel}
                                </span>
                              )}
                            </td>
                            <td className={`py-1 pr-2 font-bold ${t.side === 'BUY' ? 'text-emerald-400' : 'text-red-400'}`}>{t.side}</td>
                            <td className="py-1 pr-2">{t.symbol}</td>
                            <td className="py-1 pr-2">{t.lotSize}</td>
                            <td className="py-1 pr-2">{t.entryPrice}</td>
                            <td className="py-1 pr-2 text-cyan-300">{curPx}</td>
                            <td className="py-1 pr-2">{t.sl} / {t.tp}</td>
                            <td className={`py-1 pr-2 font-bold ${isProfit ? 'text-emerald-400' : 'text-red-400'}`}>
                              {`${isProfit ? '+' : ''}$${pnlVal.toFixed(2)}`}
                              {t.status === 'open' && (
                                <span className={`ml-1.5 px-1.5 py-0.5 rounded text-[9px] uppercase ${isProfit ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'}`}>
                                  {isProfit ? 'Profit' : 'Perte'}
                                </span>
                              )}
                            </td>
                            <td className="py-1 pr-2 uppercase">{t.status === 'open' ? 'EN COURS' : t.status}</td>
                            <td className="py-1 text-right">
                              {t.status === 'open' && t.ticket && (
                                <div className="inline-flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setEditTradeModal({
                                      sessionId: s._id,
                                      ticket: t.ticket,
                                      symbol: t.symbol,
                                      side: t.side,
                                      entryPrice: t.entryPrice,
                                      currentPrice: t.currentPrice || t.entryPrice,
                                      sl: t.sl,
                                      tp: t.tp,
                                    })}
                                    className="text-cyan-400 hover:underline inline-flex items-center gap-0.5"
                                    title="Modifier SL et TP de cette position"
                                  >
                                    <Edit3 className="h-3 w-3" /> SL/TP
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleClosePosition(s._id, t.ticket)}
                                    className="text-red-400 hover:underline"
                                  >
                                    Clôturer
                                  </button>
                                </div>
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
            ))}
          </CardContent>
        </Card>
      )}

      {/* ── MODAL DE LANCEMENT M5 (LOT, MAX TRADES/JOUR, SL, TP, PAIRE) ── */}
      {launchRobot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <form onSubmit={handleStartRobot} className="bg-background border rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-cyan-400" />
                <div>
                  <h3 className="font-bold text-sm">{launchRobot.name}</h3>
                  <span className="text-[11px] text-cyan-400 font-mono">
                    M5 (5 min) • Winrate {launchRobot.winRate}% • Capital min : ${launchRobot.minCapitalUsd || 10}
                  </span>
                </div>
              </div>
              <button type="button" onClick={() => setLaunchRobot(null)}><X className="h-4 w-4" /></button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold block mb-1">Compte Broker MT4 / MT5 (MetaApi) *</label>
                <select
                  required
                  value={launchCfg.accountId}
                  onChange={(e) => setLaunchCfg(c => ({ ...c, accountId: e.target.value }))}
                  className="w-full h-9 px-3 rounded-md border bg-background text-xs font-mono"
                >
                  {accounts.map((a) => (
                    <option key={a._id} value={a._id}>
                      {a.isDemoSimulator ? '🆓 DÉMO LIVE GRATUIT' : `${a.platform.toUpperCase()} BROKER`} #{a.login} ({a.server}) — {Number(a.balance || 0).toFixed(2)} {a.currency}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold block mb-1">
                  {Array.isArray(launchRobot.allowedPairs) && launchRobot.allowedPairs.length === 1
                    ? 'Marché dédié (verrouillé)'
                    : 'Paires surveillées (Scan automatique) *'}
                </label>
                <select
                  value={launchCfg.symbol}
                  onChange={(e) => setLaunchCfg(c => ({ ...c, symbol: e.target.value }))}
                  className="w-full h-9 px-3 rounded-md border bg-background text-xs font-mono font-bold"
                >
                  {!(Array.isArray(launchRobot.allowedPairs) && launchRobot.allowedPairs.length === 1) && (
                    <option value="AUTO">🌐 Toutes les paires — Scan Auto M5 (Recommandé)</option>
                  )}
                  {(launchRobot.allowedPairs?.length ? launchRobot.allowedPairs : FOREX_PAIRS).map((p) => (
                    <option key={p} value={p}>
                      {p === 'XAUUSD' && launchRobot.allowedPairs?.length === 1
                        ? '🥇 XAUUSD — Or / Gold uniquement (M5 · ≥ 1 trade/jour garanti)'
                        : `${p} uniquement (M5)`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Taille du Lot (std 0.01 · dès $10) *</label>
                  <Input
                    type="number"
                    min="0.01"
                    max="50"
                    step="0.01"
                    required
                    value={launchCfg.lotSize}
                    onChange={(e) => setLaunchCfg(c => ({ ...c, lotSize: e.target.value }))}
                    className="font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Max Trades / Jour (programmable) *</label>
                  <Input
                    type="number"
                    min="1"
                    max="100"
                    required
                    value={launchCfg.maxTradesPerDay}
                    onChange={(e) => setLaunchCfg(c => ({ ...c, maxTradesPerDay: e.target.value }))}
                    className="font-mono"
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl border border-cyan-500/30 bg-cyan-500/5 space-y-2.5">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={launchCfg.autoSlTp !== false}
                    onChange={(e) => setLaunchCfg(c => ({ ...c, autoSlTp: e.target.checked }))}
                    className="mt-0.5 accent-cyan-500"
                  />
                  <div>
                    <span className="font-bold text-cyan-300 block">SL &amp; TP Automatique détecté sur chaque signal (ATR)</span>
                    <span className="text-[11px] text-muted-foreground">
                      Le robot calcule automatiquement le meilleur Stop Loss et Take Profit selon la paire et la volatilité. Vous pouvez aussi les modifier à tout moment (avant ou pendant le trade).
                    </span>
                  </div>
                </label>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="font-semibold block mb-1 text-[11px]">
                      Stop Loss (pips) {launchCfg.autoSlTp ? '(fallback)' : '*'}
                    </label>
                    <Input
                      type="number"
                      min="3"
                      max="500"
                      required
                      disabled={launchCfg.autoSlTp !== false}
                      value={launchCfg.slPips}
                      onChange={(e) => setLaunchCfg(c => ({ ...c, slPips: e.target.value }))}
                      className="font-mono disabled:opacity-50"
                    />
                  </div>
                  <div>
                    <label className="font-semibold block mb-1 text-[11px]">
                      Take Profit (pips) {launchCfg.autoSlTp ? '(fallback)' : '*'}
                    </label>
                    <Input
                      type="number"
                      min="2"
                      max="500"
                      required
                      disabled={launchCfg.autoSlTp !== false}
                      value={launchCfg.tpPips}
                      onChange={(e) => setLaunchCfg(c => ({ ...c, tpPips: e.target.value }))}
                      className="font-mono disabled:opacity-50"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button type="button" variant="outline" size="sm" onClick={() => setLaunchRobot(null)}>Annuler</Button>
              <Button type="submit" variant="gradient" size="sm" disabled={starting}>
                {starting ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Play className="h-3.5 w-3.5 mr-1.5" />}
                Démarrer le Robot M5
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* ── MODAL MODIFICATION SL/TP SESSION EN COURS ── */}
      {editSessionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <form onSubmit={handleSaveSessionSettings} className="bg-background border rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b">
              <div className="flex items-center gap-2">
                <Sliders className="h-4 w-4 text-cyan-400" />
                <div>
                  <h3 className="font-bold text-sm">Modifier SL / TP &amp; Paramètres</h3>
                  <span className="text-[11px] text-muted-foreground">{editSessionModal.robotName}</span>
                </div>
              </div>
              <button type="button" onClick={() => setEditSessionModal(null)}><X className="h-4 w-4" /></button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold block mb-1">Paires surveillées</label>
                <select
                  value={editSessionModal.symbol}
                  disabled={editSessionModal.robotSlug === 'royal-m5-gold-apex'}
                  onChange={(e) => setEditSessionModal(m => ({ ...m, symbol: e.target.value }))}
                  className="w-full h-9 px-3 rounded-md border bg-background text-xs font-mono font-bold disabled:opacity-60"
                >
                  {editSessionModal.robotSlug === 'royal-m5-gold-apex' ? (
                    <option value="XAUUSD">🥇 XAUUSD uniquement (Or / Gold M5)</option>
                  ) : (
                    <>
                      <option value="AUTO">🌐 Toutes les paires — Scan Auto M5</option>
                      {FOREX_PAIRS.map((p) => (
                        <option key={p} value={p}>{p} uniquement</option>
                      ))}
                    </>
                  )}
                </select>
              </div>

              <label className="flex items-center gap-2 p-2.5 rounded-lg border border-cyan-500/30 bg-cyan-500/5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editSessionModal.autoSlTp}
                  onChange={(e) => setEditSessionModal(m => ({ ...m, autoSlTp: e.target.checked }))}
                  className="accent-cyan-500"
                />
                <span className="font-semibold text-cyan-300">SL / TP Automatique sur chaque signal (ATR)</span>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Stop Loss (pips)</label>
                  <Input
                    type="number"
                    min="3"
                    max="500"
                    disabled={editSessionModal.autoSlTp}
                    value={editSessionModal.slPips}
                    onChange={(e) => setEditSessionModal(m => ({ ...m, slPips: e.target.value }))}
                    className="font-mono disabled:opacity-50"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Take Profit (pips)</label>
                  <Input
                    type="number"
                    min="2"
                    max="500"
                    disabled={editSessionModal.autoSlTp}
                    value={editSessionModal.tpPips}
                    onChange={(e) => setEditSessionModal(m => ({ ...m, tpPips: e.target.value }))}
                    className="font-mono disabled:opacity-50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Lot</label>
                  <Input
                    type="number"
                    min="0.01"
                    max="50"
                    step="0.01"
                    value={editSessionModal.lotSize}
                    onChange={(e) => setEditSessionModal(m => ({ ...m, lotSize: e.target.value }))}
                    className="font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Max Trades / Jour</label>
                  <Input
                    type="number"
                    min="1"
                    max="100"
                    value={editSessionModal.maxTradesPerDay}
                    onChange={(e) => setEditSessionModal(m => ({ ...m, maxTradesPerDay: e.target.value }))}
                    className="font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button type="button" variant="outline" size="sm" onClick={() => setEditSessionModal(null)}>Annuler</Button>
              <Button type="submit" variant="gradient" size="sm" disabled={savingSlTp}>
                {savingSlTp ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : null}
                Enregistrer
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* ── MODAL MODIFICATION SL/TP POSITION OUVERTE ── */}
      {editTradeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <form onSubmit={handleSaveTradeSlTp} className="bg-background border rounded-2xl w-full max-w-sm p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b">
              <div>
                <h3 className="font-bold text-sm">Modifier SL / TP — {editTradeModal.symbol}</h3>
                <span className="text-[11px] font-mono text-muted-foreground">
                  {editTradeModal.side} #{String(editTradeModal.ticket).slice(-6)} · Entrée {editTradeModal.entryPrice} · Actuel {editTradeModal.currentPrice}
                </span>
              </div>
              <button type="button" onClick={() => setEditTradeModal(null)}><X className="h-4 w-4" /></button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold block mb-1">Nouveau Stop Loss (prix)</label>
                <Input
                  type="number"
                  step="any"
                  required
                  value={editTradeModal.sl}
                  onChange={(e) => setEditTradeModal(m => ({ ...m, sl: e.target.value }))}
                  className="font-mono"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Nouveau Take Profit (prix)</label>
                <Input
                  type="number"
                  step="any"
                  required
                  value={editTradeModal.tp}
                  onChange={(e) => setEditTradeModal(m => ({ ...m, tp: e.target.value }))}
                  className="font-mono"
                />
              </div>
              <p className="text-[11px] text-muted-foreground">
                {editTradeModal.side === 'BUY'
                  ? `Pour un BUY : SL < ${editTradeModal.currentPrice} et TP > ${editTradeModal.currentPrice}.`
                  : `Pour un SELL : SL > ${editTradeModal.currentPrice} et TP < ${editTradeModal.currentPrice}.`}
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button type="button" variant="outline" size="sm" onClick={() => setEditTradeModal(null)}>Annuler</Button>
              <Button type="submit" variant="gradient" size="sm" disabled={savingSlTp}>
                {savingSlTp ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : null}
                Mettre à jour SL / TP
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* ── MODAL ABONNEMENT MENSUEL ROBOTS FOREX (XAF -> PORTEFEUILLE ADMIN) ── */}
      {showPayModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <form onSubmit={handlePaySubscription} className="bg-background border rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b">
              <div className="flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-amber-400" />
                <div>
                  <h3 className="font-bold text-sm">Abonnement Mensuel Robots Forex M5</h3>
                  <span className="text-xs font-mono text-amber-400">{Number(subInfo.monthlyPriceXaf || 15000).toLocaleString()} XAF / mois</span>
                </div>
              </div>
              <button type="button" onClick={() => setShowPayModal(false)}><X className="h-4 w-4" /></button>
            </div>

            <p className="text-xs text-muted-foreground">
              Débloquez la connexion MetaApi MT4/MT5 et nos {robots.length || 6} robots scalping M5 (incluant Smart Grid Multi-Paires &amp; Gold XAUUSD Exclusif, compatibles dès $10) pour 30 jours.
            </p>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Pays</label>
                  <select
                    value={payForm.country}
                    onChange={(e) => setPayForm(f => ({ ...f, country: e.target.value }))}
                    className="w-full h-9 px-3 rounded-md border bg-background text-xs"
                  >
                    <option value="CM">Cameroun (CM)</option>
                    <option value="CI">Côte d'Ivoire (CI)</option>
                    <option value="SN">Sénégal (SN)</option>
                    <option value="BJ">Bénin (BJ)</option>
                    <option value="TG">Togo (TG)</option>
                    <option value="GA">Gabon (GA)</option>
                    <option value="CG">Congo (CG)</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold block mb-1">Opérateur Mobile Money</label>
                  <select
                    value={payForm.operator}
                    onChange={(e) => setPayForm(f => ({ ...f, operator: e.target.value }))}
                    className="w-full h-9 px-3 rounded-md border bg-background text-xs"
                  >
                    <option value="orange">Orange Money</option>
                    <option value="mtn">MTN MoMo</option>
                    <option value="wave">Wave</option>
                    <option value="moov">Moov Money</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-semibold block mb-1">Numéro Mobile Money *</label>
                <Input
                  required
                  placeholder="Ex: 6XXXXXXXX"
                  value={payForm.phoneNumber}
                  onChange={(e) => setPayForm(f => ({ ...f, phoneNumber: e.target.value }))}
                  className="font-mono"
                />
              </div>

              <div>
                <label className="font-semibold block mb-1">Code OTP (si Orange Money CI/SN)</label>
                <Input
                  placeholder="Optionnel selon pays/opérateur"
                  value={payForm.otp}
                  onChange={(e) => setPayForm(f => ({ ...f, otp: e.target.value }))}
                  className="font-mono"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button type="button" variant="outline" size="sm" onClick={() => setShowPayModal(false)}>Annuler</Button>
              <Button type="submit" variant="gradient" size="sm" disabled={paying}>
                {paying ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <CreditCard className="h-3.5 w-3.5 mr-1.5" />}
                Payer {Number(subInfo.monthlyPriceXaf || 15000).toLocaleString()} XAF
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
