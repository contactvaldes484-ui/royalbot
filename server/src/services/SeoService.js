const mongoose = require('mongoose');
const Bot = require('../models/Bot');
const MasterAccount = require('../models/MasterAccount');
const VendorProfile = require('../models/VendorProfile');

const DEFAULT_SITE_URL = 'https://royal-bot.online';
const SITE_NAME = 'RoyalBot';

const STATIC_ROUTES = [
  { path: '/', changefreq: 'daily', priority: '1.0' },
  { path: '/shop', changefreq: 'daily', priority: '0.9' },
  { path: '/copy-trading', changefreq: 'daily', priority: '0.9' },
  { path: '/pricing', changefreq: 'weekly', priority: '0.8' },
  { path: '/markets', changefreq: 'daily', priority: '0.8' },
  { path: '/backtest', changefreq: 'weekly', priority: '0.7' },
  { path: '/blog', changefreq: 'weekly', priority: '0.8' },
  { path: '/faq', changefreq: 'monthly', priority: '0.7' },
  { path: '/contact', changefreq: 'monthly', priority: '0.6' },
];

const ROUTE_META_MAP = {
  '/': {
    title: 'RoyalBot - Robots de Trading Automatisés Deriv, MT4/MT5 Forex, Binance & Bybit',
    description: 'RoyalBot : plateforme de robots de trading automatisés multi-brokers (Deriv, MT4/MT5 Forex, Binance, Bybit). Marketplace de robots, Bot Builder visuel, Copy Trading et signaux en direct.',
  },
  '/shop': {
    title: 'Marketplace Robot Forex & Trading | RoyalBot',
    description: 'Découvrez, testez et téléchargez les meilleurs robots de trading MT4/MT5 Forex, Deriv et Crypto publiés par nos experts sur RoyalBot.',
  },
  '/copy-trading': {
    title: 'Copy Trading IA - Copiez les Meilleurs Robots & Traders | RoyalBot',
    description: 'Copiez automatiquement les stratégies rentables de traders vérifiés et de robots de trading IA sur RoyalBot.',
  },
  '/pricing': {
    title: 'Tarifs & Abonnements Robots Trading | RoyalBot',
    description: 'Comparez nos plans et abonnements pour accéder aux robots de trading Deriv, MT4/MT5 Forex, Binance et Bybit.',
  },
  '/markets': {
    title: 'Marchés & Prix Crypto en Direct | RoyalBot',
    description: 'Suivez les cours et opportunités de trading automatisé sur Bitcoin, Ethereum, Forex et indices synthétiques Deriv.',
  },
  '/backtest': {
    title: 'Backtest Robot Trading Gratuit en Mode Démo | RoyalBot',
    description: 'Testez nos stratégies et robots de trading sur données historiques et simulées en mode démo gratuit avant de passer en réel.',
  },
  '/blog': {
    title: 'Blog Trading Automatisé, Guides & Stratégies | RoyalBot',
    description: 'Guides pratiques, stratégies de scalping MT4/MT5, tutoriels Deriv SmartTrader, Binance et Bybit Testnet.',
  },
  '/faq': {
    title: 'FAQ - Questions Fréquentes | RoyalBot',
    description: 'Questions fréquentes sur RoyalBot : fonctionnement des robots de trading, sécurité des clés API, tarifs et support multi-brokers.',
  },
  '/contact': {
    title: 'Contact & Support | RoyalBot',
    description: 'Contactez l’équipe RoyalBot pour toute question sur nos robots de trading automatisés, abonnements ou partenariats.',
  },
};

