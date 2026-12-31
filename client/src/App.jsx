import React, { useEffect, Suspense, lazy as reactLazy } from 'react'

// Auto-reload once if a stale lazy-loaded chunk fails after a new production build
function lazy(factory) {
  return reactLazy(() =>
    factory().catch(async (err) => {
      const msg = String(err?.message || '')
      const isChunkErr =
        msg.includes('Failed to fetch dynamically imported module') ||
        msg.includes('Importing a module script failed') ||
        msg.includes('Loading chunk')
      const lastReload = Number(sessionStorage.getItem('royalbot_chunk_reloaded_at') || 0)
      if (isChunkErr && Date.now() - lastReload > 15000) {
        sessionStorage.setItem('royalbot_chunk_reloaded_at', String(Date.now()))
        try {
          if ('caches' in window) {
            const keys = await caches.keys()
            await Promise.all(keys.map((k) => caches.delete(k)))
          }
        } catch (_) {}
        window.location.reload()
        return new Promise(() => {})
      }
      throw err
    })
  )
}
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import useStore from './store/useStore'
import { applyLanguage } from './lib/i18n'
import { Loader2 } from 'lucide-react'

// Layout (kept eager — needed on every page)
import Navbar from './components/layout/Navbar'
import Footer from './components/layout/Footer'
import DashboardLayout from './components/layout/DashboardLayout'
import Toaster from './components/ui/Toaster'
import WhatsAppButton from './components/ui/WhatsAppButton'

// Lazy-loaded public pages
const Landing = lazy(() => import('./pages/Landing'))
const Pricing = lazy(() => import('./pages/Pricing'))
const Login = lazy(() => import('./pages/Login'))
const Register = lazy(() => import('./pages/Register'))
const FAQ = lazy(() => import('./pages/FAQ'))
const Contact = lazy(() => import('./pages/Contact'))
const Blog = lazy(() => import('./pages/Blog'))
const PlanDetails = lazy(() => import('./pages/PlanDetails'))
const Backtest = lazy(() => import('./pages/Backtest'))
const Shop = lazy(() => import('./pages/Shop'))
const RobotDetail = lazy(() => import('./pages/RobotDetail'))
const ShopRobotDetail = lazy(() => import('./pages/ShopRobotDetail'))
const ShopVendorDetail = lazy(() => import('./pages/ShopVendorDetail'))
const Markets = lazy(() => import('./pages/Markets'))
const CopyTrading = lazy(() => import('./pages/CopyTrading'))
const CopyTraderProfile = lazy(() => import('./pages/CopyTraderProfile'))
const DerivCallback = lazy(() => import('./pages/DerivCallback'))

// Lazy-loaded dashboard pages
const DashboardHome = lazy(() => import('./pages/dashboard/DashboardHome'))
const DashboardBots = lazy(() => import('./pages/dashboard/DashboardBots'))
const DashboardAnalytics = lazy(() => import('./pages/dashboard/DashboardAnalytics'))
const DashboardTrades = lazy(() => import('./pages/dashboard/DashboardTrades'))
const DashboardWithdrawals = lazy(() => import('./pages/dashboard/DashboardWithdrawals'))
const DashboardSubscription = lazy(() => import('./pages/dashboard/DashboardSubscription'))
const DashboardSettings = lazy(() => import('./pages/dashboard/DashboardSettings'))
const DashboardBinance = lazy(() => import('./pages/dashboard/DashboardBinance'))
const DashboardGuide = lazy(() => import('./pages/dashboard/DashboardGuide'))
const DashboardGroups = lazy(() => import('./pages/dashboard/DashboardGroups'))
const MyCopyTrading = lazy(() => import('./pages/dashboard/MyCopyTrading'))
const BecomeMaster = lazy(() => import('./pages/dashboard/BecomeMaster'))
const MasterEarnings = lazy(() => import('./pages/dashboard/MasterEarnings'))
const ForexAI = lazy(() => import('./pages/dashboard/ForexAI'))
const ForexScanner = lazy(() => import('./pages/dashboard/ForexScanner'))
const ForexAlerts = lazy(() => import('./pages/dashboard/ForexAlerts'))
const VendorRobots = lazy(() => import('./pages/dashboard/VendorRobots'))
const VendorEarnings = lazy(() => import('./pages/dashboard/VendorEarnings'))
const VendorApply = lazy(() => import('./pages/dashboard/VendorApply'))
const DashboardDeriv = lazy(() => import('./pages/dashboard/DashboardDeriv'))
const DashboardBotBuilder = lazy(() => import('./pages/dashboard/DashboardBotBuilder'))
const DashboardForexRobots = lazy(() => import('./pages/dashboard/DashboardForexRobots'))
const AdminForexAI = lazy(() => import('./pages/admin/AdminForexAI'))
const AdminBinance = lazy(() => import('./pages/admin/AdminBinance'))
const AdminDeriv = lazy(() => import('./pages/admin/AdminDeriv'))
const AdminForexRobots = lazy(() => import('./pages/admin/AdminForexRobots'))
const AdminUserAnalytics = lazy(() => import('./pages/admin/AdminUserAnalytics'))

