const path = require('path');
const fs = require('fs');
const serverEnvPath = path.resolve(__dirname, '../.env');
require('dotenv').config(fs.existsSync(serverEnvPath) ? { path: serverEnvPath } : undefined);
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = '1b38d6a0db1247e468332213f2bb0e74f0e55bc2e676701cecbf15543fc45ba8';
}
if (!process.env.ENCRYPTION_KEY) {
  process.env.ENCRYPTION_KEY = '5c5b110611b60ed22cb031fe506f95243397bdfb644d25bc2e391904f026a47d';
}
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');
mongoose.set('bufferTimeoutMS', 2500);
const http = require('http');
const { WebSocketServer } = require('ws');
const mongoSanitize = require('express-mongo-sanitize');
const hpp = require('hpp');
const compression = require('compression');
const { errorHandler, setupProcessErrorHandlers } = require('./middleware/errorHandler');

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const botRoutes = require('./routes/bots');
const tradeRoutes = require('./routes/trades');
const subscriptionRoutes = require('./routes/subscriptions');
const adminRoutes = require('./routes/admin');
const adminPlansRoutes = require('./routes/adminPlans');
const withdrawalRoutes = require('./routes/withdrawals');
const leaderboardRoutes = require('./routes/leaderboard');
const blogRoutes = require('./routes/blog');
const contactRoutes = require('./routes/contact');
const pushRoutes = require('./routes/push');
const shopRoutes = require('./routes/shop');
const groupRoutes = require('./routes/groups');
const copyTradingRoutes = require('./routes/copyTrading');
const vendorRoutes = require('./routes/vendor');
const reviewsRoutes = require('./routes/reviews');
const copyTradingEngine = require('./services/copyTradingEngine');
const forexRoutes = require('./routes/forex');
const forexRobotsRoutes = require('./routes/forexRobots');
const forexRobotEngine = require('./services/ForexRobotEngine');
const forexScanner = require('./services/forexScanner');
const binanceRoutes = require('./routes/binance');
const bybitRoutes = require('./routes/bybit');
const derivRoutes = require('./routes/deriv');
const botBuilderRoutes = require('./routes/botBuilder');
const adminDerivRoutes = require('./routes/adminDeriv');
const adminCryptoRobotsRoutes = require('./routes/adminCryptoRobots');
const cryptoCatalog = require('./services/CryptoRobotCatalogService');
const webhookRoutes = require('./routes/webhooks');
const robotEngine = require('./services/RobotEngine');
const derivEngine = require('./services/DerivRobotEngine');
const binanceUserStream = require('./services/BinanceUserDataStream');
const presenceService = require('./services/PresenceService');

const { authenticateWS } = require('./middleware/auth');

const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);

// WebSocket server for real-time updates
const wss = new WebSocketServer({ server, path: '/ws' });

// Rate limiting - Adapté pour dashboard de trading temps réel
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5000, // Large quota pour supporter le polling temps réel et les robots
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de requêtes, veuillez patienter un instant.' },
  skip: (req) => {
    // Ne jamais bloquer les flux vitaux du dashboard de trading et des robots
    const p = req.path || '';
    return p.startsWith('/deriv/sessions') ||
           p.startsWith('/deriv/trades') ||
           p.startsWith('/deriv/accounts') ||
           p.startsWith('/users/stats') ||
           p.startsWith('/users/activity') ||
           p.startsWith('/admin/online-users') ||
           p.startsWith('/admin/user-analytics') ||
           p.startsWith('/settings');
  }
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Too many authentication attempts.' }
});

// Middleware
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
}));
const rawOrigins = process.env.CORS_ORIGIN || process.env.CLIENT_URL || process.env.FRONTEND_URL || '*';
const allowedOrigins = rawOrigins.split(',').map(s => s.trim());
app.use(cors({
  origin: function (origin, callback) {
    if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(null, true);
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  maxAge: 86400,
}));
app.use(compression());
app.use(morgan('dev'));

// Health check endpoints for Railway / cloud monitoring
app.get('/health', (req, res) => res.json({ status: 'ok', dbConnected: mongoose.connection.readyState === 1, uptime: process.uptime(), time: new Date() }));
app.get('/api/health', (req, res) => res.json({ status: 'ok', dbConnected: mongoose.connection.readyState === 1, uptime: process.uptime(), time: new Date() }));

// Webhooks paiement — montés AVANT le parser JSON (vérif HMAC sur le corps brut)
app.use('/api/webhooks', webhookRoutes);

app.use(express.json({ limit: '20mb' }));
app.use(mongoSanitize());
app.use(hpp());
app.use('/api', limiter);

// Cache headers for static assets
app.use('/api', (req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'DENY');
  res.set('X-XSS-Protection', '1; mode=block');
  next();
});