function resolveSiteUrl(req) {
  const envUrl = String(process.env.SITE_URL || '').trim().replace(/\/+$/, '');
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl;
  }
  if (req && typeof req.get === 'function') {
    const forwardedHost = String(req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
    const cleanHost = forwardedHost.replace(/[^a-zA-Z0-9.:-]/g, '');
    if (cleanHost && !cleanHost.startsWith('localhost') && !cleanHost.startsWith('127.0.0.1')) {
      const protoHeader = String(req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim();
      const proto = protoHeader === 'http' ? 'http' : 'https';
      return `${proto}://${cleanHost}`;
    }
  }
  return DEFAULT_SITE_URL;
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtmlAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildRobotsTxt(siteUrl) {
  const base = (siteUrl || DEFAULT_SITE_URL).replace(/\/+$/, '');
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /dashboard',
    'Disallow: /admin',
    'Disallow: /api',
    'Disallow: /ws',
    'Disallow: /deriv/callback',
    '',
    `Sitemap: ${base}/sitemap.xml`,
    '',
  ].join('\n');
}

async function buildSitemapXml(siteUrl) {
  const base = (siteUrl || DEFAULT_SITE_URL).replace(/\/+$/, '');
  const urls = new Map();

  const addUrl = (locPath, { lastmod, changefreq = 'weekly', priority = '0.7' } = {}) => {
    const normalized = locPath === '/' ? '' : (locPath.startsWith('/') ? locPath : `/${locPath}`);
    const fullLoc = `${base}${normalized || '/'}`;
    if (!urls.has(fullLoc)) {
      urls.set(fullLoc, { loc: fullLoc, lastmod, changefreq, priority });
    }
  };

  for (const r of STATIC_ROUTES) {
    addUrl(r.path, { changefreq: r.changefreq, priority: r.priority });
  }

  if (mongoose.connection.readyState === 1) {
    try {
      const bots = await Bot.find({
        isActive: true,
        $or: [{ listingStatus: 'approved' }, { listingStatus: { $exists: false } }],
      })
        .select('slug updatedAt')
        .sort({ order: 1, createdAt: -1 })
        .limit(500)
        .lean();

      for (const bot of bots) {
        if (bot?.slug) {
          addUrl(`/shop/robots/${encodeURIComponent(bot.slug)}`, {
            lastmod: bot.updatedAt ? new Date(bot.updatedAt).toISOString().split('T')[0] : undefined,
            changefreq: 'weekly',
            priority: '0.8',
          });
        }
      }
    } catch {
      // Ignore DB lookup errors so static sitemap entries still render
    }

    try {
      const masters = await MasterAccount.find({ status: 'approved', isVisible: true })
        .select('slug updatedAt')
        .limit(200)
        .lean();
      for (const m of masters) {
        if (m?.slug) {
          addUrl(`/copy-trading/${encodeURIComponent(m.slug)}`, {
            lastmod: m.updatedAt ? new Date(m.updatedAt).toISOString().split('T')[0] : undefined,
            changefreq: 'daily',
            priority: '0.7',
          });
        }
      }
    } catch {
      // Ignore DB lookup errors
    }

    try {
      const vendors = await VendorProfile.find({ status: 'approved' })
        .select('slug user updatedAt')
        .limit(200)
        .lean();
      for (const v of vendors) {
        const key = v?.slug || v?.user;
        if (key) {
          addUrl(`/shop/vendors/${encodeURIComponent(String(key))}`, {
            lastmod: v.updatedAt ? new Date(v.updatedAt).toISOString().split('T')[0] : undefined,
            changefreq: 'weekly',
            priority: '0.6',
          });
        }
      }
    } catch {
      // Ignore DB lookup errors
    }
  }

  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ];
  for (const item of urls.values()) {
    lines.push('  <url>');
    lines.push(`    <loc>${escapeXml(item.loc)}</loc>`);
    if (item.lastmod) lines.push(`    <lastmod>${escapeXml(item.lastmod)}</lastmod>`);
    lines.push(`    <changefreq>${escapeXml(item.changefreq)}</changefreq>`);
    lines.push(`    <priority>${escapeXml(item.priority)}</priority>`);
    lines.push('  </url>');
  }
  lines.push('</urlset>');
  return lines.join('\n');
}