// Admin sub-pages loaded from same chunk
const adminPage = (name) => lazy(() =>
  import('./pages/admin/AdminDashboard').then(m => ({ default: m[name] }))
)
const AdminLayout = lazy(() => import('./pages/admin/AdminDashboard').then(m => ({ default: m.AdminLayout })))
const AdminOverview = lazy(() => import('./pages/admin/AdminDashboard'))
const AdminUsers = adminPage('AdminUsers')
const AdminBots = adminPage('AdminBots')
const AdminPlans = lazy(() => import('./pages/admin/AdminPlans'))
const AdminWithdrawals = adminPage('AdminWithdrawals')
const AdminRevenue = adminPage('AdminRevenue')
const AdminNotifications = adminPage('AdminNotifications')
const AdminSubscriptions = adminPage('AdminSubscriptions')
const AdminScreenshots = adminPage('AdminScreenshots')
const AdminSettings = adminPage('AdminSettings')
const AdminOrders = adminPage('AdminOrders')
const AdminSecurity = adminPage('AdminSecurity')
const AdminGroups = adminPage('AdminGroups')
const AdminCopyTrading = lazy(() => import('./pages/admin/AdminCopyTrading'))
const AdminVendors = adminPage('AdminVendors')
const AdminReviews = adminPage('AdminReviews')

function LoadingFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-violet-500" />
    </div>
  )
}

function PublicLayout({ children }) {
  return (
    <>
      <Navbar />
      <main className="min-h-screen">
        <Suspense fallback={<LoadingFallback />}>{children}</Suspense>
      </main>
      <Footer />
    </>
  )
}

