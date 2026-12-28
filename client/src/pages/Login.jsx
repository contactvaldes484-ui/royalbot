import React, { useState, useEffect } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../components/ui/card'
import useStore from '../store/useStore'
import { authAPI } from '../lib/api'
import { startDerivOAuth } from '../lib/derivOAuth'
import SEO from '../components/SEO'
import { Bot, Eye, EyeOff, Loader2, Zap, ExternalLink, KeyRound, ArrowLeft, CheckCircle2, Mail } from 'lucide-react'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [twoFactorCode, setTwoFactorCode] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [requires2FA, setRequires2FA] = useState(false)
  const [mode, setMode] = useState('login') // 'login' | 'forgot' | 'reset'
  const [resetCode, setResetCode] = useState('')
  const [resetToken, setResetToken] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmNewPassword, setConfirmNewPassword] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [successMsg, setSuccessMsg] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [plansActive, setPlansActive] = useState(false)
  const { login, platformSettings } = useStore()
  const navigate = useNavigate()
  const location = useLocation()

  const searchParams = new URLSearchParams(location.search)
  const paidOrderFromUrl = searchParams.get('paid_order')
  const isRegisteredNotice = searchParams.get('registered') === '1'

  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const tokenParam = params.get('token')
    const emailParam = params.get('email')
    if (emailParam) setEmail(emailParam)
    if (location.pathname === '/reset-password' || tokenParam) {
      setResetToken(tokenParam || '')
      setMode('reset')
    } else if (location.pathname === '/forgot-password') {
      setMode('forgot')
    } else {
      setMode('login')
    }
  }, [location.pathname, location.search])

  useEffect(() => {
    if (paidOrderFromUrl) {
      localStorage.setItem('royalbot_paid_order', paidOrderFromUrl)
    }
    Promise.all([
      fetch('/api/settings').then(r => r.json()).catch(() => ({})),
      fetch('/api/subscriptions/plans').then(r => r.json()).catch(() => ({})),
    ]).then(([setRes, plansRes]) => {
      const s = setRes?.settings || {}
      const plans = plansRes?.plans || []
      const active =
        s.subscriptionsEnabled !== false &&
        !s.allRobotsFree &&
        plans.some(p => p.isActive !== false && p.isPublic !== false && !p.isFree && Number(p.priceMonthly) > 0)
      setPlansActive(active)
    }).catch(() => {})
  }, [paidOrderFromUrl])

  const derivAppId = platformSettings?.derivAppId || '34HkkJSIK047dAEWEgXML'
  const derivSignupUrl = platformSettings?.derivReferralLink || 'https://track.deriv.com/_DEFAULT/'

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSuccessMsg('')
    setLoading(true)
    try {
      const result = await login(email, password, twoFactorCode || undefined)
      if (result?.requires2FA) {
        setRequires2FA(true)
        setLoading(false)
        return
      }
      const params = new URLSearchParams(location.search)
      const redirectTo = params.get('redirect')
      const buySlug = params.get('buy')
      if (redirectTo) {
        navigate(buySlug ? `${redirectTo}?buy=${buySlug}` : redirectTo)
      } else if (['admin', 'super_admin'].includes(result?.user?.role)) {
        navigate('/admin')
      } else {
        navigate('/dashboard/deriv')
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleForgotSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSuccessMsg('')
    setLoading(true)
    try {
      const { data } = await authAPI.forgotPassword({ email })
      setSuccessMsg(data?.message || 'Un code de réinitialisation a été envoyé à votre adresse email.')
      setResetToken('')
      setResetCode('')
      setMode('reset')
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Impossible d\'envoyer la demande.')
    } finally {
      setLoading(false)
    }
  }

  const handleResetSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSuccessMsg('')
    if (newPassword.length < 6) {
      setError('Le nouveau mot de passe doit contenir au moins 6 caractères.')
      return
    }
    if (newPassword !== confirmNewPassword) {
      setError('Les deux mots de passe ne correspondent pas.')
      return
    }
    if (!resetToken && !resetCode.trim()) {
      setError('Veuillez saisir le code de vérification reçu par email.')
      return
    }
    setLoading(true)
    try {
      const { data } = await authAPI.resetPassword({
        email,
        code: resetCode.trim() || undefined,
        token: resetToken || undefined,
        newPassword,
      })
      setSuccessMsg(data?.message || 'Mot de passe réinitialisé avec succès. Connectez-vous avec votre nouveau mot de passe.')
      setPassword('')
      setNewPassword('')
      setConfirmNewPassword('')
      setResetCode('')
      setResetToken('')
      setMode('login')
      if (location.pathname !== '/login') {
        navigate('/login', { replace: true })
      }
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Échec de la réinitialisation.')
    } finally {
      setLoading(false)
    }
  }

  const switchMode = (nextMode) => {
    setError('')
    setSuccessMsg('')
    setMode(nextMode)
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12">
      <SEO
        title={mode === 'forgot' ? 'Mot de passe oublié' : mode === 'reset' ? 'Réinitialiser le mot de passe' : 'Connexion'}
        path={location.pathname}
        noIndex={mode !== 'login'}
      />
      <div className="absolute inset-0 bg-gradient-to-b from-blue-500/5 via-violet-500/5 to-transparent pointer-events-none" />

      <Card className="w-full max-w-md relative">
        <CardHeader className="text-center">
          <div className="flex justify-center mb-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-r from-blue-500 to-violet-600">
              {mode === 'login' ? (
                <Bot className="h-7 w-7 text-white" />
              ) : (
                <KeyRound className="h-6 w-6 text-white" />
              )}
            </div>
          </div>
          <CardTitle className="text-2xl">
            {mode === 'forgot'
              ? 'Mot de passe oublié'
              : mode === 'reset'
              ? 'Nouveau mot de passe'
              : 'Connexion'}
          </CardTitle>
          <CardDescription>
            {mode === 'forgot'
              ? 'Entrez votre email pour recevoir un code et un lien de réinitialisation'
              : mode === 'reset'
              ? 'Définissez un nouveau mot de passe sécurisé pour votre compte'
              : 'Accédez à votre compte de trading'}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {mode === 'login' && location.search.includes('reason=deriv_auth') && (
            <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-semibold flex items-center gap-2">
              <Zap className="h-4 w-4 shrink-0 text-amber-400" />
              <span>Vous avez utilisé la connexion avec Deriv. Veuillez vous authentifier avec votre email et mot de passe RoyalBot (ou créer un compte) pour finaliser votre achat ou téléchargement, même si vos comptes Deriv ou Binance sont déjà connectés.</span>
            </div>
          )}

          {mode === 'login' && location.search.includes('buy=') && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-semibold flex items-center gap-2">
              <Zap className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>Connectez-vous pour finaliser votre commande. Le fichier du robot vous sera envoyé par email.</span>
            </div>
          )}

          {mode === 'login' && isRegisteredNotice && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-semibold">
              Compte créé avec succès ! Connectez-vous maintenant pour accéder à votre Dashboard.
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-semibold flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-400" />
              <span>{successMsg}</span>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-md bg-destructive/10 text-destructive text-sm">{error}</div>
          )}

          {mode === 'forgot' && (
            <form onSubmit={handleForgotSubmit} className="space-y-4">
              <div>
                <label className="text-sm font-medium mb-1.5 block">Adresse email du compte</label>
                <Input
                  type="email"
                  placeholder="votre@email.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <Button type="submit" variant="gradient" className="w-full" disabled={loading}>
                {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Mail className="h-4 w-4 mr-2" />}
                Envoyer le code par email
              </Button>

              <div className="flex items-center justify-between text-xs pt-1">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Retour à la connexion
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('reset')}
                  className="text-primary hover:underline font-medium"
                >
                  J'ai déjà un code
                </button>
              </div>
            </form>
          )}

          {mode === 'reset' && (
            <form onSubmit={handleResetSubmit} className="space-y-4">
              <div>
                <label className="text-sm font-medium mb-1.5 block">Email</label>
                <Input
                  type="email"
                  placeholder="votre@email.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              {!resetToken && (
                <div>
                  <label className="text-sm font-medium mb-1.5 block">Code reçu par email (6 chiffres)</label>
                  <Input
                    type="text"
                    inputMode="numeric"
                    placeholder="Ex: 482910"
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                    maxLength={6}
                    required
                  />
                </div>
              )}

              <div>
                <label className="text-sm font-medium mb-1.5 block">Nouveau mot de passe</label>
                <div className="relative">
                  <Input
                    type={showNewPassword ? 'text' : 'password'}
                    placeholder="Minimum 6 caractères"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    minLength={6}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  >
                    {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="text-sm font-medium mb-1.5 block">Confirmer le nouveau mot de passe</label>
                <Input
                  type={showNewPassword ? 'text' : 'password'}
                  placeholder="Répétez le mot de passe"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  minLength={6}
                  required
                />
              </div>

              <Button type="submit" variant="gradient" className="w-full" disabled={loading}>
                {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                Réinitialiser le mot de passe
              </Button>

              <div className="flex items-center justify-between text-xs pt-1">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Retour à la connexion
                </button>
                <button
                  type="button"
                  onClick={() => { setResetToken(''); switchMode('forgot') }}
                  className="text-primary hover:underline font-medium"
                >
                  Renvoyer un code
                </button>
              </div>
            </form>
          )}

          {mode === 'login' && !requires2FA && (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => startDerivOAuth(derivAppId)}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/20 transition cursor-pointer"
              >
                <Zap className="h-4 w-4" />
                Se connecter avec Deriv (Soldes Réel &amp; Démo)
              </button>

              <a
                href={derivSignupUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-xl text-xs font-semibold border border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10 transition"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Pas encore de compte ? S'inscrire sur Deriv (Accès Offert)
              </a>

              <div className="relative flex py-1 items-center">
                <div className="flex-grow border-t border-border"></div>
                <span className="flex-shrink mx-3 text-xs uppercase text-muted-foreground">Ou avec Email</span>
                <div className="flex-grow border-t border-border"></div>
              </div>
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleSubmit} className="space-y-4">
              {!requires2FA ? (
                <>
                  <div>
                    <label className="text-sm font-medium mb-1.5 block">Email</label>
                    <Input type="email" placeholder="votre@email.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-sm font-medium">Mot de passe</label>
                      <button
                        type="button"
                        onClick={() => switchMode('forgot')}
                        className="text-xs text-primary hover:underline font-medium cursor-pointer"
                      >
                        Mot de passe oublié ?
                      </button>
                    </div>
                    <div className="relative">
                      <Input type={showPassword ? 'text' : 'password'} placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} required />
                      <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div>
                  <label className="text-sm font-medium mb-1.5 block">Code 2FA</label>
                  <Input type="text" placeholder="123456" value={twoFactorCode} onChange={(e) => setTwoFactorCode(e.target.value)} required maxLength={6} />
                  <p className="text-xs text-muted-foreground mt-1">Entrez le code de votre application d'authentification</p>
                </div>
              )}

              <Button type="submit" variant="gradient" className="w-full" disabled={loading}>
                {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                {requires2FA ? 'Vérifier' : 'Se connecter avec Email'}
              </Button>
            </form>
          )}

          <div className="text-center text-sm">
            <span className="text-muted-foreground">Pas encore de compte ? </span>
            <Link
              to="/register"
              className="text-primary hover:underline font-medium"
            >
              Créer un compte
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