async function resolveRouteMeta(reqPath, siteUrl) {
  const base = (siteUrl || DEFAULT_SITE_URL).replace(/\/+$/, '');
  const cleanPath = (reqPath || '/').split('?')[0].replace(/\/+$/, '') || '/';
  const isPrivate = cleanPath.startsWith('/dashboard') || cleanPath.startsWith('/admin') || cleanPath.startsWith('/deriv/callback');

  let settings = {};
  try {
    const fallbackStore = require('./RuntimeFallbackStore');
    settings = (await fallbackStore.getSettings()) || {};
  } catch (_) {}

  let meta = ROUTE_META_MAP[cleanPath] ? { ...ROUTE_META_MAP[cleanPath] } : null;
  if (cleanPath === '/' && settings) {
    if (settings.metaTitle && String(settings.metaTitle).trim()) {
      meta.title = String(settings.metaTitle).trim();
    }
    if (settings.metaDescription && String(settings.metaDescription).trim()) {
      meta.description = String(settings.metaDescription).trim();
    }
  }
  let image = `${base}/api/brand/logo`;

  if (!meta && mongoose.connection.readyState === 1) {
    const shopMatch = cleanPath.match(/^\/shop\/robots\/([^/]+)$/);
    const legacyRobotMatch = cleanPath.match(/^\/robots\/([^/]+)$/);
    const robotSlug = shopMatch?.[1] || legacyRobotMatch?.[1];
    if (robotSlug) {
      try {
        const bot = await Bot.findOne({ slug: decodeURIComponent(robotSlug), isActive: true })
          .select('name description image tier')
          .lean();
        if (bot) {
          meta = {
            title: `${bot.name} - Robot de Trading | ${SITE_NAME}`,
            description: (bot.description || `${bot.name} : robot de trading automatisé disponible sur la marketplace RoyalBot.`).slice(0, 160),
          };
          if (bot.image && /^https?:\/\//i.test(bot.image)) {
            image = bot.image;
          }
        }
      } catch {
        // Fallback to default meta
      }
    }

    const copyMatch = cleanPath.match(/^\/copy-trading\/([^/]+)$/);
    if (!meta && copyMatch?.[1]) {
      try {
        const master = await MasterAccount.findOne({ slug: decodeURIComponent(copyMatch[1]), status: 'approved' })
          .select('displayName bio avatar')
          .lean();
        if (master) {
          meta = {
            title: `${master.displayName} - Copy Trading IA | ${SITE_NAME}`,
            description: (master.bio || `Copiez automatiquement les performances de ${master.displayName} sur RoyalBot.`).slice(0, 160),
          };
          if (master.avatar && /^https?:\/\//i.test(master.avatar)) {
            image = master.avatar;
          }
        }
      } catch {
        // Fallback to default meta
      }
    }
  }

  const resolved = meta || ROUTE_META_MAP['/'];
  const canonicalPath = cleanPath === '/' ? '/' : cleanPath;

  return {
    title: resolved.title,
    description: resolved.description,
    keywords: String(settings?.metaKeywords || '').trim(),
    canonical: `${base}${canonicalPath}`,
    image,
    googleSiteVerification: String(settings?.googleSiteVerification || '').trim(),
    bingSiteVerification: String(settings?.bingSiteVerification || '').trim(),
    robots: isPrivate
      ? 'noindex, nofollow'
      : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
  };
}

function injectHtmlMeta(html, meta) {
  if (!html || !meta) return html;
  const safeTitle = escapeHtmlAttr(meta.title);
  const safeDesc = escapeHtmlAttr(meta.description);
  const safeCanonical = escapeHtmlAttr(meta.canonical);
  const safeImage = escapeHtmlAttr(meta.image);
  const safeRobots = escapeHtmlAttr(meta.robots);

  let out = html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`)
    .replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i, `<meta name="description" content="${safeDesc}" />`)
    .replace(/<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i, `<meta name="robots" content="${safeRobots}" />`)
    .replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i, `<link rel="canonical" href="${safeCanonical}" />`)
    .replace(/<link\s+rel="alternate"\s+hreflang="fr"\s+href="[^"]*"\s*\/?>/i, `<link rel="alternate" hreflang="fr" href="${safeCanonical}" />`)
    .replace(/<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:title" content="${safeTitle}" />`)
    .replace(/<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:description" content="${safeDesc}" />`)
    .replace(/<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:url" content="${safeCanonical}" />`)
    .replace(/<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:image" content="${safeImage}" />`)
    .replace(/<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:title" content="${safeTitle}" />`)
    .replace(/<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:description" content="${safeDesc}" />`)
    .replace(/<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:image" content="${safeImage}" />`);

  if (meta.keywords) {
    out = out.replace(/<meta\s+name="keywords"\s+content="[^"]*"\s*\/?>/i, `<meta name="keywords" content="${escapeHtmlAttr(meta.keywords)}" />`);
  }

  const verificationTags = [];
  if (meta.googleSiteVerification) {
    // Support pasting either the raw token OR the full <meta name="google-site-verification" content="..."> snippet
    const gMatch = meta.googleSiteVerification.match(/content=["']([^"']+)["']/i);
    const gCode = gMatch ? gMatch[1] : meta.googleSiteVerification;
    verificationTags.push(`    <meta name="google-site-verification" content="${escapeHtmlAttr(gCode)}" />`);
  }
  if (meta.bingSiteVerification) {
    const bMatch = meta.bingSiteVerification.match(/content=["']([^"']+)["']/i);
    const bCode = bMatch ? bMatch[1] : meta.bingSiteVerification;
    verificationTags.push(`    <meta name="msvalidate.01" content="${escapeHtmlAttr(bCode)}" />`);
  }
  if (verificationTags.length > 0) {
    out = out.replace(/<\/head>/i, `${verificationTags.join('\n')}\n  </head>`);
  }

  return out;
}

module.exports = {
  DEFAULT_SITE_URL,
  resolveSiteUrl,
  buildRobotsTxt,
  buildSitemapXml,
  resolveRouteMeta,
  injectHtmlMeta,
};