export default function App() {
  const { theme, language, fetchUser, isAuthenticated, connectWS, disconnectWS, fetchPlatformSettings, platformSettings } = useStore()

  // Apply theme on mount
  useEffect(() => {
    document.documentElement.classList.add('dark')
  }, [theme])

  // Apply dynamic favicon & apple-touch-icon from Admin faviconUrl / logoUrl
  useEffect(() => {
    const faviconSrc = (platformSettings?.faviconUrl || platformSettings?.logoUrl || '').trim()
    const appLogoSrc = (platformSettings?.logoUrl || platformSettings?.faviconUrl || '').trim()
    if (faviconSrc) {
      let updatedFavicon = false
      document.querySelectorAll('link[rel="icon"], link[rel="shortcut icon"]').forEach((el) => {
        el.removeAttribute('type')
        el.removeAttribute('sizes')
        el.setAttribute('href', faviconSrc)
        updatedFavicon = true
      })
      if (!updatedFavicon) {
        const link = document.createElement('link')
        link.rel = 'icon'
        link.href = faviconSrc
        document.head.appendChild(link)
      }
    }
    if (appLogoSrc) {
      let updatedApple = false
      document.querySelectorAll('link[rel="apple-touch-icon"]').forEach((el) => {
        el.setAttribute('href', appLogoSrc)
        updatedApple = true
      })
      if (!updatedApple) {
        const link = document.createElement('link')
        link.rel = 'apple-touch-icon'
        link.href = appLogoSrc
        document.head.appendChild(link)
      }
    }
  }, [platformSettings?.faviconUrl, platformSettings?.logoUrl])

  // Apply language translation across entire platform
  useEffect(() => {
    applyLanguage(language)
  }, [language])

  // Fetch platform settings on mount (public, no auth)
  useEffect(() => {
    fetchPlatformSettings()
  }, [])

  // Fetch user on mount if token exists
  useEffect(() => {
    if (isAuthenticated) {
      fetchUser()
    }
  }, [])

  // WebSocket connection
  useEffect(() => {
    if (isAuthenticated) {
      connectWS()
      return () => disconnectWS()
    }
  }, [isAuthenticated])

  return (
    <Router>
      <Toaster />
      <Routes>
        {/* Public routes */}
        <Route path="/" element={<PublicLayout><Landing /></PublicLayout>} />
        <Route path="/pricing" element={<PublicLayout><Pricing /></PublicLayout>} />
        <Route path="/robots" element={<Navigate to="/shop" replace />} />
        <Route path="/login" element={<Suspense fallback={<LoadingFallback />}><Login /></Suspense>} />
        <Route path="/forgot-password" element={<Suspense fallback={<LoadingFallback />}><Login /></Suspense>} />
        <Route path="/reset-password" element={<Suspense fallback={<LoadingFallback />}><Login /></Suspense>} />
        <Route path="/register" element={<Suspense fallback={<LoadingFallback />}><Register /></Suspense>} />
        <Route path="/faq" element={<PublicLayout><FAQ /></PublicLayout>} />
        <Route path="/contact" element={<PublicLayout><Contact /></PublicLayout>} />
        <Route path="/blog" element={<PublicLayout><Blog /></PublicLayout>} />
        <Route path="/leaderboard" element={<Navigate to="/" replace />} />
        <Route path="/plan/:slug" element={<PublicLayout><PlanDetails /></PublicLayout>} />
        <Route path="/backtest" element={<PublicLayout><Backtest /></PublicLayout>} />
        <Route path="/shop" element={<PublicLayout><Shop /></PublicLayout>} />
        <Route path="/shop/vendors/:vendorId" element={<PublicLayout><ShopVendorDetail /></PublicLayout>} />
        <Route path="/shop/robots/:slug" element={<PublicLayout><ShopRobotDetail /></PublicLayout>} />
        <Route path="/robots/:slug" element={<PublicLayout><RobotDetail /></PublicLayout>} />
        <Route path="/markets" element={<PublicLayout><Markets /></PublicLayout>} />
        <Route path="/copy-trading" element={<PublicLayout><CopyTrading /></PublicLayout>} />
        <Route path="/copy-trading/:slug" element={<PublicLayout><CopyTraderProfile /></PublicLayout>} />
        <Route path="/deriv/callback" element={<Suspense fallback={<LoadingFallback />}><DerivCallback /></Suspense>} />

        {/* Dashboard routes */}
        <Route path="/dashboard" element={<DashboardLayout />}>
          <Route index element={<DashboardHome />} />
          <Route path="bots" element={<DashboardBots />} />
          <Route path="shop" element={<Shop />} />
          <Route path="shop/robots/:slug" element={<ShopRobotDetail />} />
          <Route path="shop/vendors/:vendorId" element={<ShopVendorDetail />} />
          <Route path="forex-robots" element={<DashboardForexRobots />} />
          <Route path="analytics" element={<DashboardAnalytics />} />
          <Route path="trades" element={<DashboardTrades />} />
          <Route path="withdrawals" element={<DashboardWithdrawals />} />
          <Route path="subscription" element={<DashboardSubscription />} />
          <Route path="settings" element={<DashboardSettings />} />
          <Route path="binance" element={<DashboardBinance />} />
          <Route path="deriv" element={<DashboardDeriv />} />
          <Route path="bot-builder" element={<DashboardBotBuilder />} />
          <Route path="guide" element={<DashboardGuide />} />
          <Route path="groups" element={<DashboardGroups />} />
          <Route path="copy-trading" element={<MyCopyTrading />} />
          <Route path="become-master" element={<BecomeMaster />} />
          <Route path="master-earnings" element={<MasterEarnings />} />
          <Route path="forex-ai" element={<ForexAI />} />
          <Route path="forex-scanner" element={<ForexScanner />} />
          <Route path="forex-alerts" element={<ForexAlerts />} />
          <Route path="vendor-apply" element={<VendorApply />} />
          <Route path="vendor-robots" element={<VendorRobots />} />
          <Route path="vendor-earnings" element={<VendorEarnings />} />
        </Route>

        {/* Admin routes */}
        <Route path="/admin" element={<Suspense fallback={<LoadingFallback />}><AdminLayout /></Suspense>}>
          <Route index element={<AdminOverview />} />
          <Route path="users" element={<AdminUsers />} />
          <Route path="analytics" element={<AdminUserAnalytics />} />
          <Route path="bots" element={<AdminBots />} />
          <Route path="plans" element={<AdminPlans />} />
          <Route path="withdrawals" element={<AdminWithdrawals />} />
          <Route path="revenue" element={<AdminRevenue />} />
          <Route path="notifications" element={<AdminNotifications />} />
          <Route path="subscriptions" element={<AdminSubscriptions />} />
          <Route path="screenshots" element={<AdminScreenshots />} />
          <Route path="orders" element={<AdminOrders />} />
          <Route path="security" element={<AdminSecurity />} />
          <Route path="settings" element={<AdminSettings />} />
          <Route path="groups" element={<AdminGroups />} />
          <Route path="copy-trading" element={<AdminCopyTrading />} />
          <Route path="vendors" element={<AdminVendors />} />
          <Route path="reviews" element={<AdminReviews />} />
          <Route path="forex-ai" element={<AdminForexAI />} />
          <Route path="binance" element={<AdminBinance />} />
          <Route path="deriv" element={<AdminDeriv />} />
          <Route path="bot-builder" element={<AdminDeriv />} />
          <Route path="forex-robots" element={<AdminForexRobots />} />
        </Route>

        {/* 404 */}
        <Route path="*" element={
          <PublicLayout>
            <div className="min-h-screen flex items-center justify-center">
              <div className="text-center">
                <h1 className="text-6xl font-bold gradient-text mb-4">404</h1>
                <p className="text-lg text-muted-foreground mb-6">Page non trouvée</p>
                <a href="/" className="text-primary hover:underline">Retour à l'accueil</a>
              </div>
            </div>
          </PublicLayout>
        } />
      </Routes>
      <WhatsAppButton />
    </Router>
  )
}