// Routes
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/bots', botRoutes);
app.use('/api/trades', tradeRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api/admin', adminPlansRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/withdrawals', withdrawalRoutes);
app.use('/api/leaderboard', leaderboardRoutes);
app.use('/api/blog', blogRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/push', pushRoutes);
app.use('/api/shop', shopRoutes);
app.use('/api/groups', groupRoutes);
app.use('/api/copy-trading', copyTradingRoutes);
app.use('/api/vendor', vendorRoutes);
app.use('/api/reviews', reviewsRoutes);
app.use('/api/forex', forexRoutes);
app.use('/api/forex-robots', forexRobotsRoutes);
app.use('/api/binance', binanceRoutes);
app.use('/api/bybit', bybitRoutes);
app.use('/api/deriv', derivRoutes);
app.use('/api/bot-builder', botBuilderRoutes);
app.use('/api/admin/deriv', adminDerivRoutes);
app.use('/api/admin/crypto-robots', adminCryptoRobotsRoutes);

// Public: platform settings (no auth — read only)
const PlatformSettings = require('./models/PlatformSettings');
const fallbackStore = require('./services/RuntimeFallbackStore');
app.get('/api/settings', async (req, res) => {
  try {
    const raw = await fallbackStore.getSettings();
    const obj = typeof raw?.toObject === 'function' ? raw.toObject() : { ...(raw || {}) };
    const metaApiConfigured = Boolean(obj.metaApiToken || process.env.METAAPI_TOKEN);
    delete obj.metaApiToken;
    delete obj.ikeepaySecretKey;
    obj.metaApiConfigured = metaApiConfigured;
    res.json({ settings: obj });
  } catch (err) {
    res.json({ settings: fallbackStore.settings });
  }
});

// Public: profit screenshots for landing page (no auth)
const ProfitScreenshot = require('./models/ProfitScreenshot');
app.get('/api/screenshots', async (req, res) => {
  try {
    if (!fallbackStore.isDbConnected()) {
      return res.json({ screenshots: [] });
    }
    const screenshots = await ProfitScreenshot.find({ isActive: true })
      .select('title description imageData profit trader platform order')
      .sort({ order: 1, createdAt: -1 })
      .limit(20);
    res.json({ screenshots });
  } catch (err) {
    res.json({ screenshots: [] });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString(), env: process.env.NODE_ENV || 'development' });
});

// 404 handler for unknown API routes
app.all('/api/*', (req, res) => {
  res.status(404).json({ error: `Route ${req.method} ${req.originalUrl} introuvable.`, code: 'NOT_FOUND' });
});

// Dynamic SEO endpoints (robots.txt + sitemap.xml) & Brand Icons / PWA Manifest
const SeoService = require('./services/SeoService');

function parseImageDataUri(raw) {
  const m = String(raw || '').trim().match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/s);
  if (!m) return null;
  try {
    return { mime: m[1], buffer: Buffer.from(m[2], 'base64') };
  } catch (_) {
    return null;
  }
}

