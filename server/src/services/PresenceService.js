'use strict';
const mongoose = require('mongoose');
const UserActivity = require('../models/UserActivity');
const User = require('../models/User');

const ONLINE_WINDOW_MS = 2 * 60 * 1000; // 2 minutes d'inactivité HTTP max si pas de WS actif
const MAX_MEM_ACTIVITIES = 2500;

function getDateKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return d.toISOString().slice(0, 10);
}

function detectDevice(ua = '') {
  const s = String(ua || '').toLowerCase();
  if (/ipad|tablet|playbook|silk/.test(s)) return 'Tablette';
  if (/mobile|iphone|ipod|android|blackberry|opera mini|iemobile/.test(s)) return 'Mobile';
  return 'Desktop';
}

function resolveFeatureName(rawPath = '') {
  const clean = String(rawPath || '/').trim();
  const [pathname, query = ''] = clean.split('?');
  const p = pathname.replace(/\/+$/, '') || '/';

  if (p === '/dashboard') return 'Tableau de bord (Accueil)';
  if (p === '/dashboard/deriv' && query.includes('tab=builder')) return 'Bot Builder Studio (Deriv)';
  if (p === '/dashboard/deriv') return 'Deriv SmartTrader & Robots';
  if (p === '/dashboard/bots') return 'Robots de Trading';
  if (p === '/dashboard/forex-robots') return 'Robots Forex MT4/MT5';
  if (p === '/dashboard/binance') return 'Robots Binance & Bybit';
  if (p.startsWith('/dashboard/shop/robots/')) return 'Marketplace (Fiche Robot)';
  if (p.startsWith('/dashboard/shop')) return 'Marketplace Robots';
  if (p === '/dashboard/analytics') return 'Analytics & Performances';
  if (p === '/dashboard/trades') return 'Historique des Trades';
  if (p === '/dashboard/groups') return 'Groupes VIP';
  if (p === '/dashboard/subscription') return 'Mon accès & Abonnements';
  if (p === '/dashboard/settings') return 'Paramètres du compte';
  if (p === '/dashboard/guide') return 'Guide & Tutoriels';
  if (p === '/dashboard/copy-trading') return 'Copy Trading (Dashboard)';
  if (p === '/dashboard/withdrawals') return 'Retraits';
  if (p === '/dashboard/forex-ai' || p === '/dashboard/forex-scanner' || p === '/dashboard/forex-alerts') return 'Scanner & IA Forex';
  if (p.startsWith('/dashboard/vendor')) return 'Espace Vendeur';
  if (p.startsWith('/shop/robots/')) return 'Marketplace Publique (Fiche Robot)';
  if (p.startsWith('/shop')) return 'Marketplace Publique';
  if (p.startsWith('/copy-trading')) return 'Copy Trading Public';
  if (p === '/pricing') return 'Tarifs & Plans';
  if (p === '/markets') return 'Marchés en direct';
  if (p === '/backtest') return 'Backtest Démo';
  if (p === '/blog') return 'Blog';
  if (p === '/faq') return 'FAQ';
  if (p === '/contact') return 'Contact & Support';
  if (p.startsWith('/admin')) return 'Dashboard Administrateur';
  if (p === '/') return 'Page d\'accueil';
  return p;
}

class PresenceService {
  constructor() {
    // userId -> presence record
    this.online = new Map();
    // fallback in-memory activities when DB is unavailable
    this.memActivities = [];
  }

  _buildBasePresence(user, existing = {}) {
    const uid = String(user?._id || user?.id || existing.userId || '');
    const firstName = user?.firstName || existing.firstName || '';
    const lastName = user?.lastName || existing.lastName || '';
    return {
      userId: uid,
      email: user?.email || existing.email || '',
      firstName,
      lastName,
      fullName: `${firstName} ${lastName}`.trim() || user?.email || 'Utilisateur',
      role: user?.role || existing.role || 'user',
      plan: user?.subscription?.plan || existing.plan || 'free',
      currentPath: existing.currentPath || '/dashboard',
      currentFeature: existing.currentFeature || 'Tableau de bord (Accueil)',
      ip: existing.ip || user?.lastLoginIp || '',
      device: existing.device || 'Desktop',
      wsCount: existing.wsCount || 0,
      connectedAt: existing.connectedAt || new Date().toISOString(),
      lastSeenAt: Date.now(),
    };
  }

  markWsConnected(user, req) {
    if (!user?._id) return;
    const uid = String(user._id);
    const existing = this.online.get(uid) || {};
    const entry = this._buildBasePresence(user, existing);
    entry.wsCount = (existing.wsCount || 0) + 1;
    const forwarded = req?.headers?.['x-forwarded-for'];
    const ip = forwarded ? String(forwarded).split(',')[0].trim() : (req?.headers?.['x-real-ip'] || req?.socket?.remoteAddress || entry.ip);
    if (ip) entry.ip = ip;
    if (req?.headers?.['user-agent']) entry.device = detectDevice(req.headers['user-agent']);
    entry.lastSeenAt = Date.now();
    this.online.set(uid, entry);
  }

