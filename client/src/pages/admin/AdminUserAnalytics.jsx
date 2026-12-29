import React, { useEffect, useState, useCallback } from 'react'
import { useLocation } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../components/ui/card'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { Badge } from '../../components/ui/badge'
import { adminAPI } from '../../lib/api'
import {
  Activity, Users, Mail, Send, RefreshCw, Search, Smartphone, Monitor, Tablet,
  Clock, ChevronDown, ChevronUp, CheckCircle2, AlertCircle, Loader2, Radio, BarChart3, Globe, Sparkles
} from 'lucide-react'

function formatRelativeTime(iso) {
  if (!iso) return '—'
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000))
  if (diffSec < 15) return 'à l\'instant'
  if (diffSec < 60) return `il y a ${diffSec}s`
  const min = Math.floor(diffSec / 60)
  if (min < 60) return `il y a ${min} min`
  const hrs = Math.floor(min / 60)
  return `il y a ${hrs}h`
}

function formatClock(iso) {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  } catch {
    return '—'
  }
}

function DeviceIcon({ device }) {
  if (device === 'Mobile') return <Smartphone className="h-3.5 w-3.5 text-cyan-400" />
  if (device === 'Tablette') return <Tablet className="h-3.5 w-3.5 text-amber-400" />
  return <Monitor className="h-3.5 w-3.5 text-violet-400" />
}