async function sendBrandImage(res, preferFavicon = false) {
  const fallbackStore = require('./services/RuntimeFallbackStore');
  const settings = await fallbackStore.getSettings().catch(() => ({}));
  const src = preferFavicon
    ? String(settings?.faviconUrl || settings?.logoUrl || '').trim()
    : String(settings?.logoUrl || settings?.faviconUrl || '').trim();

  if (src) {
    const parsed = parseImageDataUri(src);
    if (parsed && parsed.buffer.length > 0) {
      res.setHeader('Content-Type', parsed.mime);
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.send(parsed.buffer);
    }
    if (/^https?:\/\//i.test(src)) {
      return res.redirect(302, src);
    }
    if (src.startsWith('/')) {
      const localCandidate = path.resolve(__dirname, '../../client/dist', src.replace(/^\/+/, ''));
      if (fs.existsSync(localCandidate)) {
        res.setHeader('Cache-Control', 'public, max-age=300');
        return res.sendFile(localCandidate);
      }
    }
  }

  const fallbackDist = path.resolve(__dirname, '../../client/dist/icons/icon-512.png');
  const fallbackPub = path.resolve(__dirname, '../../client/public/icons/icon-512.png');
  const file = fs.existsSync(fallbackDist) ? fallbackDist : fallbackPub;
  if (fs.existsSync(file)) {
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.sendFile(file);
  }
  return res.status(404).end();
}

app.get(['/api/brand/logo', '/pwa-icon.png'], async (req, res) => {
  try { await sendBrandImage(res, false); } catch { res.status(404).end(); }
});

app.get(['/api/brand/favicon', '/favicon.ico'], async (req, res) => {
  try { await sendBrandImage(res, true); } catch { res.status(404).end(); }
});

app.get('/manifest.json', async (req, res) => {
  try {
    const fallbackStore = require('./services/RuntimeFallbackStore');
    const settings = await fallbackStore.getSettings().catch(() => ({}));
    const pName = String(settings?.platformName || 'RoyalBot').trim();
    const logoRaw = String(settings?.logoUrl || settings?.faviconUrl || '').trim();
    const parsed = parseImageDataUri(logoRaw);
    const iconType = parsed?.mime || 'image/png';
    const ver = settings?.updatedAt ? new Date(settings.updatedAt).getTime() : 1;
    const iconUrl = `/api/brand/logo?v=${ver}`;

    const manifest = {
      name: `${pName} - Robots de Trading`,
      short_name: pName,
      description: settings?.tagline || 'Plateforme de robots de trading automatisés Deriv, MT4/MT5 Forex, Binance & Bybit',
      start_url: '/dashboard',
      scope: '/',
      display: 'standalone',
      orientation: 'portrait-primary',
      background_color: '#07091B',
      theme_color: settings?.primaryColor || '#7c3aed',
      categories: ['finance', 'trading', 'productivity'],
      lang: 'fr',
      icons: [
        { src: iconUrl, sizes: '192x192', type: iconType, purpose: 'any' },
        { src: iconUrl, sizes: '512x512', type: iconType, purpose: 'any' },
        { src: iconUrl, sizes: '512x512', type: iconType, purpose: 'maskable' },
      ],
      shortcuts: [
        { name: 'Dashboard', short_name: 'Dashboard', url: '/dashboard', icons: [{ src: iconUrl, sizes: '192x192', type: iconType }] },
        { name: 'Deriv SmartTrader', short_name: 'Deriv', url: '/dashboard/deriv', icons: [{ src: iconUrl, sizes: '192x192', type: iconType }] },
        { name: 'Marketplace Robots', short_name: 'Marketplace', url: '/dashboard/shop', icons: [{ src: iconUrl, sizes: '192x192', type: iconType }] },
      ],
    };
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    res.send(JSON.stringify(manifest, null, 2));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/robots.txt', (req, res) => {
  const siteUrl = SeoService.resolveSiteUrl(req);
  res.type('text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(SeoService.buildRobotsTxt(siteUrl));
});

app.get('/sitemap.xml', async (req, res) => {
  try {
    const siteUrl = SeoService.resolveSiteUrl(req);
    const xml = await SeoService.buildSitemapXml(siteUrl);
    res.type('application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=1800');
    res.send(xml);
  } catch (err) {
    res.status(500).type('text/plain').send('Failed to generate sitemap');
  }
});

// Serve frontend static build if client/dist exists (cPanel / Monolith deployment)
const clientDist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist, {
    index: false,
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      }
    },
  }));
  app.get('*', async (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/ws')) return next();
    // Ne jamais renvoyer index.html pour un fichier JS/CSS/asset manquant (évite l'erreur MIME/module après un rebuild)
    if (req.path.startsWith('/assets/') || /\.(?:js|mjs|css|map|png|jpg|jpeg|svg|webp|ico|woff2?)$/i.test(req.path)) {
      return res.status(404).type('text/plain').send('Asset not found');
    }
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const indexPath = path.join(clientDist, 'index.html');
    try {
      const rawHtml = await fs.promises.readFile(indexPath, 'utf8');
      const siteUrl = SeoService.resolveSiteUrl(req);
      const meta = await SeoService.resolveRouteMeta(req.path, siteUrl);
      const hydratedHtml = SeoService.injectHtmlMeta(rawHtml, meta);
      res.type('text/html; charset=utf-8').send(hydratedHtml);
    } catch {
      res.sendFile(indexPath);
    }
  });
}