  markWsDisconnected(userId) {
    if (!userId) return;
    const uid = String(userId);
    const existing = this.online.get(uid);
    if (!existing) return;
    existing.wsCount = Math.max(0, (existing.wsCount || 1) - 1);
    existing.lastSeenAt = Date.now();
    this.online.set(uid, existing);
  }

  async recordActivity(user, { path = '/dashboard', feature, ip = '', userAgent = '', isHeartbeat = false } = {}) {
    if (!user?._id) return null;
    const uid = String(user._id);
    const cleanPath = String(path || '/dashboard').slice(0, 240);
    const resolvedFeature = String(feature || resolveFeatureName(cleanPath)).slice(0, 120);
    const device = detectDevice(userAgent);
    const now = new Date();

    const existing = this.online.get(uid) || {};
    const entry = this._buildBasePresence(user, existing);
    entry.currentPath = cleanPath;
    entry.currentFeature = resolvedFeature;
    if (ip) entry.ip = ip;
    entry.device = device;
    entry.lastSeenAt = now.getTime();
    this.online.set(uid, entry);

    if (isHeartbeat) return entry;

    // Éviter les doublons exacts à moins de 3 secondes d'intervalle sur la même page
    if (existing._lastTrackedPath === cleanPath && existing._lastTrackedAt && (now.getTime() - existing._lastTrackedAt) < 3000) {
      return entry;
    }
    entry._lastTrackedPath = cleanPath;
    entry._lastTrackedAt = now.getTime();
    this.online.set(uid, entry);

    const doc = {
      user: user._id,
      email: user.email || '',
      userName: `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email || 'Utilisateur',
      path: cleanPath,
      feature: resolvedFeature,
      ip,
      device,
      userAgent: String(userAgent || '').slice(0, 240),
      dateKey: getDateKey(now),
      createdAt: now,
    };

    this.memActivities.unshift(doc);
    if (this.memActivities.length > MAX_MEM_ACTIVITIES) {
      this.memActivities.length = MAX_MEM_ACTIVITIES;
    }

    if (mongoose.connection.readyState === 1) {
      try {
        await UserActivity.create(doc);
      } catch (_) {}
    }

    return entry;
  }

  getOnlineUsers(windowMs = ONLINE_WINDOW_MS) {
    const now = Date.now();
    const list = [];
    for (const [uid, entry] of this.online.entries()) {
      const isOnline = (entry.wsCount > 0) || ((now - (entry.lastSeenAt || 0)) <= windowMs);
      if (isOnline) {
        list.push({
          userId: uid,
          email: entry.email,
          firstName: entry.firstName,
          lastName: entry.lastName,
          fullName: entry.fullName,
          role: entry.role,
          plan: entry.plan,
          currentPath: entry.currentPath,
          currentFeature: entry.currentFeature,
          ip: entry.ip,
          device: entry.device,
          wsConnected: entry.wsCount > 0,
          connectedAt: entry.connectedAt,
          lastSeenAt: new Date(entry.lastSeenAt).toISOString(),
          idleSeconds: Math.max(0, Math.floor((now - entry.lastSeenAt) / 1000)),
        });
      } else if ((now - (entry.lastSeenAt || 0)) > 24 * 3600 * 1000) {
        this.online.delete(uid);
      }
    }
    list.sort((a, b) => new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime());
    return list;
  }

  async getDailyAnalytics({ date, search = '', feature = '' } = {}) {
    const dateKey = (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) ? date : getDateKey(new Date());
    const onlineUsers = this.getOnlineUsers();
    const onlineMap = new Map(onlineUsers.map(u => [String(u.userId), u]));

    let rows = [];
    if (mongoose.connection.readyState === 1) {
      try {
        const q = { dateKey };
        if (feature) q.feature = feature;
        rows = await UserActivity.find(q).sort({ createdAt: -1 }).limit(5000).lean();
      } catch (_) {}
    }
    if (rows.length === 0 && this.memActivities.length > 0) {
      rows = this.memActivities.filter(a => a.dateKey === dateKey && (!feature || a.feature === feature));
    }

    // Charger les infos complètes des utilisateurs concernés
    const userIds = Array.from(new Set([
      ...rows.map(r => String(r.user)),
      ...(dateKey === getDateKey(new Date()) ? onlineUsers.map(u => String(u.userId)) : []),
    ])).filter(Boolean);

    const userProfileMap = new Map();
    if (mongoose.connection.readyState === 1 && userIds.length > 0) {
      try {
        const validIds = userIds.filter(id => mongoose.Types.ObjectId.isValid(id));
        if (validIds.length > 0) {
          const dbUsers = await User.find({ _id: { $in: validIds } })
            .select('firstName lastName email role subscription isActive createdAt lastLogin lastLoginIp')
            .lean();
          for (const u of dbUsers) {
            userProfileMap.set(String(u._id), u);
          }
        }
      } catch (_) {}
    }

    const featureTotals = new Map(); // feature -> { feature, visits, users: Set }
    const byUser = new Map();

    const ensureUserBucket = (uid, sampleRow) => {
      if (byUser.has(uid)) return byUser.get(uid);
      const dbU = userProfileMap.get(uid);
      const onlineU = onlineMap.get(uid);
      const firstName = dbU?.firstName || onlineU?.firstName || '';
      const lastName = dbU?.lastName || onlineU?.lastName || '';
      const email = dbU?.email || onlineU?.email || sampleRow?.email || '';
      const fullName = `${firstName} ${lastName}`.trim() || sampleRow?.userName || email || 'Utilisateur';
      const bucket = {
        userId: uid,
        firstName,
        lastName,
        fullName,
        email,
        role: dbU?.role || onlineU?.role || 'user',
        plan: dbU?.subscription?.plan || onlineU?.plan || 'free',
        isActive: dbU ? dbU.isActive !== false : true,
        registeredAt: dbU?.createdAt || null,
        lastLogin: dbU?.lastLogin || null,
        ip: onlineU?.ip || sampleRow?.ip || dbU?.lastLoginIp || '',
        device: onlineU?.device || sampleRow?.device || 'Desktop',
        isOnline: Boolean(onlineU),
        currentFeature: onlineU?.currentFeature || sampleRow?.feature || '',
        lastSeenAt: onlineU?.lastSeenAt || (sampleRow?.createdAt ? new Date(sampleRow.createdAt).toISOString() : null),
        totalVisits: 0,
        _featureCounts: new Map(),
        timeline: [],
      };
      byUser.set(uid, bucket);
      return bucket;
    };

    for (const r of rows) {
      const uid = String(r.user);
      const bucket = ensureUserBucket(uid, r);
      bucket.totalVisits += 1;

      const fKey = r.feature || resolveFeatureName(r.path);
      const prevF = bucket._featureCounts.get(fKey) || { feature: fKey, count: 0, lastAt: null };
      prevF.count += 1;
      const atIso = r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString();
      if (!prevF.lastAt || atIso > prevF.lastAt) prevF.lastAt = atIso;
      bucket._featureCounts.set(fKey, prevF);

      if (bucket.timeline.length < 40) {
        bucket.timeline.push({
          path: r.path,
          feature: fKey,
          at: atIso,
          device: r.device || 'Desktop',
          ip: r.ip || '',
        });
      }

      const ft = featureTotals.get(fKey) || { feature: fKey, visits: 0, users: new Set() };
      ft.visits += 1;
      ft.users.add(uid);
      featureTotals.set(fKey, ft);
    }

    // Si date == aujourd'hui, inclure aussi les utilisateurs actuellement en ligne même s'ils n'ont pas encore navigué
    if (dateKey === getDateKey(new Date()) && !feature) {
      for (const ou of onlineUsers) {
        ensureUserBucket(String(ou.userId), null);
      }
    }

    const searchLower = String(search || '').toLowerCase().trim();
    const users = Array.from(byUser.values())
      .map(b => {
        const featuresSummary = Array.from(b._featureCounts.values()).sort((a, x) => x.count - a.count);
        delete b._featureCounts;
        return {
          ...b,
          uniqueFeaturesCount: featuresSummary.length,
          featuresSummary,
        };
      })
      .filter(u => {
        if (!searchLower) return true;
        return (
          u.fullName.toLowerCase().includes(searchLower) ||
          u.email.toLowerCase().includes(searchLower) ||
          u.currentFeature.toLowerCase().includes(searchLower)
        );
      })
      .sort((a, b) => {
        if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
        return (b.totalVisits - a.totalVisits) || (new Date(b.lastSeenAt || 0) - new Date(a.lastSeenAt || 0));
      });

    const topFeatures = Array.from(featureTotals.values())
      .map(ft => ({ feature: ft.feature, visits: ft.visits, uniqueUsers: ft.users.size }))
      .sort((a, b) => b.visits - a.visits);

    return {
      dateKey,
      summary: {
        onlineNow: onlineUsers.length,
        activeUsersToday: users.length,
        totalPageViews: rows.length,
        topFeature: topFeatures[0]?.feature || 'Aucune activité',
      },
      onlineUsers,
      topFeatures,
      users,
    };
  }
}

const presenceService = new PresenceService();
presenceService.resolveFeatureName = resolveFeatureName;
presenceService.detectDevice = detectDevice;
presenceService.getDateKey = getDateKey;

module.exports = presenceService;