export default function AdminUserAnalytics() {
  const location = useLocation()
  const [activeTab, setActiveTab] = useState('online') // 'online' | 'analytics' | 'email'
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [search, setSearch] = useState('')
  const [featureFilter, setFeatureFilter] = useState('')
  const [analytics, setAnalytics] = useState(null)
  const [onlineUsers, setOnlineUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [expandedUserId, setExpandedUserId] = useState(null)

  // Email composer state
  const [smtpStatus, setSmtpStatus] = useState(null)
  const [allUsers, setAllUsers] = useState([])
  const [usersSearch, setUsersSearch] = useState('')
  const [emailMode, setEmailMode] = useState('single') // 'single' | 'selected' | 'all'
  const [targetEmail, setTargetEmail] = useState('')
  const [targetUserId, setTargetUserId] = useState('')
  const [selectedUserIds, setSelectedUserIds] = useState([])
  const [targetPlan, setTargetPlan] = useState('all')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [ctaLabel, setCtaLabel] = useState('')
  const [ctaUrl, setCtaUrl] = useState('')
  const [sending, setSending] = useState(false)
  const [sendFeedback, setSendFeedback] = useState(null)

  // Read URL query params (e.g. /admin/analytics?tab=email&email=user@mail.com)
  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const tabParam = params.get('tab')
    const emailParam = params.get('email')
    const uidParam = params.get('userId')
    if (tabParam && ['online', 'analytics', 'email'].includes(tabParam)) {
      setActiveTab(tabParam)
    }
    if (emailParam) {
      setEmailMode('single')
      setTargetEmail(emailParam)
      setTargetUserId(uidParam || '')
    }
  }, [location.search])

  const loadAnalytics = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const [anRes, onRes] = await Promise.all([
        adminAPI.getUserAnalytics({ date: selectedDate, search, feature: featureFilter }),
        adminAPI.getOnlineUsers(),
      ])
      setAnalytics(anRes.data)
      setOnlineUsers(onRes.data?.onlineUsers || [])
    } catch (_) {} finally {
      if (!silent) setLoading(false)
    }
  }, [selectedDate, search, featureFilter])

  const loadEmailHelpers = useCallback(async () => {
    try {
      const [stRes, uRes] = await Promise.all([
        adminAPI.getEmailStatus(),
        adminAPI.getUsers({ limit: 500, search: usersSearch || undefined }),
      ])
      setSmtpStatus(stRes.data)
      setAllUsers(uRes.data?.users || [])
    } catch (_) {}
  }, [usersSearch])

  useEffect(() => {
    loadAnalytics()
  }, [loadAnalytics])

  useEffect(() => {
    loadEmailHelpers()
  }, [loadEmailHelpers])

  // Auto-refresh online presence & live analytics every 15s
  useEffect(() => {
    const t = setInterval(() => {
      loadAnalytics(true)
    }, 15000)
    return () => clearInterval(t)
  }, [loadAnalytics])

  const openQuickEmail = (userObj) => {
    setEmailMode('single')
    setTargetEmail(userObj.email || '')
    setTargetUserId(userObj.userId || userObj._id || '')
    setSendFeedback(null)
    setActiveTab('email')
  }

  const toggleSelectUser = (id) => {
    setSelectedUserIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  const handleSendEmails = async (e) => {
    e.preventDefault()
    setSendFeedback(null)
    if (!subject.trim() || !message.trim()) {
      setSendFeedback({ type: 'error', text: 'Veuillez remplir l\'objet et le message.' })
      return
    }
    if (emailMode === 'single' && !targetEmail.trim() && !targetUserId) {
      setSendFeedback({ type: 'error', text: 'Sélectionnez ou saisissez l\'adresse email du destinataire.' })
      return
    }
    if (emailMode === 'selected' && selectedUserIds.length === 0) {
      setSendFeedback({ type: 'error', text: 'Sélectionnez au moins un utilisateur.' })
      return
    }

    setSending(true)
    try {
      const payload = {
        mode: emailMode,
        subject: subject.trim(),
        message: message.trim(),
        ctaLabel: ctaLabel.trim(),
        ctaUrl: ctaUrl.trim(),
      }
      if (emailMode === 'single') {
        if (targetUserId) payload.userId = targetUserId
        payload.email = targetEmail.trim()
      } else if (emailMode === 'selected') {
        payload.userIds = selectedUserIds
      } else if (emailMode === 'all') {
        payload.plan = targetPlan
      }

      const { data } = await adminAPI.sendAdminEmails(payload)
      setSendFeedback({
        type: data.sent > 0 ? 'success' : 'error',
        text: data.message || `${data.sent} email(s) envoyé(s).`,
        errors: data.errors || [],
      })
      if (data.sent > 0) {
        setSubject('')
        setMessage('')
        setCtaLabel('')
        setCtaUrl('')
      }
    } catch (err) {
      setSendFeedback({
        type: 'error',
        text: err.response?.data?.error || err.message || 'Erreur lors de l\'envoi.',
      })
    } finally {
      setSending(false)
    }
  }

  const summary = analytics?.summary || { onlineNow: onlineUsers.length, activeUsersToday: 0, totalPageViews: 0, topFeature: '—' }
  const topFeatures = analytics?.topFeatures || []
  const dailyUsers = analytics?.users || []
  const maxVisits = Math.max(1, ...topFeatures.map(f => f.visits))

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Activity className="h-6 w-6 text-emerald-400" />
            Suivi Utilisateurs, Présence En Ligne &amp; E-mails
          </h1>
          <p className="text-sm text-muted-foreground">
            Consultez en temps réel les utilisateurs connectés, les fonctionnalités parcourues aujourd&apos;hui et envoyez des e-mails directement.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => loadAnalytics(false)} className="gap-2 self-start md:self-auto">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Actualiser
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-emerald-500/30 bg-emerald-500/5">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-emerald-500/20 flex items-center justify-center shrink-0">
              <Radio className="h-5 w-5 text-emerald-400 animate-pulse" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">En ligne maintenant</p>
              <p className="text-2xl font-extrabold text-emerald-400">{summary.onlineNow}</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-violet-500/15 flex items-center justify-center shrink-0">
              <Users className="h-5 w-5 text-violet-400" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Utilisateurs actifs ({selectedDate})</p>
              <p className="text-2xl font-extrabold">{summary.activeUsersToday}</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-blue-500/15 flex items-center justify-center shrink-0">
              <BarChart3 className="h-5 w-5 text-blue-400" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Pages / Fonctionnalités vues</p>
              <p className="text-2xl font-extrabold">{summary.totalPageViews}</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-amber-500/15 flex items-center justify-center shrink-0">
              <Sparkles className="h-5 w-5 text-amber-400" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">Top fonctionnalité du jour</p>
              <p className="text-sm font-bold truncate" title={summary.topFeature}>{summary.topFeature}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 p-1 bg-muted/60 rounded-xl w-fit border">
        <button
          type="button"
          onClick={() => setActiveTab('online')}
          className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-2 transition ${activeTab === 'online' ? 'bg-emerald-600 text-white shadow' : 'text-muted-foreground hover:text-foreground'}`}
        >
          <span className="w-2 h-2 rounded-full bg-emerald-300 animate-pulse" />
          En ligne ({onlineUsers.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('analytics')}
          className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-2 transition ${activeTab === 'analytics' ? 'bg-violet-600 text-white shadow' : 'text-muted-foreground hover:text-foreground'}`}
        >
          <BarChart3 className="h-4 w-4" />
          Analytique du jour ({dailyUsers.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('email')}
          className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-2 transition ${activeTab === 'email' ? 'bg-blue-600 text-white shadow' : 'text-muted-foreground hover:text-foreground'}`}
        >
          <Mail className="h-4 w-4" />
          Envoyer des E-mails
        </button>
      </div>

      {/* ══ TAB 1: UTILISATEURS EN LIGNE MAINTENANT ══ */}
      {activeTab === 'online' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
              Utilisateurs actuellement en ligne ({onlineUsers.length})
            </CardTitle>
            <CardDescription>
              Mise à jour automatique toutes les 15 secondes (détection WebSocket + activité Dashboard).
            </CardDescription>
          </CardHeader>
          <CardContent>
            {onlineUsers.length === 0 ? (
              <div className="py-12 text-center text-muted-foreground text-sm">
                Aucun utilisateur connecté à cet instant.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                      <th className="text-left p-3">Utilisateur</th>
                      <th className="text-left p-3">Email d&apos;inscription</th>
                      <th className="text-left p-3">Page / Fonctionnalité en cours</th>
                      <th className="text-center p-3">Appareil &amp; IP</th>
                      <th className="text-center p-3">Activité</th>
                      <th className="text-right p-3">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {onlineUsers.map(u => (
                      <tr key={u.userId} className="border-b hover:bg-muted/20">
                        <td className="p-3">
                          <div className="flex items-center gap-2.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                            <div>
                              <p className="font-semibold text-xs sm:text-sm">{u.fullName}</p>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <Badge variant="outline" className="text-[10px] capitalize">{u.plan}</Badge>
                                {u.role !== 'user' && <Badge className="text-[10px] bg-violet-600 text-white">{u.role}</Badge>}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="p-3 text-xs font-mono text-muted-foreground">{u.email}</td>
                        <td className="p-3">
                          <Badge className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-xs">
                            {u.currentFeature}
                          </Badge>
                          <p className="text-[10px] text-muted-foreground mt-0.5 font-mono">{u.currentPath}</p>
                        </td>
                        <td className="p-3 text-center">
                          <div className="inline-flex items-center gap-1.5 text-xs">
                            <DeviceIcon device={u.device} />
                            <span>{u.device}</span>
                          </div>
                          {u.ip && <p className="text-[10px] text-muted-foreground font-mono">{u.ip}</p>}
                        </td>
                        <td className="p-3 text-center text-xs text-emerald-400 font-medium">
                          {formatRelativeTime(u.lastSeenAt)}
                        </td>
                        <td className="p-3 text-right">
                          <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5" onClick={() => openQuickEmail(u)}>
                            <Mail className="h-3.5 w-3.5" />
                            E-mail
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* ══ TAB 2: ANALYTIQUE QUOTIDIENNE PAR UTILISATEUR ══ */}
      {activeTab === 'analytics' && (
        <div className="space-y-5">
          {/* Filters */}
          <Card>
            <CardContent className="p-4 flex flex-wrap items-center gap-3">
              <div>
                <label className="text-[10px] uppercase text-muted-foreground block mb-1">Date</label>
                <Input type="date" value={selectedDate} onChange={e => setSelectedDate(e.target.value)} className="h-9 text-xs w-40" />
              </div>
              <div className="flex-1 min-w-[200px]">
                <label className="text-[10px] uppercase text-muted-foreground block mb-1">Rechercher un utilisateur</label>
                <div className="relative">
                  <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Nom, prénom ou email..."
                    className="pl-8 h-9 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="text-[10px] uppercase text-muted-foreground block mb-1">Filtrer par fonctionnalité</label>
                <select
                  value={featureFilter}
                  onChange={e => setFeatureFilter(e.target.value)}
                  className="h-9 rounded-md border border-input bg-background px-3 text-xs"
                >
                  <option value="">Toutes les fonctionnalités</option>
                  {topFeatures.map(f => (
                    <option key={f.feature} value={f.feature}>{f.feature} ({f.visits})</option>
                  ))}
                </select>
              </div>
            </CardContent>
          </Card>

          {/* Top Features Bar Chart */}
          {topFeatures.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-violet-400" />
                  Fonctionnalités les plus parcourues le {selectedDate}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {topFeatures.slice(0, 8).map(f => (
                  <div key={f.feature} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium">{f.feature}</span>
                      <span className="text-muted-foreground">
                        <strong className="text-foreground">{f.visits}</strong> vue(s) · {f.uniqueUsers} utilisateur(s)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-violet-500 to-blue-500"
                        style={{ width: `${Math.max(6, Math.round((f.visits / maxVisits) * 100))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {/* User-by-User Activity List */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Parcours détaillé par utilisateur ({dailyUsers.length})</CardTitle>
              <CardDescription>
                Cliquez sur un utilisateur pour voir la chronologie complète heure par heure des pages et fonctionnalités visitées.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {loading ? (
                <div className="py-12 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-violet-400" /></div>
              ) : dailyUsers.length === 0 ? (
                <div className="py-12 text-center text-sm text-muted-foreground">
                  Aucune activité enregistrée pour cette date ({selectedDate}).
                </div>
              ) : (
                dailyUsers.map(u => {
                  const isExpanded = expandedUserId === u.userId
                  return (
                    <div key={u.userId} className="rounded-xl border border-border/80 bg-card/60 overflow-hidden">
                      <div
                        className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 cursor-pointer hover:bg-muted/20 transition"
                        onClick={() => setExpandedUserId(isExpanded ? null : u.userId)}
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="relative shrink-0">
                            <div className="h-10 w-10 rounded-full bg-gradient-to-br from-violet-500 to-blue-600 flex items-center justify-center text-white font-bold text-xs">
                              {(u.firstName?.[0] || u.email?.[0] || 'U').toUpperCase()}{(u.lastName?.[0] || '').toUpperCase()}
                            </div>
                            {u.isOnline && (
                              <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-background" title="En ligne" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-sm">{u.fullName}</span>
                              {u.isOnline ? (
                                <Badge className="bg-emerald-500/20 text-emerald-400 border-emerald-500/30 text-[10px]">En ligne</Badge>
                              ) : (
                                <Badge variant="secondary" className="text-[10px]">Hors ligne</Badge>
                              )}
                              <Badge variant="outline" className="text-[10px] capitalize">{u.plan}</Badge>
                            </div>
                            <p className="text-xs text-muted-foreground font-mono truncate">{u.email}</p>
                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground mt-1">
                              <span className="inline-flex items-center gap-1"><DeviceIcon device={u.device} /> {u.device}</span>
                              {u.ip && <span className="font-mono">IP: {u.ip}</span>}
                              {u.lastSeenAt && <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> Dernière vue : {formatClock(u.lastSeenAt)}</span>}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <Badge variant="outline" className="text-xs">
                            {u.totalVisits} visite(s) · {u.uniqueFeaturesCount} fonctionnalité(s)
                          </Badge>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs gap-1"
                            onClick={(e) => { e.stopPropagation(); openQuickEmail(u) }}
                          >
                            <Mail className="h-3.5 w-3.5" />
                            Envoyer e-mail
                          </Button>
                          {isExpanded ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                        </div>
                      </div>

                      {/* Badges des fonctionnalités parcourues aujourd'hui */}
                      {u.featuresSummary?.length > 0 && (
                        <div className="px-4 pb-3 flex flex-wrap gap-1.5">
                          {u.featuresSummary.map(fs => (
                            <span key={fs.feature} className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-violet-500/10 border border-violet-500/25 text-violet-300 text-[11px]">
                              <span>{fs.feature}</span>
                              <strong className="text-white">×{fs.count}</strong>
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Chronologie complète */}
                      {isExpanded && (
                        <div className="border-t bg-muted/20 p-4 space-y-2">
                          <p className="text-xs font-semibold text-muted-foreground mb-2">
                            Chronologie des fonctionnalités parcourues le {selectedDate} :
                          </p>
                          {u.timeline?.length === 0 ? (
                            <p className="text-xs text-muted-foreground">Aucune page enregistrée.</p>
                          ) : (
                            <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                              {u.timeline.map((ev, idx) => (
                                <div key={idx} className="flex items-center justify-between gap-2 text-xs py-1.5 px-2.5 rounded-lg bg-background/70 border border-border/50">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="font-mono text-[11px] text-violet-400 shrink-0">{formatClock(ev.at)}</span>
                                    <span className="font-medium truncate">{ev.feature}</span>
                                    <span className="text-[10px] text-muted-foreground font-mono hidden sm:inline truncate">({ev.path})</span>
                                  </div>
                                  <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground shrink-0">
                                    <DeviceIcon device={ev.device} /> {ev.device}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ══ TAB 3: ENVOYER DES E-MAILS AUX UTILISATEURS INSCRITS ══ */}
      {activeTab === 'email' && (
        <div className="grid lg:grid-cols-12 gap-5">
          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Mail className="h-5 w-5 text-blue-400" />
                Envoyer un e-mail aux utilisateurs
              </CardTitle>
              <CardDescription>
                Envoyez un e-mail personnalisé directement sur l&apos;adresse utilisée par vos utilisateurs lors de leur inscription.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {smtpStatus && !smtpStatus.smtpConfigured && (
                <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>
                    <strong>SMTP non détecté :</strong> configurez <code>SMTP_HOST</code>, <code>SMTP_PORT</code>, <code>SMTP_USER</code> et <code>SMTP_PASS</code> dans <strong>cPanel → Setup Node.js App</strong> puis redémarrez l&apos;application pour activer l&apos;envoi réel des e-mails.
                  </span>
                </div>
              )}

              {sendFeedback && (
                <div className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${sendFeedback.type === 'success' ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-rose-500/15 border-rose-500/40 text-rose-300'}`}>
                  {sendFeedback.type === 'success' ? <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" /> : <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />}
                  <div>
                    <p className="font-semibold">{sendFeedback.text}</p>
                    {sendFeedback.errors?.length > 0 && (
                      <ul className="mt-1 list-disc pl-4 space-y-0.5 text-[11px]">
                        {sendFeedback.errors.map((er, i) => (
                          <li key={i}>{er.email} : {er.error}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}

              {/* Destinataires mode */}
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'single', label: '1 Utilisateur' },
                  { id: 'selected', label: `Sélection (${selectedUserIds.length})` },
                  { id: 'all', label: 'Tous les inscrits' },
                ].map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setEmailMode(opt.id)}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold border transition ${emailMode === opt.id ? 'bg-blue-600 text-white border-blue-500' : 'bg-muted/30 text-muted-foreground hover:text-foreground border-border'}`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <form onSubmit={handleSendEmails} className="space-y-4">
                {emailMode === 'single' && (
                  <div>
                    <label className="text-xs font-semibold mb-1 block">Email du destinataire *</label>
                    <Input
                      type="email"
                      value={targetEmail}
                      onChange={e => { setTargetEmail(e.target.value); setTargetUserId('') }}
                      placeholder="utilisateur@email.com (ou cliquez sur un utilisateur à droite)"
                      required
                    />
                  </div>
                )}

                {emailMode === 'all' && (
                  <div>
                    <label className="text-xs font-semibold mb-1 block">Filtrer par plan</label>
                    <select
                      value={targetPlan}
                      onChange={e => setTargetPlan(e.target.value)}
                      className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="all">Tous les utilisateurs inscrits ({allUsers.length})</option>
                      <option value="free">Plan Gratuit (free)</option>
                      <option value="deriv-starter">Deriv Standard</option>
                      <option value="deriv-pro">Deriv Pro</option>
                      <option value="pro">Pro</option>
                      <option value="vip">VIP</option>
                    </select>
                  </div>
                )}

                {emailMode === 'selected' && (
                  <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/30 text-xs text-blue-300">
                    <strong>{selectedUserIds.length} utilisateur(s) sélectionné(s)</strong> dans la liste de droite.
                  </div>
                )}

                <div>
                  <label className="text-xs font-semibold mb-1 block">Objet de l&apos;e-mail *</label>
                  <Input
                    value={subject}
                    onChange={e => setSubject(e.target.value)}
                    placeholder="Ex: Nouveaux robots disponibles sur RoyalBot !"
                    required
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold mb-1 block">Message *</label>
                  <textarea
                    value={message}
                    onChange={e => setMessage(e.target.value)}
                    rows={6}
                    required
                    placeholder="Rédigez votre message ici..."
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium mb-1 block text-muted-foreground">Bouton d&apos;action (optionnel)</label>
                    <Input value={ctaLabel} onChange={e => setCtaLabel(e.target.value)} placeholder="Ex: Ouvrir mon Dashboard" />
                  </div>
                  <div>
                    <label className="text-xs font-medium mb-1 block text-muted-foreground">Lien du bouton (optionnel)</label>
                    <Input value={ctaUrl} onChange={e => setCtaUrl(e.target.value)} placeholder="https://royal-bot.online/dashboard" />
                  </div>
                </div>

                <Button type="submit" variant="gradient" className="w-full gap-2" disabled={sending}>
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  {sending ? 'Envoi en cours...' : 'Envoyer l\'e-mail maintenant'}
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* Right column: Users directory to pick 1 or many recipients */}
          <Card className="lg:col-span-5">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center justify-between">
                <span>Utilisateurs inscrits ({allUsers.length})</span>
                {emailMode === 'selected' && allUsers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedUserIds(selectedUserIds.length === allUsers.length ? [] : allUsers.map(u => u._id))}
                    className="text-xs text-violet-400 hover:underline font-normal"
                  >
                    {selectedUserIds.length === allUsers.length ? 'Tout décocher' : 'Tout sélectionner'}
                  </button>
                )}
              </CardTitle>
              <div className="relative mt-2">
                <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={usersSearch}
                  onChange={e => setUsersSearch(e.target.value)}
                  placeholder="Filtrer par nom ou email..."
                  className="pl-8 h-8 text-xs"
                />
              </div>
            </CardHeader>
            <CardContent className="max-h-[460px] overflow-y-auto space-y-1.5">
              {allUsers.map(u => {
                const isSelected = emailMode === 'selected'
                  ? selectedUserIds.includes(u._id)
                  : (emailMode === 'single' && targetEmail.toLowerCase() === String(u.email || '').toLowerCase())
                return (
                  <div
                    key={u._id}
                    onClick={() => {
                      if (emailMode === 'selected') {
                        toggleSelectUser(u._id)
                      } else {
                        setEmailMode('single')
                        setTargetEmail(u.email || '')
                        setTargetUserId(u._id)
                      }
                    }}
                    className={`p-2.5 rounded-xl border cursor-pointer flex items-center justify-between gap-2 transition text-xs ${isSelected ? 'border-blue-500 bg-blue-500/10' : 'border-border/60 hover:bg-muted/40'}`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {emailMode === 'selected' && (
                        <input
                          type="checkbox"
                          checked={selectedUserIds.includes(u._id)}
                          onChange={() => {}}
                          className="accent-blue-500 w-3.5 h-3.5 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="font-semibold truncate">{u.firstName} {u.lastName}</p>
                        <p className="text-[11px] text-muted-foreground font-mono truncate">{u.email}</p>
                      </div>
                    </div>
                    <Badge variant="outline" className="text-[10px] capitalize shrink-0">
                      {u.subscription?.plan || 'free'}
                    </Badge>
                  </div>
                )
              })}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