// Global error handler (must be AFTER all routes)
app.use(errorHandler);
setupProcessErrorHandlers();

// WebSocket connections
wss.on('connection', async (ws, req) => {
  try {
    const user = await authenticateWS(req);
    if (!user) {
      ws.close(1008, 'Unauthorized');
      return;
    }
    ws.userId = user._id.toString();
    ws.userRole = user.role || 'user';
    ws.isAlive = true;

    presenceService.markWsConnected(user, req);
    ws.on('close', () => {
      presenceService.markWsDisconnected(ws.userId);
    });
    ws.on('pong', () => {
      ws.isAlive = true;
      presenceService.recordActivity(user, { isHeartbeat: true }).catch(() => {});
    });
    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data);
        handleWSMessage(ws, msg, user);
      } catch (e) {
        ws.send(JSON.stringify({ error: 'Invalid message format' }));
      }
    });

    ws.send(JSON.stringify({ type: 'connected', message: 'WebSocket connected' }));
  } catch (err) {
    ws.close(1008, 'Authentication failed');
  }
});

// Heartbeat
const interval = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.isAlive) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });
}, 30000);

wss.on('close', () => clearInterval(interval));

function handleWSMessage(ws, msg, user) {
  switch (msg.type) {
    case 'subscribe_trades':
      ws.subscribedToTrades = true;
      break;
    case 'subscribe_ticks':
      ws.subscribedToTicks = true;
      ws.symbol = msg.symbol;
      break;
    case 'subscribe_group':
      if (!ws.subscribedGroups) ws.subscribedGroups = [];
      if (msg.groupId && !ws.subscribedGroups.includes(msg.groupId)) {
        ws.subscribedGroups.push(msg.groupId);
      }
      break;
    case 'unsubscribe_group':
      if (ws.subscribedGroups) {
        ws.subscribedGroups = ws.subscribedGroups.filter(g => g !== msg.groupId);
      }
      break;
    default:
      ws.send(JSON.stringify({ error: 'Unknown message type' }));
  }
}

// Broadcast to specific user
function broadcastToUser(userId, data) {
  wss.clients.forEach((client) => {
    if (client.userId === userId && client.readyState === 1) {
      client.send(JSON.stringify(data));
    }
  });
}

// Broadcast to all admins
function broadcastToAdmins(data) {
  wss.clients.forEach((client) => {
    if ((client.userRole === 'admin' || client.userRole === 'super_admin') && client.readyState === 1) {
      client.send(JSON.stringify(data));
    }
  });
}

// Make broadcast available globally
global.broadcastToUser = broadcastToUser;
global.broadcastToAdmins = broadcastToAdmins;
global.wss = wss;

// Connect to MongoDB and start server
const PORT = process.env.PORT || 5000;
const DEFAULT_ATLAS_URI = 'mongodb+srv://valdeslando15_db_user:MTT3SBR7R6QmWQCY@cluster0.1hr6fwe.mongodb.net/RoyalBot?retryWrites=true&w=majority&appName=Cluster0';
const MONGO_URI =
  process.env.MONGODB_URI ||
  process.env.MONGO_URI ||
  process.env.MONGO_URL ||
  process.env.DATABASE_URL ||
  DEFAULT_ATLAS_URI;

mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 6000 })
  .then(async () => {
    mongoose.set('bufferCommands', true);
    console.log('✅ MongoDB connected');

    // Auto-seed Super Admin account & Deriv App ID so admin can always log in on production
    try {
      const User = require('./models/User');
      const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@royalbot.pro').toLowerCase().trim();
      const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'RoyalBot@2026';

      let adminUser = await User.findOne({ email: adminEmail });
      if (!adminUser) {
        adminUser = await User.create({
          firstName: 'Super',
          lastName: 'Admin',
          email: adminEmail,
          password: adminPassword,
          role: 'super_admin',
          isVerified: true,
          isActive: true,
          referralCode: 'ADMINRB26',
          subscription: {
            plan: 'institutional',
            billingCycle: 'lifetime',
            startDate: new Date(),
            isActive: true,
          },
        });
        console.log(`✅ Super Admin initialisé : ${adminEmail}`);
      } else if (adminUser.role !== 'super_admin') {
        adminUser.role = 'super_admin';
        adminUser.isActive = true;
        adminUser.isVerified = true;
        await adminUser.save();
      }

      // Seed & Update Owner Account: valdeslando15@gmail.com with unconditional lifetime access
      const ownerEmail = 'valdeslando15@gmail.com';
      let ownerUser = await User.findOne({ email: ownerEmail });
      if (!ownerUser) {
        ownerUser = await User.create({
          firstName: 'Valdes',
          lastName: 'Dev',
          email: ownerEmail,
          password: process.env.OWNER_PASSWORD || 'RoyalBot@2026',
          role: 'super_admin',
          isVerified: true,
          isActive: true,
          referralCode: 'VALDES26',
          subscription: {
            plan: 'institutional',
            billingCycle: 'lifetime',
            startDate: new Date('2020-01-01'),
            endDate: new Date('2099-12-31'),
            isActive: true,
          },
        });
        console.log(`✅ Propriétaire initialisé avec accès à vie inconditionnel : ${ownerEmail}`);
      } else {
        ownerUser.role = 'super_admin';
        ownerUser.isActive = true;
        ownerUser.isVerified = true;
        if (!ownerUser.subscription) ownerUser.subscription = {};
        ownerUser.subscription.plan = 'institutional';
        ownerUser.subscription.billingCycle = 'lifetime';
        ownerUser.subscription.isActive = true;
        ownerUser.subscription.endDate = new Date('2099-12-31');
        await ownerUser.save();
        console.log(`✅ Propriétaire synchronisé avec accès super_admin à vie : ${ownerEmail}`);
      }

      // Ensure PlatformSettings has the configured Deriv App ID (34HkkJSIK047dAEWEgXML)
      let settings = await PlatformSettings.findOne({ key: 'main' });
      if (!settings) {
        settings = await PlatformSettings.create({
          key: 'main',
          derivAppId: process.env.DERIV_APP_ID || '34HkkJSIK047dAEWEgXML',
          derivWsUrl: process.env.DERIV_WS_URL || 'wss://ws.derivws.com/websockets/v3',
        });
      } else if (!settings.derivAppId || settings.derivAppId === '1089') {
        settings.derivAppId = process.env.DERIV_APP_ID || '34HkkJSIK047dAEWEgXML';
        await settings.save();
        console.log(`✅ Deriv App ID configuré : ${settings.derivAppId}`);
      }
    } catch (e) {
      console.warn('⚠️  Admin/Settings auto-seed notice:', e.message);
    }

    // Initialize subscription plans cache + cron
    try {
      const planCache = require('./services/planCache');
      const subService = require('./services/subscriptionService');
      await planCache.init();
      console.log(`✅ Plan cache loaded (${planCache.getAllPlans().length} plans)`);
      subService.startCron();
      console.log('✅ Subscription cron jobs started');
    } catch (e) {
      console.warn('⚠️  Plan cache init error:', e.message);
    }

    // ── Binance & Bybit: catalogue dynamique + reprise des sessions robots + user data streams ──
    try {
      await cryptoCatalog.init();
      await robotEngine.resumeAll();
      const BinanceAccount = require('./models/BinanceAccount');
      const liveAccs = await BinanceAccount.find({ status: 'active' });
      for (const a of liveAccs) {
        if (a.permissions?.spot) binanceUserStream.start(a._id, 'spot').catch(() => {});
        if (a.permissions?.futures) binanceUserStream.start(a._id, 'futures').catch(() => {});
      }
      if (liveAccs.length) console.log(`✅ Binance: ${liveAccs.length} compte(s) actifs, streams démarrés`);
    } catch (e) {
      console.warn('⚠️  Binance init error (non-critical):', e.message);
    }

    // ── Deriv: reprise des sessions robots + seed bots de base ──
    try {
      await derivEngine.resumeAll();
      const DerivBot = require('./models/DerivBot');
      const count = await DerivBot.countDocuments();
      if (count === 0) {
        await DerivBot.insertMany([
          {
            name: 'Digit Over 2 Sniper',
            slug: 'digit-over-2-sniper',
            tier: 'all',
            contractType: 'DIGITOVER',
            symbols: ['R_100', 'R_75', 'R_50', 'R_25', 'R_10'],
            strategyType: 'digit_analyzer',
            description: 'Sniper algorithmique 1-tick basé sur l\'épuisement statistique des petits chiffres (rebond Mean Reversion) et le momentum haussier.',
            defaultSettings: { initialStake: 1, maxStake: 30, stopLoss: 20, takeProfit: 50, duration: 1, durationUnit: 't', barrier: '2', martingaleEnabled: false, martingaleMultiplier: 1, maxMartingaleSteps: 1 },
            winRate: '78-84%',
            badge: 'Sniper 1-Tick Rentable',
            order: 1,
          },
          {
            name: 'Digit Differ Hunter',
            slug: 'digit-differ-hunter',
            tier: 'all',
            contractType: 'DIGITDIFF',
            symbols: ['R_100', 'R_50', '1HZ100V'],
            strategyType: 'digit_analyzer',
            description: 'Analyse statistique des 30 derniers ticks pour déterminer le chiffre froid le moins représenté et parier sur sa différence.',
            defaultSettings: { initialStake: 2, maxStake: 50, stopLoss: 30, takeProfit: 60, duration: 1, durationUnit: 't', barrier: '5', martingaleEnabled: false, martingaleMultiplier: 1, maxMartingaleSteps: 1 },
            winRate: '95-99%',
            badge: 'Ultra Haute Précision',
            order: 2,
          },
          {
            name: 'Even / Odd Quantum Flow',
            slug: 'even-odd-quantum-flow',
            tier: 'deriv-pro',
            contractType: 'DIGITEVEN',
            symbols: ['R_25', 'R_50', 'R_75'],
            strategyType: 'even_odd_pattern',
            description: 'Détection d\'anomalies et séries consécutives de parité pour sniper le rebond inverse en 1 tick.',
            defaultSettings: { initialStake: 1, maxStake: 40, stopLoss: 25, takeProfit: 50, duration: 1, durationUnit: 't', martingaleEnabled: false, martingaleMultiplier: 1, maxMartingaleSteps: 1 },
            winRate: '72-76%',
            badge: 'Flux Quantique',
            order: 3,
          },
          {
            name: 'Volatility 75 Rise/Fall AI',
            slug: 'v75-rise-fall-ai',
            tier: 'all',
            contractType: 'CALL',
            symbols: ['R_75', 'R_100'],
            strategyType: 'trend_following',
            description: 'Suivi de tendance momentum par alignement EMA(5)/EMA(13) et confirmation RSI(7) sur 5 ticks.',
            defaultSettings: { initialStake: 1, maxStake: 35, stopLoss: 20, takeProfit: 45, duration: 5, durationUnit: 't', martingaleEnabled: false, martingaleMultiplier: 1, maxMartingaleSteps: 1 },
            winRate: '72-78%',
            badge: 'Momentum IA',
            order: 4,
          },
          {
            name: 'Boom & Crash Spiker',
            slug: 'boom-crash-spiker',
            tier: 'deriv-pro',
            contractType: 'PUT',
            symbols: ['BOOM1000', 'CRASH1000'],
            strategyType: 'tick_volatility',
            description: 'Chasseur de pics de volatilité et rebonds post-spike sur Boom 1000 et Crash 1000.',
            defaultSettings: { initialStake: 2, maxStake: 50, stopLoss: 30, takeProfit: 70, duration: 5, durationUnit: 't', martingaleEnabled: false, martingaleMultiplier: 1, maxMartingaleSteps: 1 },
            winRate: '75-80%',
            badge: 'Spike Hunter',
            order: 5,
          },
          {
            name: 'Unicorn Only Up Down BinaryBot VH 031126',
            slug: 'unicorn-only-up-down-binarybot-vh-031126-8514',
            tier: 'all',
            contractType: 'RUNLOW',
            symbols: ['R_100'],
            strategyType: 'runs_momentum',
            description: 'Robot officiel Deriv importé depuis Unicorn Only Up-Down BinaryBot VH_031126.xml (RUNLOW - Only Downs sur Volatility 100).',
            defaultSettings: {
              initialStake: 0.35,
              maxStake: 8.75,
              stopLoss: 20,
              takeProfit: 10,
              duration: 2,
              durationUnit: 't',
              martingaleEnabled: true,
              martingaleMultiplier: 1.45,
              maxMartingaleSteps: 12,
              martiStart: 3,
              martiFactor: 0.45,
              virtualHook: {
                enabled: true,
                trigger: 3,
                startWhen: 'loss',
                stake: 0.5,
              },
              cooldownSeconds: 2,
            },
            winRate: '80-86%',
            badge: 'Runs / Only Downs',
            order: 6,
          },
        ]);
        console.log('✅ Deriv: 6 robots de trading par défaut initialisés');
      }

      // Assurer la présence et le marquage isSystem=true des 10 robots système intégrés (sans écraser les robots importés)
      const systemBotsList = fallbackStore.derivBots.filter(b => b.isSystem || b.order <= 10);
      const upgradedSlugs = new Set([
        'digit-over-2-sniper',
        'digit-differ-hunter',
        'even-odd-quantum-flow',
        'boom-crash-spiker',
        'unicorn-only-up-down-binarybot-vh-031126-8514',
        'wealth-under-8-dual-barrier-pro',
        'apex-over-1-split-sniper',
        'quantum-differ-entropy-vh',
        'synthetic-momentum-alpha-1s',
      ]);
      for (const sysBot of systemBotsList) {
        const { _id, isSystem, ...botFields } = sysBot;
        const setFields = { isSystem: true };
        if (upgradedSlugs.has(sysBot.slug)) {
          setFields.contractType = botFields.contractType;
          setFields.strategyType = botFields.strategyType;
          setFields.symbols = botFields.symbols;
          setFields.defaultSettings = botFields.defaultSettings;
          setFields.parsedLogic = botFields.parsedLogic;
          setFields.description = botFields.description;
          setFields.badge = botFields.badge;
          setFields.winRate = botFields.winRate;
        }
        await DerivBot.findOneAndUpdate(
          { slug: sysBot.slug },
          {
            $setOnInsert: { ...botFields },
            $set: setFields,
          },
          { upsert: true, new: true }
        ).catch((err) => {
          console.warn(`⚠️ DerivBot upsert [${sysBot.slug}]:`, err.message);
        });
      }
    } catch (e) {
      console.warn('⚠️  Deriv init error (non-critical):', e.message);
    }

    // Supprimer les anciens robots MT5 de démo pré-enregistrés afin que seuls les robots publiés par l'Admin/Vendeurs apparaissent
    try {
      const Bot = require('./models/Bot');
      await Bot.deleteMany({
        slug: {
          $in: [
            'unicorn-only-up-down-binarybot-vh',
            'gold-scalper-pro-ea',
            'eur-usd-quantum-sniper-ea',
            'us30-nasdaq-trend-surfer',
            'crypto-momentum-breakout-ea',
          ],
        },
      }).catch(() => {});
    } catch (_) {}

    copyTradingEngine.start();
    forexRobotEngine.start();
    forexScanner.start().catch(err => console.error('Forex scanner start failed:', err.message));
  })
  .catch((err) => {
    mongoose.set('bufferCommands', false);
    console.error('❌ MongoDB connection error:', err.message);
    console.warn('⚡ RuntimeFallbackStore in-memory mode activated (zero downtime for Auth & Deriv)');
  });

const isManagedNodeHost = Boolean(
  process.env.PASSENGER_BASE_URI ||
  process.env.LSWS_CHILDREN ||
  typeof PhusionPassenger !== 'undefined'
);

if (isManagedNodeHost) {
  server.listen(PORT, () => {
    console.log(`🚀 Server running on managed Node host (port ${PORT})`);
  });
} else {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Server running on port ${PORT}`);
  });
}

module.exports = { app, server, wss };
