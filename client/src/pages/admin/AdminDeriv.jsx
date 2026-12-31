import React, { useEffect, useState } from 'react'
import { useSearchParams, useLocation } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../components/ui/card'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { Badge } from '../../components/ui/badge'
import { adminDerivAPI, settingsAPI } from '../../lib/api'
import useStore from '../../store/useStore'
import RoyalbotBotBuilder from '../../components/deriv/blockly-builder/RoyalbotBotBuilder'
import {
  Bot, Plus, ShieldCheck, Clock, CheckCircle2, XCircle, Trash2,
  Edit, RefreshCw, ExternalLink, Settings, Activity, Users, Layers,
  Upload, FileCode, FileText, Check, AlertCircle, Loader2, Sparkles, Code
} from 'lucide-react'

export default function AdminDeriv() {
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const initialTab = searchParams.get('tab') || (location.pathname.includes('builder') ? 'builder' : 'bots')
  const [activeTab, setActiveTab] = useState(initialTab) // 'bots' | 'builder' | 'accounts' | 'settings'
  const [bots, setBots] = useState([])
  const [accounts, setAccounts] = useState([])
  const [referralSearch, setReferralSearch] = useState('')
  const [referralFilter, setReferralFilter] = useState('all')
  const [stats, setStats] = useState(null)
  const [settings, setSettings] = useState(null)
  const [derivBotBuilderEnabled, setDerivBotBuilderEnabled] = useState(true)
  const [loading, setLoading] = useState(true)
  const [builderBot, setBuilderBot] = useState(null)

  const openInBotBuilder = (bot) => {
    setBuilderBot(bot)
    setActiveTab('builder')
  }

  // Modal création manuelle de robot
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingBot, setEditingBot] = useState(null)
  const [botForm, setBotForm] = useState({
    name: '',
    slug: '',
    tier: 'all',
    contractType: 'DIGITOVER',
    symbols: 'R_100, R_75, R_50, R_25, R_10',
    strategyType: 'digit_analyzer',
    initialStake: 1,
    maxStake: 50,
    stopLoss: 20,
    takeProfit: 50,
    duration: 1,
    barrier: '2',
    martingaleMultiplier: 2,
    maxMartingaleSteps: 4,
    lossFactor: 1,
    customLogicCode: '',
    winRate: '75-80%',
    badge: 'Automatisé',
  })

  // Modal Upload de Fichier Robot Deriv (.xml / .json)
  const [showUploadModal, setShowUploadModal] = useState(false)
  const [uploadFile, setUploadFile] = useState(null)
  const [parsedPreview, setParsedPreview] = useState(null)
  const [parsingLoading, setParsingLoading] = useState(false)
  const [uploadPlanTier, setUploadPlanTier] = useState('deriv-starter')
  const [uploadBotName, setUploadBotName] = useState('')
  const [uploadDescription, setUploadDescription] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')

  // Settings parrainage & API
  const [derivReferralLink, setDerivReferralLink] = useState('')
  const [derivPartnerId, setDerivPartnerId] = useState('')
  const [derivAppId, setDerivAppId] = useState('34HkkJSIK047dAEWEgXML')
  const [derivWsUrl, setDerivWsUrl] = useState('wss://ws.derivws.com/websockets/v3')
  const [derivTrialDays, setDerivTrialDays] = useState(7)
  const [savingSettings, setSavingSettings] = useState(false)
  const [togglingBuilder, setTogglingBuilder] = useState(false)

  useEffect(() => {
    loadData()
  }, [])

  async function loadData() {
    setLoading(true)
    try {
      const [botsRes, accsRes, statsRes, setRes] = await Promise.all([
        adminDerivAPI.getBots(),
        adminDerivAPI.getAccounts(),
        adminDerivAPI.getStats(),
        settingsAPI.get(),
      ])
      setBots(botsRes.data?.bots || [])
      setAccounts(accsRes.data?.accounts || [])
      setStats(statsRes.data || null)
      if (setRes.data?.settings) {
        setSettings(setRes.data.settings)
        setDerivReferralLink(setRes.data.settings.derivReferralLink || '')
        setDerivPartnerId(setRes.data.settings.derivPartnerId || '')
        setDerivAppId(setRes.data.settings.derivAppId || '34HkkJSIK047dAEWEgXML')
        setDerivWsUrl(setRes.data.settings.derivWsUrl || 'wss://ws.derivws.com/websockets/v3')
        setDerivTrialDays(setRes.data.settings.derivTrialDays !== undefined ? setRes.data.settings.derivTrialDays : 7)
        setDerivBotBuilderEnabled(setRes.data.settings.derivBotBuilderEnabled !== false)
      }
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const handleFileSelect = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadFile(file)
    setParsingLoading(true)
    setParsedPreview(null)
    setUploadError('')
    try {
      const text = await file.text()
      const { data } = await adminDerivAPI.parseBotFile({ fileName: file.name, fileContent: text })
      setParsedPreview(data)
      setUploadBotName(data.parsed?.name || file.name.replace(/\.[^/.]+$/, ''))
    } catch (err) {
      setUploadError(err.response?.data?.error || 'Erreur lors de la lecture du fichier robot.')
    } finally {
      setParsingLoading(false)
    }
  }

  const handleUploadSubmit = async (e) => {
    e.preventDefault()
    if (!uploadFile) return
    setUploading(true)
    setUploadError('')
    try {
      const text = await uploadFile.text()
      await adminDerivAPI.uploadBotFile({
        fileName: uploadFile.name,
        fileContent: text,
        planTier: uploadPlanTier,
        botName: uploadBotName,
        customDescription: uploadDescription,
      })
      setShowUploadModal(false)
      setUploadFile(null)
      setParsedPreview(null)
      await loadData()
      alert('Robot Deriv importé avec succès et activé sur le catalogue !')
    } catch (err) {
      setUploadError(err.response?.data?.error || err.message)
    } finally {
      setUploading(false)
    }
  }

  async function handleSaveBot(e) {
    e.preventDefault()
    try {
      const payload = {
        name: botForm.name,
        slug: botForm.slug.toLowerCase().trim(),
        tier: botForm.tier,
        contractType: botForm.contractType,
        symbols: botForm.symbols.split(',').map(s => s.trim()).filter(Boolean),
        strategyType: botForm.strategyType,
        defaultSettings: {
          initialStake: Number(botForm.initialStake),
          maxStake: Number(botForm.maxStake),
          stopLoss: Number(botForm.stopLoss),
          takeProfit: Number(botForm.takeProfit),
          duration: Number(botForm.duration),
          durationUnit: 't',
          barrier: botForm.barrier,
          martingaleMultiplier: Number(botForm.martingaleMultiplier),
          maxMartingaleSteps: Number(botForm.maxMartingaleSteps),
          lossFactor: botForm.lossFactor !== undefined && botForm.lossFactor !== '' ? Number(botForm.lossFactor) : 1,
          customLogicCode: botForm.customLogicCode || '',
        },
        customLogicCode: botForm.customLogicCode || '',
        winRate: botForm.winRate,
        badge: botForm.badge,
      }

      if (editingBot) {
        await adminDerivAPI.updateBot(editingBot._id, payload)
      } else {
        await adminDerivAPI.createBot(payload)
      }

      setShowCreateModal(false)
      setEditingBot(null)
      await loadData()
    } catch (err) {
      alert(err.response?.data?.error || err.message)
    }
  }

  async function handleDeleteBot(id) {
    if (!confirm('Supprimer ce robot Deriv ?')) return
    try {
      await adminDerivAPI.deleteBot(id)
      await loadData()
    } catch (err) {
      alert(err.response?.data?.error || err.message)
    }
  }

  async function handleToggleAffiliate(id) {
    try {
      await adminDerivAPI.toggleAffiliate(id)
      await loadData()
    } catch (err) {
      alert(err.message)
    }
  }

  async function handleExtendTrial(id) {
    try {
      await adminDerivAPI.extendTrial(id, 7)
      await loadData()
    } catch (err) {
      alert(err.message)
    }
  }

  async function handleQuickToggleBotBuilder() {
    const nextVal = !derivBotBuilderEnabled
    setTogglingBuilder(true)
    try {
      const api = (await import('../../lib/api')).default
      await api.put('/admin/settings', { derivBotBuilderEnabled: nextVal })
      setDerivBotBuilderEnabled(nextVal)
      await useStore.getState().fetchPlatformSettings().catch(() => {})
      await loadData()
    } catch (err) {
      alert(err.response?.data?.error || err.message)
    } finally {
      setTogglingBuilder(false)
    }
  }

  async function handleSaveSettings(e) {
    e.preventDefault()
    setSavingSettings(true)
    try {
      // Endpoint admin settings
      const api = (await import('../../lib/api')).default
      await api.put('/admin/settings', {
        derivReferralLink,
        derivPartnerId,
        derivAppId,
        derivWsUrl,
        derivTrialDays: Number(derivTrialDays) || 7,
        derivBotBuilderEnabled,
      })
      await useStore.getState().fetchPlatformSettings().catch(() => {})
      alert('Paramètres Deriv enregistrés !')
      await loadData()
    } catch (err) {
      alert(err.response?.data?.error || err.message)
    } finally {
      setSavingSettings(false)
    }
  }

  function openEditModal(bot) {
    const isDigitOver2 = String(bot.slug || '').toLowerCase().includes('digit-over-2') || String(bot.name || '').toLowerCase().includes('digit over 2')
    setEditingBot(bot)
    setBotForm({
      name: bot.name,
      slug: bot.slug,
      tier: bot.tier || 'all',
      contractType: bot.contractType || 'DIGITOVER',
      symbols: bot.symbols?.join(', ') || 'R_100, R_75',
      strategyType: bot.strategyType || 'digit_analyzer',
      initialStake: bot.defaultSettings?.initialStake || 1,
      maxStake: bot.defaultSettings?.maxStake || 50,
      stopLoss: bot.defaultSettings?.stopLoss || 20,
      takeProfit: bot.defaultSettings?.takeProfit || 50,
      duration: bot.defaultSettings?.duration || 1,
      barrier: bot.defaultSettings?.barrier !== undefined ? bot.defaultSettings.barrier : '2',
      martingaleMultiplier: bot.defaultSettings?.martingaleMultiplier || 2,
      maxMartingaleSteps: bot.defaultSettings?.maxMartingaleSteps || 4,
      lossFactor: bot.defaultSettings?.lossFactor !== undefined ? bot.defaultSettings.lossFactor : (isDigitOver2 ? 0.12 : 1),
      customLogicCode: bot.defaultSettings?.customLogicCode || bot.customLogicCode || '',
      winRate: bot.winRate || '75-80%',
      badge: bot.badge || 'Automatisé',
    })
    setShowCreateModal(true)
  }

  return (
    <div className="space-y-6">
      {/* ── EN-TÊTE ADMIN DERIV ───────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-2xl bg-gradient-to-r from-emerald-950/60 via-slate-900 to-slate-950 border border-emerald-500/30">
        <div>
          <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-500/40 mb-2">
            Panneau d'Administration Dédié
          </Badge>
          <h1 className="text-2xl font-extrabold text-white">Gestion Deriv Broker & SmartTrader</h1>
          <p className="text-xs text-slate-400 mt-1">
            Gérez vos robots Deriv en quantité illimitée, suivez les essais gratuits de 7 jours et validez les parrainages.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            onClick={() => setActiveTab('builder')}
            className="bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 text-white font-bold shadow-lg shadow-cyan-500/20"
          >
            <Sparkles className="w-4 h-4 mr-2" />
            Bot Builder (Studio)
          </Button>

          <Button
            onClick={() => {
              setUploadFile(null)
              setParsedPreview(null)
              setUploadBotName('')
              setUploadDescription('')
              setUploadError('')
              setShowUploadModal(true)
            }}
            className="bg-cyan-600 hover:bg-cyan-500 text-white font-bold"
          >
            <Upload className="w-4 h-4 mr-2" />
            Importer un Fichier Robot (.xml / .json)
          </Button>

          <Button
            onClick={() => {
              setEditingBot(null)
              setBotForm({
                name: '',
                slug: '',
                tier: 'all',
                contractType: 'DIGITOVER',
                symbols: 'R_100, R_75, R_50, R_25, R_10',
                strategyType: 'digit_analyzer',
                initialStake: 1,
                maxStake: 50,
                stopLoss: 20,
                takeProfit: 50,
                duration: 1,
                barrier: '2',
                martingaleMultiplier: 2,
                maxMartingaleSteps: 4,
                lossFactor: 1,
                customLogicCode: '',
                winRate: '75-80%',
                badge: 'Automatisé',
              })
              setShowCreateModal(true)
            }}
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
          >
            <Plus className="w-4 h-4 mr-2" />
            Ajouter un Robot
          </Button>
        </div>
      </div>

      {/* ── KPIS DERIV ────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="bg-slate-900 border-slate-800">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-400">Comptes Deriv</div>
              <div className="text-2xl font-bold text-white mt-1">{stats?.totalAccounts || 0}</div>
            </div>
            <Users className="w-6 h-6 text-emerald-400" />
          </CardContent>
        </Card>

        <Card className="bg-slate-900 border-slate-800">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-400">Affiliés Partenaires</div>
              <div className="text-2xl font-bold text-cyan-400 mt-1">{stats?.verifiedAffiliates || 0}</div>
            </div>
            <ShieldCheck className="w-6 h-6 text-cyan-400" />
          </CardContent>
        </Card>

        <Card className="bg-slate-900 border-slate-800">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-400">Robots Déployés</div>
              <div className="text-2xl font-bold text-purple-400 mt-1">{stats?.totalBots || bots.length}</div>
            </div>
            <Bot className="w-6 h-6 text-purple-400" />
          </CardContent>
        </Card>

        <Card className="bg-slate-900 border-slate-800">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-400">Sessions Actives</div>
              <div className="text-2xl font-bold text-emerald-400 mt-1">{stats?.activeSessions || 0}</div>
            </div>
            <Activity className="w-6 h-6 text-emerald-400" />
          </CardContent>
        </Card>
      </div>

      {/* ── CONTRÔLE RAPIDE 1-CLIC : ACTIVATION BOT BUILDER UTILISATEURS ── */}
      <div className="p-4 rounded-2xl bg-slate-900/90 border border-cyan-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-white">Bot Builder chez les Utilisateurs</h3>
              {derivBotBuilderEnabled ? (
                <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-500/40 text-[10px]">
                  ✓ ACTIVÉ (Visible sur le dashboard utilisateur)
                </Badge>
              ) : (
                <Badge className="bg-rose-500/20 text-rose-300 border-rose-500/40 text-[10px]">
                  ✗ DÉSACTIVÉ (Masqué aux utilisateurs)
                </Badge>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Activez ou désactivez l&apos;onglet <strong>Bot Builder Studio</strong> sur le tableau de bord des utilisateurs en 1 clic (enregistrement instantané).
            </p>
          </div>
        </div>
        <Button
          type="button"
          disabled={togglingBuilder}
          onClick={handleQuickToggleBotBuilder}
          className={`shrink-0 font-bold text-xs ${
            derivBotBuilderEnabled
              ? 'bg-rose-600 hover:bg-rose-500 text-white'
              : 'bg-emerald-600 hover:bg-emerald-500 text-white'
          }`}
        >
          {togglingBuilder ? (
            <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
          ) : derivBotBuilderEnabled ? (
            <XCircle className="w-4 h-4 mr-1.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 mr-1.5" />
          )}
          {derivBotBuilderEnabled ? 'Désactiver pour les utilisateurs' : 'Activer pour les utilisateurs'}
        </Button>
      </div>

      {/* ── ONGLETS GESTION ───────────────────────────────────────────── */}
      <div className="flex border-b border-slate-800 space-x-2 overflow-x-auto no-scrollbar">
        <button
          onClick={() => setActiveTab('bots')}
          className={`py-3 px-6 font-bold text-sm border-b-2 transition whitespace-nowrap ${
            activeTab === 'bots' ? 'border-emerald-500 text-emerald-400' : 'border-transparent text-slate-400 hover:text-white'
          }`}
        >
          Robots Deriv ({bots.length})
        </button>
        <button
          onClick={() => setActiveTab('builder')}
          className={`py-3 px-6 font-bold text-sm border-b-2 transition whitespace-nowrap flex items-center gap-2 ${
            activeTab === 'builder' ? 'border-cyan-500 text-cyan-400 bg-cyan-500/10' : 'border-transparent text-slate-400 hover:text-white'
          }`}
        >
          <Sparkles className="w-4 h-4 text-cyan-400" />
          <span>Bot Builder (Deriv Studio) 🛠️</span>
        </button>
        <button
          onClick={() => setActiveTab('accounts')}
          className={`py-3 px-6 font-bold text-sm border-b-2 transition whitespace-nowrap ${
            activeTab === 'accounts' ? 'border-emerald-500 text-emerald-400' : 'border-transparent text-slate-400 hover:text-white'
          }`}
        >
          Comptes & Essais 7 Jours ({accounts.length})
        </button>
        <button
          onClick={() => setActiveTab('settings')}
          className={`py-3 px-6 font-bold text-sm border-b-2 transition whitespace-nowrap flex items-center gap-1.5 ${
            activeTab === 'settings' ? 'border-emerald-500 text-emerald-400' : 'border-transparent text-slate-400 hover:text-white'
          }`}
        >
          <Settings className="w-4 h-4" />
          <span>Configuration / Paramètres Deriv</span>
        </button>
      </div>

      {/* ── TAB 0 : ROYALBOT BOT BUILDER (GOOGLE BLOCKLY × DERIV) ────── */}
      {activeTab === 'builder' && (
        <div className="space-y-4">
          <RoyalbotBotBuilder />
        </div>
      )}

      {/* ── TAB 1 : GESTION DES ROBOTS ────────────────────────────────── */}
      {activeTab === 'bots' && (
        <Card className="bg-slate-900/80 border-slate-800">
          <CardHeader>
            <CardTitle className="text-base text-white">Catalogue des Robots Créés</CardTitle>
            <CardDescription className="text-xs text-slate-400">
              Vous pouvez ajouter autant de robots personnalisés que vous le souhaitez.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="pb-3">Nom du Robot</th>
                    <th className="pb-3">Slug</th>
                    <th className="pb-3">Type de Contrat</th>
                    <th className="pb-3">Stratégie</th>
                    <th className="pb-3">Win Rate</th>
                    <th className="pb-3">Plan Requis</th>
                    <th className="pb-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono">
                  {bots.map(b => (
                    <tr key={b._id}>
                      <td className="py-3 font-bold text-white">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Bot className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span>{b.name}</span>
                          {(b.isSystem || (!b.fileName && b.strategyType !== 'file_custom')) ? (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-sans font-bold bg-violet-500/20 text-violet-300 border border-violet-500/40">
                              Système
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-sans font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                              Importé
                            </span>
                          )}
                        </div>
                        {b.fileName && (
                          <div className="flex items-center gap-1 text-[10px] text-cyan-400 font-sans mt-0.5">
                            <FileCode className="w-3 h-3" />
                            <span className="truncate max-w-[160px]">{b.fileName}</span>
                          </div>
                        )}
                      </td>
                      <td className="py-3 text-slate-400">{b.slug}</td>
                      <td className="py-3 text-emerald-400 font-bold">{b.contractType}</td>
                      <td className="py-3 text-cyan-400">
                        <div>{b.strategyType}</div>
                        {b.parsedLogic?.conditionType && (
                          <div className="text-[10px] text-slate-400 font-sans">{b.parsedLogic.conditionType}</div>
                        )}
                      </td>
                      <td className="py-3 text-white font-bold">{b.winRate}</td>
                      <td className="py-3">
                        <Badge variant="outline" className={`text-[10px] ${
                          b.tier === 'deriv-starter' ? 'border-amber-500/40 text-amber-300 bg-amber-500/10' :
                          b.tier === 'deriv-pro' ? 'border-emerald-500/40 text-emerald-300 bg-emerald-500/10' :
                          'border-slate-700 text-slate-300'
                        }`}>
                          {b.tier === 'deriv-starter' ? '⚡ Starter' : b.tier === 'deriv-pro' ? '🔥 Pro' : '🌐 Tous'}
                        </Badge>
                      </td>
                      <td className="py-3 text-right space-x-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openInBotBuilder(b)}
                          className="h-7 px-2 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 border-cyan-500/30 text-[11px] font-bold"
                          title="Ouvrir et modifier dans le Bot Builder"
                        >
                          <Sparkles className="w-3.5 h-3.5 mr-1" />
                          <span>Bot Builder</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openEditModal(b)}
                          className="h-7 px-2 text-slate-400 hover:text-white"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDeleteBot(b._id)}
                          className="h-7 px-2 text-rose-400 hover:text-rose-300"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {bots.length === 0 && (
                    <tr>
                      <td colSpan="7" className="py-6 text-center text-slate-500">
                        Aucun robot créé. Cliquez sur « Ajouter un Robot Deriv » pour commencer.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── TAB 2 : COMPTES & ESSAIS 7 JOURS ──────────────────────────── */}
      {activeTab === 'accounts' && (
        <Card className="bg-slate-900/80 border-slate-800">
          <CardHeader>
            <CardTitle className="text-base text-white">Suivi des Comptes Connectés & Essais 7 Jours</CardTitle>
            <CardDescription className="text-xs text-slate-400">
              Vérifiez l'état de l'essai de chaque utilisateur, prolongez l'essai ou validez leur affiliation.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="pb-3">Utilisateur</th>
                    <th className="pb-3">Login ID</th>
                    <th className="pb-3">Solde</th>
                    <th className="pb-3">Période d'Essai (7j)</th>
                    <th className="pb-3">Affilié Partenaire</th>
                    <th className="pb-3 text-right">Actions Admin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono">
                  {accounts.map(acc => (
                    <tr key={acc._id}>
                      <td className="py-3">
                        <div className="font-bold text-white">
                          {acc.user?.firstName} {acc.user?.lastName}
                        </div>
                        <div className="text-[11px] text-slate-400">{acc.user?.email}</div>
                      </td>
                      <td className="py-3 font-bold text-slate-300">
                        {acc.loginId} {acc.isDemo && <span className="text-[10px] text-amber-400">(DEMO)</span>}
                      </td>
                      <td className="py-3 text-emerald-400 font-bold">${Number(acc.balance || 0).toFixed(2)}</td>
                      <td className="py-3">
                        {acc.isTrialValid ? (
                          <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-500/40">
                            Actif ({acc.trialDaysRemaining}j restants)
                          </Badge>
                        ) : (
                          <Badge className="bg-rose-500/20 text-rose-300 border-rose-500/40">
                            Expiré
                          </Badge>
                        )}
                      </td>
                      <td className="py-3">
                        {acc.affiliateVerified ? (
                          <Badge className="bg-cyan-500/20 text-cyan-300 border-cyan-500/40 flex items-center gap-1 w-fit">
                            <CheckCircle2 className="w-3 h-3" /> Vérifié
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-slate-400 border-slate-700">
                            Non affilié
                          </Badge>
                        )}
                      </td>
                      <td className="py-3 text-right space-x-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleToggleAffiliate(acc._id)}
                          className="h-7 text-[11px] border-slate-700 text-slate-300 hover:text-white"
                        >
                          {acc.affiliateVerified ? 'Révoquer Affiliation' : 'Valider Affiliation'}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleExtendTrial(acc._id)}
                          className="h-7 text-[11px] border-emerald-500/40 text-emerald-300 hover:bg-emerald-950/40"
                        >
                          +7 Jours Essai
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {accounts.length === 0 && (
                    <tr>
                      <td colSpan="6" className="py-6 text-center text-slate-500">
                        Aucun compte Deriv connecté pour le moment.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── TAB 3 : CONFIGURATION PARRAINAGE DERIV ─────────────────────── */}
      {activeTab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Card className="bg-slate-900/80 border-slate-800 lg:col-span-5 order-2 lg:order-1">
          <CardHeader>
            <CardTitle className="text-base text-white">Lien de Parrainage & Affiliation Deriv</CardTitle>
            <CardDescription className="text-xs text-slate-400">
              Les utilisateurs créant leur compte via ce lien bénéficieront de l'accès gratuit à vie.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs text-slate-300 font-semibold block">Lien d'Affiliation &amp; Parrainage Deriv Officiel</label>
                  {derivReferralLink && (
                    <a
                      href={derivReferralLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-emerald-400 hover:underline flex items-center gap-1 font-semibold"
                    >
                      Tester le lien ↗
                    </a>
                  )}
                </div>
                <Input
                  type="url"
                  placeholder="https://track.deriv.com/_..."
                  value={derivReferralLink}
                  onChange={(e) => setDerivReferralLink(e.target.value)}
                  className="bg-slate-950 border-slate-700 text-white font-mono"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Tous les visiteurs sans compte Deriv qui cliquent sur "S'inscrire sur Deriv" (sur les pages Login et Inscription) seront dirigés vers ce lien pour créer leur compte sous votre parrainage.
                </p>
              </div>

              <div>
                <label className="text-xs text-slate-300 font-semibold mb-1 block">ID Partenaire Deriv (Partner ID)</label>
                <Input
                  type="text"
                  placeholder="Ex: 123456"
                  value={derivPartnerId}
                  onChange={(e) => setDerivPartnerId(e.target.value)}
                  className="bg-slate-950 border-slate-700 text-white font-mono"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Utilisé par le système pour vérifier automatiquement l'affiliation lors de la connexion du token API.
                </p>
              </div>

              <div>
                <label className="text-xs text-slate-300 font-semibold mb-1 block">Durée de la période d'essai gratuit (jours)</label>
                <Input
                  type="number"
                  min="1"
                  max="90"
                  value={derivTrialDays}
                  onChange={(e) => setDerivTrialDays(e.target.value)}
                  className="bg-slate-950 border-slate-700 text-white font-mono"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Nombre de jours d'accès complet offert aux nouveaux utilisateurs (par défaut : 7 jours).
                </p>
              </div>

              {/* Contrôle d'accès au Bot Builder Studio Utilisateur */}
              <div className="p-4 rounded-xl bg-slate-950 border border-cyan-500/30 space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h4 className="text-sm font-bold text-white flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-cyan-400" />
                      Visibilité du Bot Builder Studio chez les Utilisateurs
                    </h4>
                    <p className="text-xs text-slate-400 mt-1">
                      Permet d'activer ou désactiver l'accès au "Bot Builder Studio" pour les utilisateurs normaux.
                      Lorsque désactivé, l'onglet et le studio disparaissent totalement de leur tableau de bord.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDerivBotBuilderEnabled(!derivBotBuilderEnabled)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      derivBotBuilderEnabled ? 'bg-cyan-500' : 'bg-slate-700'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                        derivBotBuilderEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
                <div className="text-[11px] font-medium flex items-center gap-2">
                  <span className="text-slate-400">Statut :</span>
                  {derivBotBuilderEnabled ? (
                    <span className="text-cyan-400 font-bold bg-cyan-500/10 px-2 py-0.5 rounded border border-cyan-500/30">
                      ✓ Activé — Visible sur les tableaux de bord utilisateurs
                    </span>
                  ) : (
                    <span className="text-rose-400 font-bold bg-rose-500/10 px-2 py-0.5 rounded border border-rose-500/30">
                      ✗ Désactivé — Totalement masqué aux utilisateurs
                    </span>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800 space-y-3">
                <h4 className="text-xs font-bold text-cyan-400">Paramètres Techniques API Deriv &amp; OAuth 2.0</h4>
                <div className="p-3 rounded-xl bg-slate-950 border border-emerald-500/30 space-y-1.5">
                  <div className="text-xs font-bold text-emerald-300">
                    Redirect URL (URL de Redirection OAuth à copier sur api.deriv.com / developers.deriv.com) :
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      readOnly
                      value={`${typeof window !== 'undefined' ? window.location.origin : ''}/deriv/callback`}
                      className="bg-slate-900 border-slate-700 text-emerald-400 font-mono text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        navigator.clipboard.writeText(`${window.location.origin}/deriv/callback`)
                        alert('Redirect URL copiée dans le presse-papiers !')
                      }}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs shrink-0"
                    >
                      Copier
                    </Button>
                  </div>
                  <p className="text-[10px] text-slate-400">
                    Lors de la création de votre App ID sur Deriv API, collez cette URL dans le champ <strong>Redirect URL (OAuth)</strong> et cochez les permissions : <strong>Read</strong>, <strong>Trade</strong>, <strong>Trading information</strong>.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-slate-300 font-semibold mb-1 block">Deriv App ID (DERIV_APP_ID)</label>
                    <Input
                      type="text"
                      placeholder="1089"
                      value={derivAppId}
                      onChange={(e) => setDerivAppId(e.target.value)}
                      className="bg-slate-950 border-slate-700 text-white font-mono text-xs"
                    />
                    <p className="text-[10px] text-slate-500 mt-1">Collez ici l'App ID généré sur api.deriv.com</p>
                  </div>
                  <div>
                    <label className="text-xs text-slate-300 font-semibold mb-1 block">Deriv WebSocket URL (DERIV_WS_URL)</label>
                    <Input
                      type="text"
                      placeholder="wss://ws.derivws.com/websockets/v3"
                      value={derivWsUrl}
                      onChange={(e) => setDerivWsUrl(e.target.value)}
                      className="bg-slate-950 border-slate-700 text-white font-mono text-xs"
                    />
                    <p className="text-[10px] text-slate-500 mt-1">Point d'accès WebSocket Deriv officiel</p>
                  </div>
                </div>
              </div>

              <Button
                type="submit"
                disabled={savingSettings}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
              >
                {savingSettings ? 'Enregistrement...' : 'Enregistrer la Configuration'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Liste des utilisateurs ayant connecté Deriv pour vérifier & valider le parrainage */}
        <Card className="bg-slate-900/80 border-slate-800 lg:col-span-7 order-1 lg:order-2">
          <CardHeader>
            <CardTitle className="text-base text-white">Utilisateurs &amp; Validation du Parrainage Deriv</CardTitle>
            <CardDescription className="text-xs text-slate-400">
              Retrouvez ici tous les utilisateurs ayant connecté un compte Deriv et validez ou révoquez leur affiliation en 1 clic.
            </CardDescription>
            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <Input
                type="text"
                placeholder="Rechercher par email, nom ou Login ID..."
                value={referralSearch}
                onChange={(e) => setReferralSearch(e.target.value)}
                className="bg-slate-950 border-slate-700 text-white text-xs h-8 flex-1"
              />
              <div className="flex gap-1.5">
                {[
                  { id: 'all', label: `Tous (${accounts.length})` },
                  { id: 'pending', label: `En attente (${accounts.filter(a => a.affiliatePending && !a.affiliateVerified).length})` },
                  { id: 'verified', label: `Validés (${accounts.filter(a => a.affiliateVerified).length})` },
                  { id: 'unverified', label: `Non affiliés (${accounts.filter(a => !a.affiliateVerified).length})` },
                ].map(f => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setReferralFilter(f.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                      referralFilter === f.id
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="pb-2.5">Utilisateur</th>
                    <th className="pb-2.5">Login ID</th>
                    <th className="pb-2.5">Statut</th>
                    <th className="pb-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono">
                  {accounts
                    .filter(acc => {
                      if (referralFilter === 'pending' && !(acc.affiliatePending && !acc.affiliateVerified)) return false
                      if (referralFilter === 'verified' && !acc.affiliateVerified) return false
                      if (referralFilter === 'unverified' && acc.affiliateVerified) return false
                      const q = referralSearch.trim().toLowerCase()
                      if (!q) return true
                      const fullName = `${acc.user?.firstName || ''} ${acc.user?.lastName || ''}`.toLowerCase()
                      const email = (acc.user?.email || '').toLowerCase()
                      const login = (acc.loginId || '').toLowerCase()
                      return fullName.includes(q) || email.includes(q) || login.includes(q)
                    })
                    .map(acc => (
                      <tr key={acc._id}>
                        <td className="py-2.5">
                          <div className="font-bold text-white font-sans">
                            {acc.user?.firstName} {acc.user?.lastName}
                          </div>
                          <div className="text-[11px] text-slate-400">{acc.user?.email}</div>
                        </td>
                        <td className="py-2.5 font-bold text-slate-300">
                          {acc.loginId} {acc.isDemo && <span className="text-[10px] text-amber-400">(DEMO)</span>}
                        </td>
                        <td className="py-2.5">
                          {acc.affiliateVerified ? (
                            <Badge className="bg-cyan-500/20 text-cyan-300 border-cyan-500/40 flex items-center gap-1 w-fit">
                              <CheckCircle2 className="w-3 h-3" /> Validé
                            </Badge>
                          ) : acc.affiliatePending ? (
                            <Badge className="bg-amber-500/20 text-amber-300 border-amber-500/40 w-fit animate-pulse">
                              En attente d&apos;approbation
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-slate-400 border-slate-700">
                              Non affilié
                            </Badge>
                          )}
                        </td>
                        <td className="py-2.5 text-right">
                          <Button
                            size="sm"
                            variant={acc.affiliateVerified ? 'outline' : 'default'}
                            onClick={() => handleToggleAffiliate(acc._id)}
                            className={`h-7 text-[11px] ${
                              acc.affiliateVerified
                                ? 'border-rose-500/40 text-rose-300 hover:bg-rose-950/40'
                                : 'bg-emerald-600 hover:bg-emerald-500 text-white font-bold'
                            }`}
                          >
                            {acc.affiliateVerified ? 'Révoquer' : 'Valider Affiliation'}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  {accounts.length === 0 && (
                    <tr>
                      <td colSpan="4" className="py-6 text-center text-slate-500 font-sans">
                        Aucun compte Deriv connecté pour le moment.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
        </div>
      )}

      {/* ── MODAL : AJOUT / ÉDITION DE ROBOT DERIV ─────────────────────── */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-2xl my-8">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Bot className="w-5 h-5 text-emerald-400" />
              {editingBot ? 'Modifier le Robot Deriv' : 'Ajouter un Nouveau Robot Deriv'}
            </h3>

            <form onSubmit={handleSaveBot} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-300 font-semibold mb-1 block">Nom du Robot</label>
                  <Input
                    required
                    value={botForm.name}
                    onChange={(e) => setBotForm({ ...botForm, name: e.target.value })}
                    className="bg-slate-950 border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-300 font-semibold mb-1 block">Slug Unique</label>
                  <Input
                    required
                    value={botForm.slug}
                    onChange={(e) => setBotForm({ ...botForm, slug: e.target.value })}
                    className="bg-slate-950 border-slate-700 text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-300 font-semibold mb-1 block">Type de Contrat</label>
                  <select
                    value={botForm.contractType}
                    onChange={(e) => setBotForm({ ...botForm, contractType: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 text-white text-xs rounded-xl p-2.5"
                  >
                    <option value="DIGITOVER">Digit Over</option>
                    <option value="DIGITUNDER">Digit Under</option>
                    <option value="DIGITMATCH">Digit Match</option>
                    <option value="DIGITDIFF">Digit Differ</option>
                    <option value="DIGITEVEN">Digit Even</option>
                    <option value="DIGITODD">Digit Odd</option>
                    <option value="CALL">Rise (Hausse)</option>
                    <option value="PUT">Fall (Baisse)</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-300 font-semibold mb-1 block">Stratégie Algorithmique</label>
                  <select
                    value={botForm.strategyType}
                    onChange={(e) => setBotForm({ ...botForm, strategyType: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 text-white text-xs rounded-xl p-2.5"
                  >
                    <option value="digit_analyzer">Analyseur de Digits (50 ticks)</option>
                    <option value="even_odd_pattern">Pattern Pair / Impair</option>
                    <option value="trend_following">Suivi de Tendance</option>
                    <option value="tick_volatility">Breakout Volatilité</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs text-slate-300 font-semibold mb-1 block">Symboles Supportés (séparés par virgule)</label>
                <Input
                  value={botForm.symbols}
                  onChange={(e) => setBotForm({ ...botForm, symbols: e.target.value })}
                  className="bg-slate-950 border-slate-700 text-white font-mono text-xs"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-xs text-slate-300 font-semibold mb-1 block">Mise Initiale ($)</label>
                  <Input
                    type="number"
                    step="0.5"
                    value={botForm.initialStake}
                    onChange={(e) => setBotForm({ ...botForm, initialStake: e.target.value })}
                    className="bg-slate-950 border-slate-700 text-white font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-300 font-semibold mb-1 block">Take Profit ($)</label>
                  <Input
                    type="number"
                    value={botForm.takeProfit}
                    onChange={(e) => setBotForm({ ...botForm, takeProfit: e.target.value })}
                    className="bg-slate-950 border-slate-700 text-white font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-300 font-semibold mb-1 block">Stop Loss ($)</label>
                  <Input
                    type="number"
                    value={botForm.stopLoss}
                    onChange={(e) => setBotForm({ ...botForm, stopLoss: e.target.value })}
                    className="bg-slate-950 border-slate-700 text-white font-mono text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-300 font-semibold mb-1 block">Win Rate Affiché</label>
                  <Input
                    value={botForm.winRate}
                    onChange={(e) => setBotForm({ ...botForm, winRate: e.target.value })}
                    className="bg-slate-950 border-slate-700 text-white font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-300 font-semibold mb-1 block">Badge</label>
                  <Input
                    value={botForm.badge}
                    onChange={(e) => setBotForm({ ...botForm, badge: e.target.value })}
                    className="bg-slate-950 border-slate-700 text-white font-mono text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-xs text-slate-300 font-semibold mb-1 block">Barrière (ex: 2 pour Over 2)</label>
                  <Input
                    value={botForm.barrier}
                    onChange={(e) => setBotForm({ ...botForm, barrier: e.target.value })}
                    className="bg-slate-950 border-slate-700 text-white font-mono text-xs"
                    placeholder="2"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-300 font-semibold mb-1 block">Durée (Ticks)</label>
                  <Input
                    type="number"
                    min="1"
                    value={botForm.duration}
                    onChange={(e) => setBotForm({ ...botForm, duration: e.target.value })}
                    className="bg-slate-950 border-slate-700 text-white font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs text-emerald-400 font-bold mb-1 block">
                    Facteur Perte (Loss Factor)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    max="1"
                    value={botForm.lossFactor !== undefined ? botForm.lossFactor : 1}
                    onChange={(e) => setBotForm({ ...botForm, lossFactor: e.target.value })}
                    className="bg-slate-950 border-emerald-500/50 text-emerald-300 font-mono text-xs font-bold"
                    placeholder="0.12"
                  />
                  <p className="text-[10px] text-emerald-400/90 mt-0.5">
                    0.12 = 1$ misé -&gt; <strong>0.12$ de perte</strong>
                  </p>
                </div>
              </div>

              {/* Logique personnalisée Super-Admin */}
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                    <Code className="w-3.5 h-3.5" />
                    Logique &amp; Conditions Personnalisées Super-Admin
                  </label>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setBotForm({
                        ...botForm,
                        lossFactor: 0.12,
                        barrier: '2',
                        customLogicCode: `// Logique Digit Over 2 : perte 0.12$ pour 1$ de mise\nif (lastDigit <= Number(barrier || 2)) {\n  return { shouldTrade: true, contractType: 'DIGITOVER', barrier: Number(barrier || 2), reason: 'Rebond Sniper bas (tick=' + lastDigit + ' <= ' + barrier + ')' };\n}\nif (lastDigit >= 3 && priceDelta >= 0) {\n  return { shouldTrade: true, contractType: 'DIGITOVER', barrier: Number(barrier || 2), reason: 'Momentum Sniper haussier' };\n}\nif (skippedCount >= 2) {\n  return { shouldTrade: true, contractType: 'DIGITOVER', barrier: Number(barrier || 2), reason: 'Sniper adaptatif (skipped=' + skippedCount + ')' };\n}\nreturn { shouldTrade: false };`
                      })}
                      className="text-[10px] px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30"
                    >
                      Digit Over 2 (0.12$)
                    </button>
                    <button
                      type="button"
                      onClick={() => setBotForm({
                        ...botForm,
                        customLogicCode: `// Détection de série 3 chiffres pairs\nconst last3 = lastDigits.slice(-3);\nif (last3.length >= 3 && last3.every(d => d % 2 === 0)) {\n  return { shouldTrade: true, contractType: 'DIGITODD', reason: 'Cluster Pair -> Retour Impair' };\n}\nreturn { shouldTrade: false };`
                      })}
                      className="text-[10px] px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 hover:bg-indigo-500/30"
                    >
                      Pair/Impair
                    </button>
                    <button
                      type="button"
                      onClick={() => setBotForm({ ...botForm, customLogicCode: '' })}
                      className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-400 hover:text-white"
                    >
                      Standard
                    </button>
                  </div>
                </div>
                <textarea
                  rows={4}
                  value={botForm.customLogicCode}
                  onChange={(e) => setBotForm({ ...botForm, customLogicCode: e.target.value })}
                  placeholder="// Code JavaScript de décision sur chaque tick.\n// Variables: prices, lastDigits, lastDigit, prevDigit, priceDelta, contractType, barrier, skippedCount\n// Renvoyer: return { shouldTrade: true/false, reason: '...' };"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-xs font-mono text-cyan-300 outline-none focus:border-cyan-500"
                />
                <p className="text-[10px] text-slate-400">
                  Le Super-Administrateur peut injecter ici n'importe quel algorithme pour personnaliser ou remplacer la logique de ce robot.
                </p>
              </div>

              <div className="flex gap-2 pt-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowCreateModal(false)}
                  className="w-1/2 border-slate-700 text-slate-300"
                >
                  Annuler
                </Button>
                <Button
                  type="submit"
                  className="w-1/2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                >
                  {editingBot ? 'Mettre à jour' : 'Créer le Robot'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL : IMPORT FICHIER ROBOT DERIV (.XML / .JSON) ───────────── */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto">
          <div className="w-full max-w-xl bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-2xl my-8">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <Upload className="w-5 h-5 text-cyan-400" />
                Importer un Robot Deriv (.xml / .json)
              </h3>
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                className="text-slate-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-slate-400">
              Téléchargez un fichier de robot officiel Deriv (DBot Blockly <span className="text-cyan-400 font-mono">.xml</span> ou configuration <span className="text-cyan-400 font-mono">.json</span>). La plateforme extrait automatiquement tous les paramètres (type de contrat, symboles, stake, martingale) et applique ce robot sur le plan Deriv choisi.
            </p>

            {uploadError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{uploadError}</span>
              </div>
            )}

            <form onSubmit={handleUploadSubmit} className="space-y-4">
              {/* Sélecteur de fichier */}
              <div className="p-4 border-2 border-dashed border-slate-700 hover:border-cyan-500/60 rounded-xl text-center transition bg-slate-950/60">
                <input
                  type="file"
                  id="derivBotFileInput"
                  accept=".xml,.json"
                  onChange={handleFileSelect}
                  className="hidden"
                />
                <label htmlFor="derivBotFileInput" className="cursor-pointer block space-y-2">
                  <FileCode className="w-8 h-8 text-cyan-400 mx-auto" />
                  <div className="text-xs font-semibold text-white">
                    {uploadFile ? uploadFile.name : 'Cliquez pour sélectionner un fichier .xml ou .json'}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Format Deriv DBot XML (Blockly) ou stratégie JSON
                  </div>
                </label>
              </div>

              {parsingLoading && (
                <div className="flex items-center justify-center gap-2 py-4 text-xs text-cyan-400">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Analyse et décompilation du fichier en cours...
                </div>
              )}

              {/* Aperçu des paramètres extraits */}
              {parsedPreview && (
                <div className="p-3.5 rounded-xl bg-slate-950 border border-cyan-500/30 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-cyan-300 flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      Stratégie analysée avec succès
                    </span>
                    <Badge className="bg-cyan-500/20 text-cyan-300 border-cyan-500/30 text-[10px]">
                      {parsedPreview.fileType === 'xml' ? 'DBot Blockly XML' : 'JSON Config'}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-[11px] font-mono">
                    <div className="p-2 rounded bg-slate-900 border border-slate-800">
                      <span className="text-slate-400 block text-[10px]">Contrat :</span>
                      <span className="font-bold text-emerald-400">{parsedPreview.parsed?.contractType || '—'}</span>
                    </div>
                    <div className="p-2 rounded bg-slate-900 border border-slate-800">
                      <span className="text-slate-400 block text-[10px]">Symboles :</span>
                      <span className="font-bold text-white truncate block">{parsedPreview.parsed?.symbols?.join(', ') || 'R_100'}</span>
                    </div>
                    <div className="p-2 rounded bg-slate-900 border border-slate-800">
                      <span className="text-slate-400 block text-[10px]">Mise Initiale :</span>
                      <span className="font-bold text-white">${parsedPreview.parsed?.initialStake}</span>
                    </div>
                    <div className="p-2 rounded bg-slate-900 border border-slate-800">
                      <span className="text-slate-400 block text-[10px]">Take Profit :</span>
                      <span className="font-bold text-emerald-400">${parsedPreview.parsed?.takeProfit}</span>
                    </div>
                    <div className="p-2 rounded bg-slate-900 border border-slate-800">
                      <span className="text-slate-400 block text-[10px]">Stop Loss :</span>
                      <span className="font-bold text-rose-400">${parsedPreview.parsed?.stopLoss}</span>
                    </div>
                    <div className="p-2 rounded bg-slate-900 border border-slate-800">
                      <span className="text-slate-400 block text-[10px]">Martingale :</span>
                      <span className="font-bold text-amber-400">x{parsedPreview.parsed?.martingaleMultiplier} ({parsedPreview.parsed?.maxMartingaleSteps}x)</span>
                    </div>
                  </div>

                  {parsedPreview.parsed?.summary && (
                    <p className="text-[11px] text-slate-400 italic">
                      "{parsedPreview.parsed.summary}"
                    </p>
                  )}
                </div>
              )}

              {/* Sélection du Plan Dédié */}
              <div>
                <label className="text-xs text-slate-300 font-semibold mb-1 block">
                  Affecter ce robot au Plan Deriv *
                </label>
                <select
                  value={uploadPlanTier}
                  onChange={(e) => setUploadPlanTier(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 text-white text-xs rounded-xl p-2.5"
                >
                  <option value="deriv-starter">⚡ Plan Deriv Starter (Robots Essentiels & SmartTrader)</option>
                  <option value="deriv-pro">🔥 Plan Deriv Pro (Tous les Robots & Algorithmes Avancés)</option>
                  <option value="all">🌐 Tous les Plans (Accessible à tous les abonnés Deriv)</option>
                </select>
              </div>

              {/* Nom & Description */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-300 font-semibold mb-1 block">Nom d'affichage du Robot *</label>
                  <Input
                    required
                    value={uploadBotName}
                    onChange={(e) => setUploadBotName(e.target.value)}
                    placeholder="ex: Deriv Volatility Pro Hunter"
                    className="bg-slate-950 border-slate-700 text-white text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-300 font-semibold mb-1 block">Description personnalisée</label>
                  <Input
                    value={uploadDescription}
                    onChange={(e) => setUploadDescription(e.target.value)}
                    placeholder="ex: Stratégie DBot officielle avec Martingale"
                    className="bg-slate-950 border-slate-700 text-white text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-800">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowUploadModal(false)}
                  className="sm:w-1/3 border-slate-700 text-slate-300"
                >
                  Annuler
                </Button>
                <Button
                  type="button"
                  disabled={!uploadFile}
                  onClick={async () => {
                    if (!uploadFile) return
                    const text = await uploadFile.text()
                    setBuilderBot({
                      name: uploadBotName || uploadFile.name.replace(/\.[^/.]+$/, ''),
                      fileContent: text,
                      fileName: uploadFile.name,
                    })
                    setShowUploadModal(false)
                    setActiveTab('builder')
                  }}
                  className="sm:w-1/3 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs"
                >
                  <Sparkles className="w-3.5 h-3.5 mr-1" />
                  Éditer dans Bot Builder
                </Button>
                <Button
                  type="submit"
                  disabled={!uploadFile || uploading}
                  className="sm:w-1/3 bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs"
                >
                  {uploading ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Importation...
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4 mr-2" />
                      Importer et Activer
                    </>
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
