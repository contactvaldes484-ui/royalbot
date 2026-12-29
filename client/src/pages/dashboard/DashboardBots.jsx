import React, { useState, useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../components/ui/card'
import { Button } from '../../components/ui/button'
import { Badge } from '../../components/ui/badge'
import { Input } from '../../components/ui/input'
import useStore from '../../store/useStore'
import { derivAPI, binanceAPI, bybitAPI, settingsAPI } from '../../lib/api'
import { startDerivOAuth } from '../../lib/derivOAuth'
import ForexMt4Mt5Section from '../../components/ForexMt4Mt5Section'
import {
  Bot, Play, Square, Pause, ShieldCheck, AlertTriangle, RefreshCw,
  Zap, Bitcoin, Layers, ArrowRight, ExternalLink, CheckCircle2,
  TrendingUp, Clock, Sliders, DollarSign, X, Check, Loader2, Info
} from 'lucide-react'

// Robots de secours Deriv
const DEFAULT_DERIV_BOTS = [
  {
    _id: 'd-1',
    name: 'Digit Over 2 Sniper',
    slug: 'digit-over-2-sniper',
    category: 'deriv',
    contractType: 'DIGITOVER',
    symbols: ['R_100', 'R_75', 'R_50'],
    strategyType: 'digit_analyzer',
    description: 'Sniper algorithmique 1-tick basé sur l\'épuisement statistique des petits chiffres.',
    defaultSettings: { initialStake: 1, maxStake: 30, stopLoss: 20, takeProfit: 50, duration: 1, durationUnit: 't', barrier: '2' },
    winRate: '78-84%',
    badge: 'Sniper 1-Tick Rentable',
  },
  {
    _id: 'd-2',
    name: 'Digit Differ Hunter',
    slug: 'digit-differ-hunter',
    category: 'deriv',
    contractType: 'DIGITDIFF',
    symbols: ['R_100', 'R_50', '1HZ100V'],
    strategyType: 'digit_analyzer',
    description: 'Analyse statistique des 30 derniers ticks pour déterminer le chiffre froid le moins représenté.',
    defaultSettings: { initialStake: 2, maxStake: 50, stopLoss: 30, takeProfit: 60, duration: 1, durationUnit: 't', barrier: '5' },
    winRate: '95-99%',
    badge: 'Ultra Haute Précision',
  },
  {
    _id: 'd-3',
    name: 'Volatility 75 Rise/Fall AI',
    slug: 'v75-rise-fall-ai',
    category: 'deriv',
    contractType: 'CALL',
    symbols: ['R_75', 'R_100'],
    strategyType: 'trend_following',
    description: 'Suivi de tendance momentum par alignement EMA(5)/EMA(13) et confirmation RSI(7).',
    defaultSettings: { initialStake: 1, maxStake: 35, stopLoss: 20, takeProfit: 45, duration: 5, durationUnit: 't' },
    winRate: '72-78%',
    badge: 'Momentum IA',
  },
  {
    _id: 'd-4',
    name: 'Accumulators Scalper Quantum',
    slug: 'accumulators-scalper',
    category: 'deriv',
    contractType: 'ACCU',
    symbols: ['R_50', 'R_100'],
    strategyType: 'accumulator',
    description: 'Croissance exponentielle par tick avec protection automatique de barrière anti-crash.',
    defaultSettings: { initialStake: 1, maxStake: 25, stopLoss: 15, takeProfit: 35, growthRate: 2 },
    winRate: '80-86%',
    badge: 'Accumulator NEW',
  },
  {
    _id: 'd-5',
    name: 'Boom & Crash Spiker',
    slug: 'boom-crash-spiker',
    category: 'deriv',
    contractType: 'PUT',
    symbols: ['BOOM1000', 'CRASH1000'],
    strategyType: 'tick_volatility',
    description: 'Chasseur de pics de volatilité et rebonds post-spike sur Boom 1000 et Crash 1000.',
    defaultSettings: { initialStake: 2, maxStake: 50, stopLoss: 30, takeProfit: 70, duration: 5, durationUnit: 't' },
    winRate: '75-80%',
    badge: 'Spike Hunter',
  },
]

// Robots Binance Crypto
const DEFAULT_BINANCE_BOTS = [
  {
    _id: 'b-1',
    name: 'BTC Grid Master Spot',
    slug: 'btc-grid-spot',
    category: 'binance',
    exchange: 'binance',
    market: 'spot',
    symbol: 'BTC/USDT',
    strategyType: 'grid',
    description: 'Achat à bas prix et revente en continu par quadrillage d\'ordres dans le canal de volatilité.',
    defaultSettings: { initialStake: 20, stopLoss: 50, takeProfit: 100 },
    winRate: '75-82%',
    badge: 'Spot Grid',
  },
  {
    _id: 'b-2',
    name: 'ETH Futures Trend Scalper',
    slug: 'eth-futures-scalper',
    category: 'binance',
    exchange: 'binance',
    market: 'futures',
    symbol: 'ETH/USDT',
    strategyType: 'scalping',
    description: 'Scalping haute fréquence sur cassures de bandes de Bollinger et divergence RSI.',
    defaultSettings: { initialStake: 15, stopLoss: 30, takeProfit: 60, leverage: 5 },
    winRate: '74-80%',
    badge: 'Futures 5x',
  },
  {
    _id: 'b-3',
    name: 'SOL Momentum Surge',
    slug: 'sol-momentum',
    category: 'binance',
    exchange: 'binance',
    market: 'both',
    symbol: 'SOL/USDT',
    strategyType: 'momentum',
    description: 'Détection des poussées de volume anormales et suivi directionnel avec trailing stop.',
    defaultSettings: { initialStake: 10, stopLoss: 25, takeProfit: 50 },
    winRate: '70-76%',
    badge: 'High Volatility',
  },
  {
    _id: 'b-4',
    name: 'BNB Smart DCA Accumulator',
    slug: 'bnb-dca-smart',
    category: 'binance',
    exchange: 'binance',
    market: 'spot',
    symbol: 'BNB/USDT',
    strategyType: 'dca',
    description: 'Dollar Cost Averaging intelligent lors des creux de marché avec sortie progressive à l\'objectif.',
    defaultSettings: { initialStake: 25, stopLoss: 40, takeProfit: 80 },
    winRate: '85-90%',
    badge: 'DCA Sécurisé',
  },
]

// Robots Bybit Multi-Marchés
const DEFAULT_BYBIT_BOTS = [
  {
    _id: 'by-1',
    name: 'Gold (XAU/USDT) Super Trend',
    slug: 'gold-xau-supertrend',
    category: 'bybit',
    exchange: 'bybit',
    market: 'linear',
    symbol: 'XAUUSDT',
    strategyType: 'supertrend',
    description: 'Trading automatique sur l\'Or (XAU) basé sur le SuperTrend H1 et l\'ATR multi-temporel.',
    defaultSettings: { initialStake: 20, stopLoss: 40, takeProfit: 90, leverage: 10 },
    winRate: '76-82%',
    badge: 'Or & Matières Premières',
  },
  {
    _id: 'by-2',
    name: 'EUR/USD Forex Pulse Bybit',
    slug: 'eurusd-pulse-bybit',
    category: 'bybit',
    exchange: 'bybit',
    market: 'linear',
    symbol: 'EURUSDT',
    strategyType: 'forex_pulse',
    description: 'Exploitation des sessions Londres/New York avec cassures de ranges asiatiques sur l\'Euro/Dollar.',
    defaultSettings: { initialStake: 15, stopLoss: 25, takeProfit: 50, leverage: 10 },
    winRate: '73-77%',
    badge: 'Forex Bybit',
  },
  {
    _id: 'by-3',
    name: 'US500 Index Momentum',
    slug: 'us500-index-momentum',
    category: 'bybit',
    exchange: 'bybit',
    market: 'linear',
    symbol: 'SP500USDT',
    strategyType: 'index_flow',
    description: 'Suivi de flux institutionnel sur les indices américains à l\'ouverture des marchés US.',
    defaultSettings: { initialStake: 25, stopLoss: 50, takeProfit: 120, leverage: 5 },
    winRate: '72-78%',
    badge: 'Indices Boursiers',
  },
  {
    _id: 'by-4',
    name: 'Crude Oil (USDT) Breakout',
    slug: 'oil-crude-breakout',
    category: 'bybit',
    exchange: 'bybit',
    market: 'linear',
    symbol: 'OILUSDT',
    strategyType: 'breakout',
    description: 'Stratégie de cassure de volatilité sur le pétrole brut lors des annonces de stocks d\'énergie.',
    defaultSettings: { initialStake: 20, stopLoss: 35, takeProfit: 80, leverage: 5 },
    winRate: '71-75%',
    badge: 'Énergie & Pétrole',
  },
]

export default function DashboardBots() {
  const { user, platformSettings } = useStore()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const initialTab = searchParams.get('tab')
  const [activeTab, setActiveTab] = useState(
    ['forex', 'deriv', 'binance', 'bybit'].includes(initialTab) ? initialTab : 'deriv'
  ) // 'forex' | 'deriv' | 'binance' | 'bybit'
  const [derivBots, setDerivBots] = useState([])
  const [binanceBots, setBinanceBots] = useState([])
  const [bybitBots, setBybitBots] = useState([])
  const [loading, setLoading] = useState(true)

  // Comptes connectés
  const [derivAccounts, setDerivAccounts] = useState([])
  const [binanceAccounts, setBinanceAccounts] = useState([])
  const [bybitAccounts, setBybitAccounts] = useState([])

  // Modal de lancement
  const [selectedBotForStart, setSelectedBotForStart] = useState(null)
  const [stake, setStake] = useState(1)
  const [stopLoss, setStopLoss] = useState(20)
  const [takeProfit, setTakeProfit] = useState(50)
  const [useMartingale, setUseMartingale] = useState(true)
  const [martingaleMultiplier, setMartingaleMultiplier] = useState(2)
  const [starting, setStarting] = useState(false)

  const derivAppId = platformSettings?.derivAppId || '34HkkJSIK047dAEWEgXML'
  const derivReferralLink = platformSettings?.derivReferralLink || 'https://track.deriv.com/_DEFAULT/'
  const binanceReferralLink = platformSettings?.binanceReferralLink || ''
  const bybitReferralLink = platformSettings?.bybitReferralLink || ''

  // Statut de connexion des 3 brokers
  const isDerivConnected = derivAccounts.length > 0
  const isBinanceConnected = binanceAccounts.some(a => a.exchange === 'binance' || !a.exchange)
  const isBybitConnected = bybitAccounts.length > 0 || binanceAccounts.some(a => a.exchange === 'bybit')

  const derivAccount = derivAccounts[0]
  const isOwner = user?.email?.toLowerCase().trim() === 'valdeslando15@gmail.com'
  const isAdmin = isOwner || user?.role === 'admin' || user?.role === 'super_admin'
  const isTrialValid = isOwner || derivAccount?.isTrialValid !== false
  const trialDaysRemaining = isOwner ? 9999 : (derivAccount?.trialDaysRemaining ?? 7)
  const binancePublic = Boolean(platformSettings?.binanceRobotsPublicEnabled)
  const bybitPublic = Boolean(platformSettings?.bybitRobotsPublicEnabled)
  const canAccessBinance = isAdmin || binancePublic
  const canAccessBybit = isAdmin || bybitPublic

  useEffect(() => {
    loadData()
  }, [])

  async function loadData() {
    setLoading(true)
    try {
      // 1. Deriv Bots & Comptes
      const [dBotsRes, dAccRes] = await Promise.all([
        derivAPI.getBots().catch(() => ({ data: { bots: [] } })),
        derivAPI.getAccounts().catch(() => ({ data: { accounts: [] } })),
      ])
      setDerivBots(dBotsRes.data?.bots?.length ? dBotsRes.data.bots : DEFAULT_DERIV_BOTS)
      setDerivAccounts(dAccRes.data?.accounts || [])

      // 2. Binance & Bybit Comptes
      const [bAccRes, byAccRes] = await Promise.all([
        binanceAPI.getAccounts().catch(() => ({ data: { accounts: [] } })),
        bybitAPI.getAccounts().catch(() => ({ data: { accounts: [] } })),
      ])
      setBinanceAccounts(bAccRes.data?.accounts || [])
      setBybitAccounts(byAccRes.data?.accounts || [])

      setBinanceBots(DEFAULT_BINANCE_BOTS)
      setBybitBots(DEFAULT_BYBIT_BOTS)
    } catch (_) {
      setDerivBots(DEFAULT_DERIV_BOTS)
      setBinanceBots(DEFAULT_BINANCE_BOTS)
      setBybitBots(DEFAULT_BYBIT_BOTS)
    } finally {
      setLoading(false)
    }
  }

  function handleOpenStartModal(bot) {
    setSelectedBotForStart(bot)
    setStake(bot.defaultSettings?.initialStake || (bot.category === 'deriv' ? 1 : 20))
    setStopLoss(bot.defaultSettings?.stopLoss || 20)
    setTakeProfit(bot.defaultSettings?.takeProfit || 50)
    setUseMartingale(true)
    const rawMult = Number(bot.defaultSettings?.martingaleMultiplier || 0)
    setMartingaleMultiplier(rawMult > 1 ? rawMult : 2)
  }

  async function handleConfirmStart() {
    if (!selectedBotForStart) return
    setStarting(true)

    try {
      if (selectedBotForStart.category === 'deriv') {
        if (!isDerivConnected) {
          startDerivOAuth(derivAppId)
          return
        }
        // Vider automatiquement le flux en direct du robot précédent
        useStore.getState().clearDerivLiveTrades?.()
        derivAPI.clearTrades?.().catch(() => {})

        await derivAPI.startSession({
          accountId: derivAccount._id,
          botId: selectedBotForStart._id,
          settings: {
            initialStake: Number(stake),
            stopLoss: Number(stopLoss),
            takeProfit: Number(takeProfit),
            martingaleEnabled: useMartingale,
            martingaleMultiplier: useMartingale ? Number(martingaleMultiplier) : 1,
          },
        })
        setSelectedBotForStart(null)
        navigate('/dashboard/deriv')
      } else {
        // Binance ou Bybit
        navigate('/dashboard/binance')
      }
    } catch (err) {
      alert(err.response?.data?.error || err.message)
    } finally {
      setStarting(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* ── TOP HEADER BAR ── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Bot className="h-6 w-6 text-primary" />
            Hub des Robots de Trading Automatisés
          </h1>
          <p className="text-muted-foreground text-sm">
            Tous les robots dans un seul dashboard, organisés par marché : Deriv SmartTrader, Binance Crypto et Bybit Multi-Marchés.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isOwner ? (
            <Badge className="bg-amber-500/20 text-amber-400 border border-amber-500/30 px-3 py-1">
              👑 Propriétaire — Accès à Vie Illimité
            </Badge>
          ) : isTrialValid ? (
            <Badge className="bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-3 py-1">
              ⏱️ Essai Gratuit : {trialDaysRemaining} jours restants
            </Badge>
          ) : (
            <Badge variant="destructive" className="px-3 py-1">
              Essai Expiré
            </Badge>
          )}
        </div>
      </div>

      {/* ── BROKER CONNECTION STATUS PILLS ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Forex MT4/MT5 MetaApi Status */}
        <div
          onClick={() => setActiveTab('forex')}
          className="p-3.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 flex items-center justify-between cursor-pointer hover:border-cyan-400 transition"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-cyan-500/20 flex items-center justify-center text-cyan-400 font-bold">
              <TrendingUp className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-bold flex items-center gap-1.5">
                Forex MT4 / MT5
                <span className="text-[9px] px-1.5 py-0.2 rounded font-bold bg-emerald-500/20 text-emerald-300">M5 ≥80%</span>
              </div>
              <div className="text-[11px] text-muted-foreground">
                4 Robots Scalping MetaApi
              </div>
            </div>
          </div>
          <Button size="sm" variant="outline" className="h-7 text-xs border-cyan-500/40 text-cyan-300">
            Ouvrir
          </Button>
        </div>

        {/* Deriv Status */}
        <div className={`p-3.5 rounded-xl border flex items-center justify-between ${
          isDerivConnected ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-card border-border'
        }`}>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 flex items-center justify-center text-emerald-400 font-bold">
              <Zap className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-bold flex items-center gap-1.5">
                Deriv SmartTrader
                {isDerivConnected && <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {isDerivConnected
                  ? `Connecté · Solde: $${Number(derivAccount?.balance || 0).toFixed(2)} USD`
                  : 'Compte non connecté'}
              </div>
            </div>
          </div>
          {isDerivConnected ? (
            <Link to="/dashboard/deriv">
              <Button size="sm" variant="outline" className="h-7 text-xs">Ouvrir</Button>
            </Link>
          ) : (
            <div className="flex items-center gap-1.5">
              <a
                href={platformSettings?.derivReferralLink || 'https://track.deriv.com/_DEFAULT/'}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10 text-xs font-semibold"
              >
                <ExternalLink className="h-3 w-3" /> Inscription Deriv
              </a>
              <Button size="sm" onClick={() => startDerivOAuth(derivAppId)} className="h-7 text-xs bg-emerald-600 hover:bg-emerald-500 text-white">
                Connecter
              </Button>
            </div>
          )}
        </div>

        {/* Binance Status */}
        <div className={`p-3.5 rounded-xl border flex items-center justify-between ${
          !canAccessBinance
            ? 'bg-muted/20 border-dashed border-border'
            : isBinanceConnected ? 'bg-amber-500/10 border-amber-500/30' : 'bg-card border-border'
        }`}>
          <div className="flex items-center gap-2.5">
            <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold ${
              !canAccessBinance ? 'bg-muted text-muted-foreground' : 'bg-amber-500/20 text-amber-400'
            }`}>
              <Bitcoin className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-bold flex items-center gap-1.5">
                Binance Crypto
                {canAccessBinance && isBinanceConnected && <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />}
                {!canAccessBinance && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded font-bold bg-amber-500/10 text-amber-400 border border-amber-500/30">
                    Bientôt
                  </span>
                )}
                {isAdmin && !binancePublic && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30">
                    Accès Test Admin
                  </span>
                )}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {!canAccessBinance
                  ? 'En cours de finalisation par nos développeurs'
                  : isBinanceConnected ? 'Clés API actives (Spot/Futures)' : 'API non connectée'}
              </div>
            </div>
          </div>
          {canAccessBinance ? (
            <Link to="/dashboard/binance">
              <Button size="sm" variant={isBinanceConnected ? 'outline' : 'default'} className="h-7 text-xs">
                {isAdmin && !binancePublic ? 'Tester (Admin)' : (isBinanceConnected ? 'Gérer' : 'Connecter')}
              </Button>
            </Link>
          ) : (
            <Button size="sm" disabled className="h-7 text-xs opacity-60 cursor-not-allowed bg-muted text-muted-foreground border">
              Bientôt
            </Button>
          )}
        </div>

        {/* Bybit Status */}
        <div className={`p-3.5 rounded-xl border flex items-center justify-between ${
          !canAccessBybit
            ? 'bg-muted/20 border-dashed border-border'
            : isBybitConnected ? 'bg-orange-500/10 border-orange-500/30' : 'bg-card border-border'
        }`}>
          <div className="flex items-center gap-2.5">
            <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold ${
              !canAccessBybit ? 'bg-muted text-muted-foreground' : 'bg-orange-500/20 text-orange-400'
            }`}>
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-bold flex items-center gap-1.5">
                Bybit Multi-Marchés
                {canAccessBybit && isBybitConnected && <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse" />}
                {!canAccessBybit && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded font-bold bg-orange-500/10 text-orange-400 border border-orange-500/30">
                    Bientôt
                  </span>
                )}
                {isAdmin && !bybitPublic && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30">
                    Accès Test Admin
                  </span>
                )}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {!canAccessBybit
                  ? 'En cours de finalisation par nos développeurs'
                  : isBybitConnected ? 'Clés API actives (Forex/Commodities)' : 'API non connectée'}
              </div>
            </div>
          </div>
          {canAccessBybit ? (
            <Link to="/dashboard/binance">
              <Button size="sm" variant={isBybitConnected ? 'outline' : 'default'} className="h-7 text-xs">
                {isAdmin && !bybitPublic ? 'Tester (Admin)' : (isBybitConnected ? 'Gérer' : 'Connecter')}
              </Button>
            </Link>
          ) : (
            <Button size="sm" disabled className="h-7 text-xs opacity-60 cursor-not-allowed bg-muted text-muted-foreground border">
              Bientôt
            </Button>
          )}
        </div>
      </div>

      {/* ── CATEGORY TABS ── */}
      <div className="flex items-center gap-2 border-b pb-2 flex-wrap">
        <button
          onClick={() => setActiveTab('forex')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeTab === 'forex'
              ? 'bg-cyan-600 text-white shadow-md'
              : 'bg-card hover:bg-accent text-muted-foreground'
          }`}
        >
          <TrendingUp className="h-4 w-4" />
          <span>Robots Forex MT4/MT5 (5 min)</span>
          <span className="text-[9px] px-1.5 py-0.2 rounded font-bold bg-emerald-500/20 text-emerald-300">
            ≥80% WR
          </span>
        </button>
        <button
          onClick={() => setActiveTab('deriv')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeTab === 'deriv'
              ? 'bg-emerald-600 text-white shadow-md'
              : 'bg-card hover:bg-accent text-muted-foreground'
          }`}
        >
          <Zap className="h-4 w-4" />
          <span>Robots Deriv SmartTrader ({derivBots.length})</span>
        </button>
        <button
          onClick={() => setActiveTab('binance')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeTab === 'binance'
              ? 'bg-amber-600 text-white shadow-md'
              : 'bg-card hover:bg-accent text-muted-foreground'
          }`}
        >
          <Bitcoin className="h-4 w-4" />
          <span>Robots Binance Crypto ({binanceBots.length})</span>
          {!canAccessBinance && (
            <span className="text-[9px] px-1.5 py-0.2 rounded font-bold bg-amber-500/20 text-amber-300">
              Bientôt
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('bybit')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeTab === 'bybit'
              ? 'bg-orange-600 text-white shadow-md'
              : 'bg-card hover:bg-accent text-muted-foreground'
          }`}
        >
          <Layers className="h-4 w-4" />
          <span>Robots Bybit Multi-Marchés ({bybitBots.length})</span>
          {!canAccessBybit && (
            <span className="text-[9px] px-1.5 py-0.2 rounded font-bold bg-orange-500/20 text-orange-300">
              Bientôt
            </span>
          )}
        </button>
      </div>

      {/* Bannière Mode Testeur Admin */}
      {isAdmin && (activeTab === 'binance' || activeTab === 'bybit') && (
        <div className="p-3.5 rounded-xl bg-purple-950/40 border border-purple-500/30 flex items-center justify-between text-xs text-purple-200">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-purple-400 shrink-0" />
            <span><strong>Mode Test Administrateur :</strong> Vous avez l'accès exclusif pour tester ces robots. Vous pouvez les activer pour les utilisateurs depuis les Paramètres du Dashboard Administrateur.</span>
          </div>
          <Link to="/admin" className="text-purple-300 underline font-semibold shrink-0 ml-2">
            Gérer l'activation
          </Link>
        </div>
      )}

      {/* Bannière Bientôt disponible pour les utilisateurs */}
      {!canAccessBinance && activeTab === 'binance' && (
        <div className="p-8 rounded-2xl bg-gradient-to-r from-amber-950/40 via-slate-900 to-slate-950 border border-amber-500/30 text-center space-y-3">
          <div className="inline-flex p-3 rounded-2xl bg-amber-500/10 text-amber-400">
            <Clock className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-bold text-white">Robots Binance Crypto — Bientôt disponibles</h3>
          <p className="text-sm text-slate-400 max-w-xl mx-auto">
            Nos développeurs travaillent activement sur l'optimisation des stratégies et le filtrage des algorithmes Binance pour garantir une rentabilité optimale. Seul l'administrateur a actuellement accès à cette section pour les phases de test.
          </p>
          <div className="pt-2">
            <Button onClick={() => setActiveTab('deriv')} className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs">
              <Zap className="w-3.5 h-3.5 mr-1.5" /> Utiliser les Robots Deriv SmartTrader (100% Actifs)
            </Button>
          </div>
        </div>
      )}

      {!canAccessBybit && activeTab === 'bybit' && (
        <div className="p-8 rounded-2xl bg-gradient-to-r from-orange-950/40 via-slate-900 to-slate-950 border border-orange-500/30 text-center space-y-3">
          <div className="inline-flex p-3 rounded-2xl bg-orange-500/10 text-orange-400">
            <Clock className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-bold text-white">Robots Bybit Multi-Marchés — Bientôt disponibles</h3>
          <p className="text-sm text-slate-400 max-w-xl mx-auto">
            L'intégration des robots Bybit sur le Forex, Métaux et Indices est en cours de test par l'équipe technique. Seul l'administrateur a actuellement accès à cette section pour tester et calibrer les robots avant leur activation publique.
          </p>
          <div className="pt-2">
            <Button onClick={() => setActiveTab('deriv')} className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs">
              <Zap className="w-3.5 h-3.5 mr-1.5" /> Utiliser les Robots Deriv SmartTrader (100% Actifs)
            </Button>
          </div>
        </div>
      )}

      {/* ── SECTION ROBOTS FOREX MT4 / MT5 M5 (METAAPI) ── */}
      {activeTab === 'forex' && (
        <ForexMt4Mt5Section />
      )}

      {/* ── ROBOTS GRID ── */}
      {activeTab !== 'forex' && (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {(activeTab === 'deriv' ? derivBots : activeTab === 'binance' ? binanceBots : bybitBots).map(bot => {
          const isConnected =
            activeTab === 'deriv' ? isDerivConnected : activeTab === 'binance' ? isBinanceConnected : isBybitConnected

          return (
            <Card key={bot._id} className="flex flex-col justify-between hover:border-primary/50 transition shadow-sm">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className={`p-2 rounded-xl ${
                      activeTab === 'deriv' ? 'bg-emerald-500/10 text-emerald-400' : activeTab === 'binance' ? 'bg-amber-500/10 text-amber-400' : 'bg-orange-500/10 text-orange-400'
                    }`}>
                      <Bot className="h-5 w-5" />
                    </div>
                    <div>
                      <CardTitle className="text-base font-bold">{bot.name}</CardTitle>
                      <span className="text-[11px] text-muted-foreground font-mono">
                        {bot.symbol || bot.symbols?.join(', ') || 'Multi-marchés'}
                      </span>
                    </div>
                  </div>
                  {bot.badge && (
                    <Badge variant="outline" className="text-[10px] shrink-0 font-bold border-emerald-500/40 text-emerald-400">
                      {bot.badge}
                    </Badge>
                  )}
                </div>
                <CardDescription className="text-xs pt-2 line-clamp-2">
                  {bot.description}
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-3 pt-0">
                <div className="grid grid-cols-3 gap-2 p-2 rounded-lg bg-muted/40 text-center text-xs">
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Winrate</span>
                    <span className="font-mono font-bold text-emerald-500">{bot.winRate || '75-80%'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Mise Base</span>
                    <span className="font-mono font-bold">${bot.defaultSettings?.initialStake || 1}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Marché</span>
                    <span className="font-mono font-bold capitalize">{bot.market || 'Deriv'}</span>
                  </div>
                </div>

                {isConnected ? (
                  <Button
                    onClick={() => handleOpenStartModal(bot)}
                    className="w-full text-xs font-bold"
                    variant="gradient"
                  >
                    <Play className="h-3.5 w-3.5 mr-1.5" />
                    Configurer &amp; Lancer
                  </Button>
                ) : (
                  <div className="space-y-1.5">
                    <Button
                      onClick={() => {
                        if (activeTab === 'deriv') startDerivOAuth(derivAppId)
                        else navigate('/dashboard/binance')
                      }}
                      variant="outline"
                      className="w-full text-xs font-semibold border-dashed"
                    >
                      <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
                      Connecter {activeTab === 'deriv' ? 'Deriv' : activeTab === 'binance' ? 'Binance' : 'Bybit'} pour lancer
                    </Button>
                    {activeTab === 'deriv' && (
                      <a
                        href={platformSettings?.derivReferralLink || 'https://track.deriv.com/_DEFAULT/'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-md border border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10 text-xs font-semibold"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Inscription Deriv (Lien de Parrainage)
                      </a>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          )
        })}
      </div>
      )}

      {/* ── MODAL DE LANCEMENT SÉCURISÉ ── */}
      {selectedBotForStart && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
          <div className="bg-background border rounded-2xl w-full max-w-md max-h-[88dvh] shadow-2xl flex flex-col overflow-hidden my-auto">
            <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Bot className="h-5 w-5 text-primary shrink-0" />
                <h3 className="font-bold text-base truncate">Lancer {selectedBotForStart.name}</h3>
              </div>
              <button onClick={() => setSelectedBotForStart(null)} className="text-muted-foreground hover:text-foreground shrink-0">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="px-5 py-4 space-y-3 text-xs overflow-y-auto overscroll-contain flex-1 min-h-0">
              <div>
                <label className="font-semibold block mb-1">Mise initiale (Stake USD)</label>
                <Input
                  type="number"
                  min="0.35"
                  step="0.5"
                  value={stake}
                  onChange={e => setStake(parseFloat(e.target.value) || 1)}
                  className="font-mono text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Take Profit (USD)</label>
                  <Input
                    type="number"
                    min="1"
                    value={takeProfit}
                    onChange={e => setTakeProfit(parseFloat(e.target.value) || 50)}
                    className="font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Stop Loss (USD)</label>
                  <Input
                    type="number"
                    min="1"
                    value={stopLoss}
                    onChange={e => setStopLoss(parseFloat(e.target.value) || 20)}
                    className="font-mono text-sm"
                  />
                </div>
              </div>

              {/* CONTRÔLE STRICT DE LA MARTINGALE */}
              <div className="p-3.5 rounded-xl border bg-card space-y-2.5">
                <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={useMartingale}
                    onChange={e => {
                      const checked = e.target.checked
                      setUseMartingale(checked)
                      if (checked && Number(martingaleMultiplier || 0) <= 1) {
                        setMartingaleMultiplier(2)
                      }
                    }}
                    className="rounded accent-emerald-500 w-4 h-4"
                  />
                  <span>Activer le multiplicateur Martingale après perte</span>
                </label>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  {useMartingale
                    ? `Si activé : après chaque perte, la mise est multipliée par ${Number(martingaleMultiplier || 2)} (mise suivante : ${(Number(stake || 1) * Number(martingaleMultiplier || 2)).toFixed(2)}). Tant que vous perdez, ce multiplicateur s'applique à chaque trade suivant jusqu'au prochain gain, puis retour immédiat à ${stake || 1}.`
                    : 'Martingale désactivée : la mise reste strictement fixe au prix initial (aucune augmentation après perte).'}
                </p>

                {useMartingale && (
                  <div className="pt-1">
                    <div className="flex justify-between items-center mb-1">
                      <label className="font-semibold block text-xs">Multiplicateur Martingale (ex: 2, 3, 5)</label>
                      <span className="text-[11px] font-mono text-emerald-500 font-bold">
                        {`Mise après 1ère perte : ${(Number(stake || 1) * Number(martingaleMultiplier || 2)).toFixed(2)}`}
                      </span>
                    </div>
                    <Input
                      type="number"
                      min="1.1"
                      max="100"
                      step="0.1"
                      value={martingaleMultiplier}
                      onChange={e => setMartingaleMultiplier(e.target.value)}
                      className="font-mono text-xs"
                      placeholder="ex: 2"
                    />
                    <p className="text-[10px] text-muted-foreground mt-1">
                      {`Appliqué après chaque perte consécutive jusqu'au prochain gain, puis retour immédiat à ${stake || 1}.`}
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="flex gap-2 px-5 py-4 border-t bg-background shrink-0">
              <Button variant="outline" onClick={() => setSelectedBotForStart(null)} className="w-1/2">
                Annuler
              </Button>
              <Button
                variant="gradient"
                onClick={handleConfirmStart}
                disabled={starting}
                className="w-1/2"
              >
                {starting ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Play className="h-4 w-4 mr-1" />}
                Démarrer le robot
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
