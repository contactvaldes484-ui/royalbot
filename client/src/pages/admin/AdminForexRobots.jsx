import React, { useState, useEffect, useCallback } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../components/ui/card'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { forexRobotsAPI } from '../../lib/api'
import {
  TrendingUp, Plus, Trash2, Save, Upload, CheckCircle2, AlertCircle,
  Loader2, PlayCircle, Users, Wallet, Settings, Unlock, Lock, FileCode2, Edit3, X
} from 'lucide-react'

export default function AdminForexRobots() {
  const [robots, setRobots] = useState([])
  const [settings, setSettings] = useState({
    forexRobotsMonthlyPriceXaf: 15000,
    forexRobotsSubscriptionEnabled: true,
    forexRobotsFree: false,
    metaApiConfigured: false,
  })
  const [metaApiTokenInput, setMetaApiTokenInput] = useState('')
  const [users, setUsers] = useState([])
  const [paidSubs, setPaidSubs] = useState([])
  const [totalRevenueXaf, setTotalRevenueXaf] = useState(0)
  const [loading, setLoading] = useState(true)
  const [savingSettings, setSavingSettings] = useState(false)
  const [msg, setMsg] = useState(null)
  const [userSearch, setUserSearch] = useState('')

  // Add / Edit robot modal
  const [editingRobot, setEditingRobot] = useState(null) // null = closed, {} = new, or robot doc
  const [robotForm, setRobotForm] = useState({
    name: '', subtitle: 'Scalping M5 MT4/MT5', strategyKey: 'macro_dip_m5', strategyDescription: '', strategyLogic: '',
    winRate: 82, defaultPair: 'AUTO', defaultLot: 0.01, minCapitalUsd: 10, defaultSlPips: 18,
    defaultTpPips: 7, defaultMaxTradesPerDay: 5, platformSupport: 'both',
    robotFileName: '', robotFileMime: '', robotFileData: '', isActive: true,
  })
  const [savingRobot, setSavingRobot] = useState(false)
  const [backtestingId, setBacktestingId] = useState(null)
  const [backtestResult, setBacktestResult] = useState(null)

  const loadData = useCallback(async () => {
    try {
      const { data } = await forexRobotsAPI.adminGetOverview()
      setRobots(data.robots || [])
      if (data.settings) setSettings(data.settings)
      setUsers(data.users || [])
      setPaidSubs(data.paidSubs || [])
      setTotalRevenueXaf(data.totalRevenueXaf || 0)
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.error || err.message })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadData() }, [loadData])

  const saveSettings = async (override = null) => {
    setSavingSettings(true)
    setMsg(null)
    try {
      const payload = override || {
        forexRobotsMonthlyPriceXaf: Number(settings.forexRobotsMonthlyPriceXaf || 0),
        forexRobotsSubscriptionEnabled: settings.forexRobotsSubscriptionEnabled,
        forexRobotsFree: settings.forexRobotsFree,
        ...(metaApiTokenInput.trim() ? { metaApiToken: metaApiTokenInput.trim() } : {}),
      }
      await forexRobotsAPI.adminUpdateSettings(payload)
      if (metaApiTokenInput.trim()) setMetaApiTokenInput('')
      setMsg({ type: 'success', text: 'Paramètres Robots Forex M5 & MetaApi enregistrés !' })
      await loadData()
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.error || err.message })
    } finally {
      setSavingSettings(false)
    }
  }

  const toggleFreeMode = async () => {
    const nextFree = !settings.forexRobotsFree
    await saveSettings({
      forexRobotsFree: nextFree,
      forexRobotsSubscriptionEnabled: !nextFree,
    })
  }

  const openNewRobot = () => {
    setEditingRobot({})
    setRobotForm({
      name: '', subtitle: 'Scalping M5 (MT4/MT5)', strategyKey: 'macro_dip_m5', strategyDescription: '', strategyLogic: '',
      winRate: 82, defaultPair: 'AUTO', defaultLot: 0.01, minCapitalUsd: 10, defaultSlPips: 18,
      defaultTpPips: 7, defaultMaxTradesPerDay: 5, platformSupport: 'both',
      robotFileName: '', robotFileMime: '', robotFileData: '', isActive: true,
    })
  }

  const openEditRobot = (r) => {
    setEditingRobot(r)
    setRobotForm({
      name: r.name || '',
      subtitle: r.subtitle || '',
      strategyKey: r.strategyKey || 'macro_dip_m5',
      strategyDescription: r.strategyDescription || '',
      strategyLogic: r.strategyLogic || '',
      winRate: r.winRate || 82,
      defaultPair: r.defaultPair || 'AUTO',
      defaultLot: r.defaultLot || 0.01,
      minCapitalUsd: r.minCapitalUsd || 10,
      defaultSlPips: r.defaultSlPips || 18,
      defaultTpPips: r.defaultTpPips || 7,
      defaultMaxTradesPerDay: r.defaultMaxTradesPerDay || 5,
      platformSupport: r.platformSupport || 'both',
      robotFileName: r.robotFileName || '',
      robotFileMime: r.robotFileMime || '',
      robotFileData: '',
      isActive: r.isActive !== false,
    })
  }

  const handleEaFileUpload = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const ext = file.name.split('.').pop().toLowerCase()
      const plat = (ext === 'ex4' || ext === 'mq4') ? 'mt4' : (ext === 'ex5' || ext === 'mq5') ? 'mt5' : 'both'
      setRobotForm(f => ({
        ...f,
        name: f.name || file.name.replace(/\.(ex4|ex5|mq4|mq5)$/i, ''),
        platformSupport: plat,
        robotFileName: file.name,
        robotFileMime: file.type || 'application/octet-stream',
        robotFileData: reader.result,
      }))
    }
    reader.readAsDataURL(file)
  }

  const handleSaveRobot = async (e) => {
    e.preventDefault()
    setSavingRobot(true)
    setMsg(null)
    try {
      const payload = { ...robotForm }
      if (editingRobot?._id && !payload.robotFileData) delete payload.robotFileData
      if (editingRobot?._id) {
        await forexRobotsAPI.adminUpdateRobot(editingRobot._id, payload)
        setMsg({ type: 'success', text: 'Stratégie & paramètres du robot mis à jour !' })
      } else {
        await forexRobotsAPI.adminCreateRobot(payload)
        setMsg({ type: 'success', text: 'Nouveau robot Forex M5 ajouté avec succès !' })
      }
      setEditingRobot(null)
      await loadData()
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.error || err.message })
    } finally {
      setSavingRobot(false)
    }
  }

  const handleDeleteRobot = async (id) => {
    if (!confirm('Supprimer définitivement ce robot Forex ?')) return
    try {
      await forexRobotsAPI.adminDeleteRobot(id)
      await loadData()
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.error || err.message })
    }
  }

  const handleLiveBacktest = async (r) => {
    setBacktestingId(r._id)
    setBacktestResult(null)
    try {
      const targetPairs = Array.isArray(r.allowedPairs) && r.allowedPairs.length === 1
        ? r.allowedPairs
        : ['EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD']
      const { data } = await forexRobotsAPI.adminBacktestRobot(r._id, targetPairs)
      setBacktestResult({ name: r.name, ...data })
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.error || err.message })
    } finally {
      setBacktestingId(null)
    }
  }

  const handleToggleUserSub = async (u) => {
    const active = Boolean(u.forexSubscription?.isActive)
    try {
      await forexRobotsAPI.adminActivateUserSub(u._id, active ? { deactivate: true } : { days: 30 })
      setMsg({ type: 'success', text: active ? `Abonnement Forex révoqué pour ${u.email}` : `Abonnement Forex activé 30 jours pour ${u.email}` })
      await loadData()
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.error || err.message })
    }
  }

  const handleConfirmPendingSub = async (subId) => {
    try {
      await forexRobotsAPI.adminConfirmSub(subId, {})
      setMsg({ type: 'success', text: 'Paiement confirmé et crédité au portefeuille administrateur !' })
      await loadData()
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.error || err.message })
    }
  }

  const filteredUsers = users.filter(u =>
    !userSearch.trim() ||
    `${u.firstName} ${u.lastName} ${u.email}`.toLowerCase().includes(userSearch.toLowerCase())
  )

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-violet-500" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <TrendingUp className="h-6 w-6 text-cyan-400" />
            Gestion des Robots Forex M5 (MT4 / MT5 MetaApi)
          </h1>
          <p className="text-xs text-muted-foreground">
            Gérez les stratégies M5 ≥ 80% win rate, importez des fichiers robots MT4/MT5 (.ex4/.ex5/.mq4/.mq5), gérez les abonnements mensuels et la gratuité.
          </p>
        </div>
        <Button variant="gradient" size="sm" onClick={openNewRobot}>
          <Plus className="h-4 w-4 mr-1.5" /> Ajouter / Importer Robot MT4/MT5
        </Button>
      </div>

      {msg && (
        <div className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
          msg.type === 'error' ? 'bg-red-500/10 border-red-500/30 text-red-400' : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
        }`}>
          <span className="flex items-center gap-2">
            {msg.type === 'error' ? <AlertCircle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
            {msg.text}
          </span>
          <button onClick={() => setMsg(null)}><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {/* ── TARIFICATION, MODE GRATUIT & METAAPI TOKEN ── */}
      <div className="grid md:grid-cols-3 gap-4">
        <Card className="md:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <Settings className="h-4 w-4 text-violet-400" />
              Abonnement Mensuel, Gratuité &amp; Clé MetaApi Cloud
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold block mb-1">Prix de l'abonnement mensuel (XAF)</label>
                <Input
                  type="number"
                  min="0"
                  value={settings.forexRobotsMonthlyPriceXaf}
                  onChange={(e) => setSettings(s => ({ ...s, forexRobotsMonthlyPriceXaf: e.target.value }))}
                  className="font-mono"
                />
                <p className="text-[10px] text-muted-foreground mt-1">
                  Tous les abonnements payés créditent immédiatement votre Portefeuille Administrateur.
                </p>
              </div>
              <div>
                <label className="font-semibold block mb-1">
                  Clé API MetaApi (metaapi.cloud) {settings.metaApiConfigured ? '✅ Configurée' : '⚠️ Non configurée'}
                </label>
                <Input
                  type="password"
                  placeholder={settings.metaApiConfigured ? 'Laisser vide pour conserver la clé actuelle' : 'Collez votre MetaApi Auth Token...'}
                  value={metaApiTokenInput}
                  onChange={(e) => setMetaApiTokenInput(e.target.value)}
                  className="font-mono"
                />
                <p className="text-[10px] text-muted-foreground mt-1">
                  Également modifiable dans Paramètres Administrateur → Brokers.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={settings.forexRobotsFree ? 'destructive' : 'outline'}
                  onClick={toggleFreeMode}
                  disabled={savingSettings}
                >
                  {settings.forexRobotsFree ? (
                    <><Lock className="h-3.5 w-3.5 mr-1.5" /> Réactiver l'abonnement payant</>
                  ) : (
                    <><Unlock className="h-3.5 w-3.5 mr-1.5" /> Désactiver abonnement (Rendre 100% Gratuit)</>
                  )}
                </Button>
                <Badge variant={settings.forexRobotsFree ? 'success' : 'secondary'}>
                  {settings.forexRobotsFree ? 'Mode Gratuit Actif' : 'Abonnement Mensuel Requis'}
                </Badge>
              </div>
              <Button size="sm" variant="gradient" onClick={() => saveSettings()} disabled={savingSettings}>
                {savingSettings ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Save className="h-3.5 w-3.5 mr-1.5" />}
                Enregistrer les paramètres
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="border-emerald-500/30 bg-emerald-500/5">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2 text-emerald-400">
              <Wallet className="h-4 w-4" /> Revenus Robots Forex
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <div className="text-2xl font-black font-mono text-emerald-400">
              {Number(totalRevenueXaf || 0).toLocaleString()} XAF
            </div>
            <p className="text-xs text-muted-foreground">
              Total encaissé via abonnements mensuels Forex (versé au Portefeuille Administrateur).
            </p>
          </CardContent>
        </Card>
      </div>

      {backtestResult && (
        <div className="p-3.5 rounded-xl border border-cyan-500/30 bg-cyan-950/30 text-xs flex items-center justify-between">
          <span>
            <strong>Backtest Live Yahoo M5 ({backtestResult.name}) :</strong> {backtestResult.totalTrades} trades ({backtestResult.wins}W / {backtestResult.losses}L) — Win Rate : <strong className="text-emerald-400">{backtestResult.winRate}%</strong> | Net : <strong>{backtestResult.netPips} pips</strong> ({backtestResult.pairs.join(', ')})
          </span>
          <button onClick={() => setBacktestResult(null)}><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {/* ── LISTE DES ROBOTS FOREX M5 (MODIFIER STRATÉGIE / SUPPRIMER / BACKTEST) ── */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Robots Forex M5 &amp; Fichiers MT4/MT5 ({robots.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {robots.map((r) => (
            <div key={r._id} className="p-4 rounded-xl border bg-card/60 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1 flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-sm">{r.name}</span>
                  <Badge className="text-[10px] bg-cyan-500/20 text-cyan-300">M5</Badge>
                  <Badge className="text-[10px] bg-emerald-500/20 text-emerald-300">Min ${r.minCapitalUsd || 10}</Badge>
                  <Badge variant="outline" className="text-[10px] uppercase">{r.platformSupport}</Badge>
                  <Badge variant="success" className="text-[10px]">WR {Number(r.winRate || 80).toFixed(2)}%</Badge>
                  {r.robotFileName && (
                    <Badge className="text-[10px] bg-violet-500/20 text-violet-300">
                      <FileCode2 className="h-3 w-3 mr-1" /> {r.robotFileName}
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">{r.strategyDescription}</p>
                {r.strategyLogic && (
                  <p className="text-[11px] font-mono text-cyan-300/90 bg-slate-950/60 p-2 rounded border border-slate-800">
                    {r.strategyLogic}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button size="sm" variant="outline" className="text-xs" onClick={() => handleLiveBacktest(r)} disabled={backtestingId === r._id}>
                  {backtestingId === r._id ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <PlayCircle className="h-3.5 w-3.5 mr-1" />}
                  Tester M5
                </Button>
                <Button size="sm" variant="outline" className="text-xs" onClick={() => openEditRobot(r)}>
                  <Edit3 className="h-3.5 w-3.5 mr-1" /> Modifier Stratégie
                </Button>
                <Button size="sm" variant="ghost" className="text-red-400 hover:text-red-300" onClick={() => handleDeleteRobot(r._id)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* ── ACTIVATION MANUELLE ABONNEMENT UTILISATEUR & PAIEMENTS ── */}
      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <Users className="h-4 w-4 text-cyan-400" />
              Activer / Désactiver l'Abonnement Forex d'un Utilisateur
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input
              placeholder="Rechercher un utilisateur par nom ou email..."
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              className="text-xs"
            />
            <div className="max-h-72 overflow-y-auto space-y-2">
              {filteredUsers.slice(0, 25).map((u) => {
                const active = Boolean(u.forexSubscription?.isActive)
                return (
                  <div key={u._id} className="p-2.5 rounded-lg border flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{u.firstName} {u.lastName}</div>
                      <div className="text-[11px] text-muted-foreground truncate">{u.email}</div>
                    </div>
                    <Button
                      size="sm"
                      variant={active ? 'destructive' : 'gradient'}
                      className="h-7 text-[11px] shrink-0"
                      onClick={() => handleToggleUserSub(u)}
                    >
                      {active ? 'Désactiver' : 'Activer 30j'}
                    </Button>
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Historique Abonnements Robots Forex M5 ({paidSubs.length})</CardTitle>
          </CardHeader>
          <CardContent className="max-h-80 overflow-y-auto space-y-2 text-xs">
            {paidSubs.length === 0 ? (
              <p className="text-muted-foreground text-center py-6">Aucun abonnement enregistré pour l'instant.</p>
            ) : paidSubs.map((s) => (
              <div key={s._id} className="p-2.5 rounded-lg border flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold truncate">{s.user?.email || 'Utilisateur'}</div>
                  <div className="text-[11px] text-muted-foreground font-mono">
                    {Number(s.amount || 0).toLocaleString()} {s.currency || 'XAF'} • {s.paymentMethod} • {s.paymentStatus}
                  </div>
                </div>
                {s.paymentStatus === 'pending' ? (
                  <Button size="sm" variant="gradient" className="h-7 text-[11px]" onClick={() => handleConfirmPendingSub(s._id)}>
                    Confirmer
                  </Button>
                ) : (
                  <Badge variant={s.paymentStatus === 'confirmed' ? 'success' : 'secondary'} className="text-[10px]">
                    {s.paymentStatus}
                  </Badge>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* ── MODAL AJOUT / ÉDITION ROBOT OU FICHIER MT4/MT5 (.EX4/.EX5/.MQ4/.MQ5) ── */}
      {editingRobot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <form onSubmit={handleSaveRobot} className="bg-background border rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-3 max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between pb-2 border-b">
              <h3 className="font-bold text-sm">
                {editingRobot._id ? `Modifier : ${editingRobot.name}` : 'Ajouter Robot Forex M5 / Importer Fichier MT4-MT5'}
              </h3>
              <button type="button" onClick={() => setEditingRobot(null)}><X className="h-4 w-4" /></button>
            </div>

            <div className="p-3 rounded-xl border border-dashed border-violet-500/40 bg-violet-500/5 space-y-2">
              <label className="font-semibold block text-violet-300">
                Importer un fichier robot MT4 ou MT5 (.ex4, .ex5, .mq4, .mq5) — Optionnel
              </label>
              <input type="file" accept=".ex4,.ex5,.mq4,.mq5" onChange={handleEaFileUpload} className="block w-full text-xs" />
              {robotForm.robotFileName && (
                <span className="text-[11px] text-emerald-400 font-mono block">Fichier prêt : {robotForm.robotFileName}</span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold block mb-1">Nom du robot *</label>
                <Input required value={robotForm.name} onChange={(e) => setRobotForm(f => ({ ...f, name: e.target.value }))} />
              </div>
              <div>
                <label className="font-semibold block mb-1">Compatibilité MT4 / MT5</label>
                <select value={robotForm.platformSupport} onChange={(e) => setRobotForm(f => ({ ...f, platformSupport: e.target.value }))}
                  className="w-full h-9 px-2.5 rounded-md border bg-background">
                  <option value="both">MT4 &amp; MT5</option>
                  <option value="mt5">MT5 uniquement</option>
                  <option value="mt4">MT4 uniquement</option>
                </select>
              </div>
            </div>

            <div>
              <label className="font-semibold block mb-1">Moteur de Stratégie M5</label>
              <select
                value={robotForm.strategyKey}
                onChange={(e) => setRobotForm(f => ({ ...f, strategyKey: e.target.value }))}
                className="w-full h-9 px-2.5 rounded-md border bg-background"
              >
                <option value="smart_grid_m5">Smart Grid Protégé M5 (Multi-Paires Auto)</option>
                <option value="gold_apex_m5">Gold XAUUSD Apex M5 (Or uniquement · ≥1 trade/j)</option>
                <option value="macro_dip_m5">Macro Dip Sniper M5</option>
                <option value="bb_zscore_m5">BB Z-Score Snap M5</option>
                <option value="ema_pullback_m5">EMA Pullback M5</option>
                <option value="stoch_trend_m5">Stoch-EMA50 Trend Scalp M5</option>
                <option value="ea_file_m5">Fichier EA MT4/MT5 (.ex4/.ex5/.mq4/.mq5)</option>
                <option value="custom_m5">Stratégie personnalisée M5</option>
              </select>
            </div>

            <div>
              <label className="font-semibold block mb-1">Description</label>
              <Input value={robotForm.strategyDescription} onChange={(e) => setRobotForm(f => ({ ...f, strategyDescription: e.target.value }))} />
            </div>

            <div>
              <label className="font-semibold block mb-1">Stratégie intégrée (Logique M5 modifiable)</label>
              <textarea
                rows={3}
                value={robotForm.strategyLogic}
                onChange={(e) => setRobotForm(f => ({ ...f, strategyLogic: e.target.value }))}
                className="w-full px-3 py-2 rounded-md border bg-background font-mono text-[11px]"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="font-semibold block mb-1">Win Rate (%)</label>
                <Input type="number" step="0.01" value={robotForm.winRate} onChange={(e) => setRobotForm(f => ({ ...f, winRate: Number(e.target.value) }))} />
              </div>
              <div>
                <label className="font-semibold block mb-1">Paire défaut</label>
                <Input value={robotForm.defaultPair} onChange={(e) => setRobotForm(f => ({ ...f, defaultPair: e.target.value.toUpperCase() }))} />
              </div>
              <div>
                <label className="font-semibold block mb-1">Lot défaut</label>
                <Input type="number" step="0.01" value={robotForm.defaultLot} onChange={(e) => setRobotForm(f => ({ ...f, defaultLot: Number(e.target.value) }))} />
              </div>
              <div>
                <label className="font-semibold block mb-1">SL défaut (pips)</label>
                <Input type="number" value={robotForm.defaultSlPips} onChange={(e) => setRobotForm(f => ({ ...f, defaultSlPips: Number(e.target.value) }))} />
              </div>
              <div>
                <label className="font-semibold block mb-1">TP défaut (pips)</label>
                <Input type="number" value={robotForm.defaultTpPips} onChange={(e) => setRobotForm(f => ({ ...f, defaultTpPips: Number(e.target.value) }))} />
              </div>
              <div>
                <label className="font-semibold block mb-1">Max Trades/j</label>
                <Input type="number" value={robotForm.defaultMaxTradesPerDay} onChange={(e) => setRobotForm(f => ({ ...f, defaultMaxTradesPerDay: Number(e.target.value) }))} />
              </div>
              <div>
                <label className="font-semibold block mb-1">Capital min ($)</label>
                <Input type="number" min="1" value={robotForm.minCapitalUsd} onChange={(e) => setRobotForm(f => ({ ...f, minCapitalUsd: Number(e.target.value) }))} />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button type="button" variant="outline" size="sm" onClick={() => setEditingRobot(null)}>Annuler</Button>
              <Button type="submit" variant="gradient" size="sm" disabled={savingRobot}>
                {savingRobot ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Save className="h-3.5 w-3.5 mr-1.5" />}
                Enregistrer
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
