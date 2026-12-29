const express = require('express');
const User = require('../models/User');
const Bot = require('../models/Bot');
const Trade = require('../models/Trade');
const Subscription = require('../models/Subscription');
const Withdrawal = require('../models/Withdrawal');
const BotSession = require('../models/BotSession');
const ProfitScreenshot = require('../models/ProfitScreenshot');
const PlatformSettings = require('../models/PlatformSettings');
const Order = require('../models/Order');
const SecurityLog = require('../models/SecurityLog');
const VendorProfile = require('../models/VendorProfile');
const { authenticate, requireAdmin } = require('../middleware/auth');

const router = express.Router();

// All admin routes require authentication + admin role
router.use(authenticate, requireAdmin);

// Platform stats
router.get('/stats', async (req, res) => {
  try {
    const totalUsers = await User.countDocuments();
    const activeUsers = await User.countDocuments({ isActive: true });
    const premiumUsers = await User.countDocuments({ 'subscription.plan': { $in: ['premium', 'vip'] } });
    const totalTrades = await Trade.countDocuments();
    const totalProfit = await Trade.aggregate([{ $group: { _id: null, total: { $sum: '$profit' } } }]);
    const totalRevenue = await Subscription.aggregate([{ $match: { isActive: true } }, { $group: { _id: null, total: { $sum: '$amount' } } }]);
    const totalCommissions = await Withdrawal.aggregate([{ $match: { status: 'completed' } }, { $group: { _id: null, total: { $sum: '$commission' } } }]);
    const pendingWithdrawals = await Withdrawal.countDocuments({ status: 'pending' });
    const activeSessions = await BotSession.countDocuments({ status: 'running' });

    res.json({
      totalUsers,
      activeUsers,
      premiumUsers,
      totalTrades,
      totalProfit: totalProfit[0]?.total || 0,
      totalRevenue: totalRevenue[0]?.total || 0,
      totalCommissions: totalCommissions[0]?.total || 0,
      pendingWithdrawals,
      activeSessions
    });
  } catch (err) {
    if (!fallbackStore.isDbConnected()) {
      return res.json({
        totalUsers: fallbackStore.users.size,
        activeUsers: fallbackStore.users.size,
        premiumUsers: 1,
        totalTrades: 0,
        totalProfit: 0,
        totalRevenue: 0,
        totalCommissions: 0,
        pendingWithdrawals: 0,
        activeSessions: fallbackStore.derivSessions.size,
      });
    }
    res.status(500).json({ error: err.message });
  }
});

// ─── Vendor management ───────────────────────────────────────────────────────

// List vendors (users with vendor profile or earnings)
router.get('/vendors', async (req, res) => {
  try {
    const profiles = await VendorProfile.find().populate('user', 'firstName lastName email vendorEarnings vendorAvailable vendorPaidOut');
    res.json({ vendors: profiles });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Approve a vendor application
router.put('/vendors/:id/approve', async (req, res) => {
  try {
    const profile = await VendorProfile.findById(req.params.id);
    if (!profile) return res.status(404).json({ error: 'Vendor profile not found' });

    profile.status = 'approved';
    profile.rejectionReason = '';
    await profile.save();

    await User.findByIdAndUpdate(profile.user, {
      'vendor.isVendor': true,
      'vendor.profile': profile._id,
    });

    res.json({ profile });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Reject a vendor application
router.put('/vendors/:id/reject', async (req, res) => {
  try {
    const { reason } = req.body;
    const profile = await VendorProfile.findById(req.params.id);
    if (!profile) return res.status(404).json({ error: 'Vendor profile not found' });

    profile.status = 'rejected';
    profile.rejectionReason = reason || '';
    await profile.save();

    await User.findByIdAndUpdate(profile.user, {
      'vendor.isVendor': false,
    });

    res.json({ profile });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// List users
router.get('/users', async (req, res) => {
  try {
    const { page = 1, limit = 20, search, plan, status } = req.query;
    const query = {};
    if (search) query.$or = [
      { firstName: new RegExp(search, 'i') },
      { lastName: new RegExp(search, 'i') },
      { email: new RegExp(search, 'i') }
    ];
    if (plan) query['subscription.plan'] = plan;
    if (status === 'active') query.isActive = true;
    if (status === 'inactive') query.isActive = false;

    const users = await User.find(query)
      .select('-password -twoFactorSecret')
      .sort({ createdAt: -1 })
      .limit(parseInt(limit))
      .skip((parseInt(page) - 1) * parseInt(limit));

    const total = await User.countDocuments(query);

    res.json({ users, pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) } });
  } catch (err) {
    if (!fallbackStore.isDbConnected()) {
      const allUsers = Array.from(fallbackStore.users.values()).map(u => ({
        _id: u._id,
        firstName: u.firstName,
        lastName: u.lastName,
        email: u.email,
        role: u.role,
        isActive: u.isActive !== false,
        subscription: u.subscription,
        createdAt: u.createdAt,
      }));
      return res.json({ users: allUsers, pagination: { page: 1, limit: 100, total: allUsers.length, pages: 1 } });
    }
    res.status(500).json({ error: err.message });
  }
});

// Update user
router.put('/users/:id', async (req, res) => {
  try {
    const { isActive, role, subscription } = req.body;
    const updates = {};
    if (isActive !== undefined) updates.isActive = isActive;
    if (role) updates.role = role;
    if (subscription) updates.subscription = subscription;

    const user = await User.findByIdAndUpdate(req.params.id, updates, { new: true }).select('-password');
    res.json({ user });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Deactivate user subscription & immediately block/stop all their robots
router.post('/users/:id/deactivate-subscription', async (req, res) => {
  try {
    const userId = req.params.id;
    const now = new Date();
    const expiredDate = new Date(Date.now() - 1000);

    const user = await User.findByIdAndUpdate(
      userId,
      {
        $set: {
          'subscription.plan': 'free',
          'subscription.isActive': false,
          'subscription.endDate': now,
          'subscription.autoRenew': false,
        },
      },
      { new: true }
    ).select('-password');

    if (!user) {
      return res.status(404).json({ error: 'Utilisateur introuvable.' });
    }

    await Subscription.updateMany(
      { user: userId, isActive: true },
      { $set: { isActive: false, paymentStatus: 'cancelled', endDate: now } }
    ).catch(() => {});

    // Expirer également la période d'essai sur ses comptes Deriv pour que les robots soient bloqués jusqu'au nouveau paiement
    const DerivAccount = require('../models/DerivAccount');
    const DerivSession = require('../models/DerivSession');
    await DerivAccount.updateMany(
      { user: userId },
      { $set: { trialExpiresAt: expiredDate } }
    ).catch(() => {});

    const fallbackStore = require('../services/RuntimeFallbackStore');
    if (fallbackStore.derivAccounts instanceof Map) {
      for (const acc of fallbackStore.derivAccounts.values()) {
        if (String(acc.user) === String(userId)) {
          acc.trialExpiresAt = expiredDate;
        }
      }
    }

    // Arrêter immédiatement toutes les sessions de robots Deriv actives de cet utilisateur
    const derivEngine = require('../services/DerivRobotEngine');
    const activeSessions = await DerivSession.find({ user: userId, status: { $in: ['active', 'paused'] } }).catch(() => []);
    for (const s of activeSessions) {
      await derivEngine.stopSession(s._id, userId).catch(() => {});
    }
    await derivEngine.enforceAccessPolicies().catch(() => {});

    if (global.broadcastToUser) {
      global.broadcastToUser(String(userId), {
        type: 'deriv_trial_expired',
        message: 'Votre abonnement a été désactivé par l\'administrateur. Veuillez payer un nouvel abonnement pour débloquer vos robots.',
      });
    }

    res.json({
      success: true,
      user,
      stoppedSessions: activeSessions.length,
      message: 'Abonnement désactivé et robots bloqués immédiatement pour cet utilisateur.',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Reactivate / grant a user subscription from Admin Users tab
router.post('/users/:id/activate-subscription', async (req, res) => {
  try {
    const userId = req.params.id;
    const SubscriptionPlan = require('../models/SubscriptionPlan');
    let planSlug = req.body?.planSlug;
    if (!planSlug) {
      const firstActivePlan = await SubscriptionPlan.findOne({ isActive: true, isFree: { $ne: true } }).sort({ tier: 1, order: 1 }).lean().catch(() => null);
      planSlug = firstActivePlan?.slug || 'deriv-starter';
    }
    const days = Number(req.body?.days || 30);
    const now = new Date();
    const endDate = new Date(now.getTime() + days * 86400 * 1000);

    await Subscription.updateMany(
      { user: userId, isActive: true },
      { $set: { isActive: false, cancelledAt: now, cancelReason: 'Remplacé par réactivation admin' } }
    ).catch(() => {});

    const sub = await Subscription.create({
      user: userId,
      plan: planSlug,
      billingCycle: 'monthly',
      amount: 0,
      paymentMethod: 'admin_grant',
      paymentStatus: 'confirmed',
      isActive: true,
      startDate: now,
      endDate,
      grantedBy: req.user._id,
      adminNote: `Réactivé par l'administrateur (${days} jours)`,
    });

    const user = await User.findByIdAndUpdate(
      userId,
      {
        $set: {
          'subscription.plan': planSlug,
          'subscription.billingCycle': 'monthly',
          'subscription.startDate': now,
          'subscription.endDate': endDate,
          'subscription.isActive': true,
          'subscription.autoRenew': false,
        },
      },
      { new: true }
    ).select('-password');

    if (!user) return res.status(404).json({ error: 'Utilisateur introuvable.' });

    if (global.broadcastToUser) {
      global.broadcastToUser(String(userId), {
        type: 'deriv_plan_activated',
        plan: planSlug,
        message: `Votre abonnement (${planSlug}) a été activé par l'administrateur. Vos robots sont débloqués.`,
      });
    }

    res.json({
      success: true,
      user,
      subscription: sub,
      message: `Plan "${planSlug}" activé pour ${days} jours.`,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Manage bots
router.put('/bots/:id', async (req, res) => {
  try {
    const bot = await Bot.findByIdAndUpdate(req.params.id, req.body, { new: true });
    res.json({ bot });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get all withdrawals
router.get('/withdrawals', async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const query = {};
    if (status) query.status = status;

    const withdrawals = await Withdrawal.find(query)
      .populate('user', 'firstName lastName email')
      .sort({ createdAt: -1 })
      .limit(parseInt(limit))
      .skip((parseInt(page) - 1) * parseInt(limit));

    const total = await Withdrawal.countDocuments(query);
    res.json({ withdrawals, pagination: { page: parseInt(page), limit: parseInt(limit), total } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Process withdrawal
router.put('/withdrawals/:id', async (req, res) => {
  try {
    const { status, rejectionReason, transactionHash } = req.body;
    const withdrawal = await Withdrawal.findById(req.params.id);
    if (!withdrawal) return res.status(404).json({ error: 'Demande de retrait introuvable.' });

    const prevStatus = withdrawal.status;

    if (status) withdrawal.status = status;
    withdrawal.processedAt = new Date();
    if (rejectionReason) withdrawal.rejectionReason = rejectionReason;
    if (transactionHash) withdrawal.transactionHash = transactionHash;

    await withdrawal.save();

    // Sync vendor balances for marketplace payouts
    if (withdrawal.source === 'vendor') {
      if ((prevStatus === 'pending' || prevStatus === 'processing') && withdrawal.status === 'completed') {
        await User.findByIdAndUpdate(withdrawal.user, {
          $inc: { vendorPaidOut: withdrawal.amount }
        });
      }
      if ((prevStatus === 'pending' || prevStatus === 'processing') && withdrawal.status === 'rejected') {
        await User.findByIdAndUpdate(withdrawal.user, {
          $inc: { vendorAvailable: withdrawal.amount }
        });
      }
    }

    res.json({ withdrawal });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Send global notification
router.post('/notifications', async (req, res) => {
  try {
    const { title, message, type } = req.body;
    // Broadcast to all connected users
    if (global.wss) {
      global.wss.clients.forEach(client => {
        if (client.readyState === 1) {
          client.send(JSON.stringify({ type: 'notification', data: { title, message, notificationType: type } }));
        }
      });
    }
    res.json({ message: 'Notification sent to all connected users.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Revenue report
router.get('/revenue', async (req, res) => {
  try {
    const { period = '30d' } = req.query;
    const days = { '7d': 7, '30d': 30, '90d': 90, '1y': 365 }[period] || 30;
    const startDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const subscriptionRevenue = await Subscription.aggregate([
      { $match: { createdAt: { $gte: startDate } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, total: { $sum: '$amount' }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } }
    ]);

    const commissionRevenue = await Withdrawal.aggregate([
      { $match: { createdAt: { $gte: startDate }, status: 'completed' } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, total: { $sum: '$commission' }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } }
    ]);

    res.json({ subscriptionRevenue, commissionRevenue });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Subscription management ──────────────────────────────────────────────────

// List all subscriptions (with user info)
router.get('/subscriptions', async (req, res) => {
  try {
    const { page = 1, limit = 20, plan, status, method } = req.query;
    const query = {};
    if (plan) query.plan = plan;
    if (status === 'active') query.isActive = true;
    if (status === 'inactive') query.isActive = false;
    if (method) query.paymentMethod = method;

    const subscriptions = await Subscription.find(query)
      .populate('user', 'firstName lastName email')
      .sort({ createdAt: -1 })
      .limit(parseInt(limit))
      .skip((parseInt(page) - 1) * parseInt(limit));

    const total = await Subscription.countDocuments(query);
    res.json({ subscriptions, pagination: { page: parseInt(page), total, pages: Math.ceil(total / parseInt(limit)) } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Grant / update a subscription for a user (admin override)
router.post('/subscriptions/grant', async (req, res) => {
  try {
    const { userId, plan, durationDays = 30, adminNote } = req.body;
    if (!userId || !plan) return res.status(400).json({ error: 'userId and plan are required' });

    const endDate = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);

    // Deactivate previous active subscriptions
    await Subscription.updateMany({ user: userId, isActive: true }, { isActive: false, cancelledAt: new Date(), cancelReason: 'Replaced by admin' });

    const sub = await Subscription.create({
      user: userId, plan, endDate, isActive: true,
      paymentMethod: 'stripe', amount: 0,
      grantedByAdmin: true, adminNote: adminNote || 'Accordé par l\'administrateur',
    });

    // Also update user subscription field
    await User.findByIdAndUpdate(userId, {
      'subscription.plan': plan,
      'subscription.startDate': new Date(),
      'subscription.endDate': endDate,
      'subscription.isActive': true,
    });

    res.json({ subscription: sub });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Toggle subscription active/inactive
router.put('/subscriptions/:id/toggle', async (req, res) => {
  try {
    const sub = await Subscription.findById(req.params.id).populate('user', '_id');
    if (!sub) return res.status(404).json({ error: 'Subscription not found' });

    sub.isActive = !sub.isActive;
    if (!sub.isActive) { sub.cancelledAt = new Date(); sub.cancelReason = 'Désactivé par l\'administrateur'; }
    await sub.save();

    // Sync user subscription status
    await User.findByIdAndUpdate(sub.user._id, { 'subscription.isActive': sub.isActive });

    res.json({ subscription: sub });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Change subscription plan
router.put('/subscriptions/:id/plan', async (req, res) => {
  try {
    const { plan } = req.body;
    const planCache = require('../services/planCache');
    if (!planCache.getPlan(plan)) return res.status(400).json({ error: 'Invalid plan' });

    const sub = await Subscription.findByIdAndUpdate(req.params.id, { plan }, { new: true }).populate('user', '_id');
    if (!sub) return res.status(404).json({ error: 'Subscription not found' });

    await User.findByIdAndUpdate(sub.user._id, { 'subscription.plan': plan });
    res.json({ subscription: sub });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Confirm a pending crypto payment (USDT Tron / BinancePay)
router.put('/subscriptions/:id/confirm-payment', async (req, res) => {
  try {
    const { txHash, adminNote } = req.body;
    const sub = await Subscription.findByIdAndUpdate(
      req.params.id,
      { paymentStatus: 'confirmed', isActive: true, cryptoTxHash: txHash, adminNote },
      { new: true }
    ).populate('user', '_id');
    if (!sub) return res.status(404).json({ error: 'Subscription not found' });
    await User.findByIdAndUpdate(sub.user._id, { 'subscription.plan': sub.plan, 'subscription.isActive': true });
    res.json({ subscription: sub });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Profit Screenshots Management (Marketing) ──────────────────────────────

// List all screenshots (admin)
router.get('/screenshots', async (req, res) => {
  try {
    const screenshots = await ProfitScreenshot.find().sort({ order: 1, createdAt: -1 });
    res.json({ screenshots });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Add a screenshot
router.post('/screenshots', async (req, res) => {
  try {
    const { title, description, imageData, profit, trader, platform } = req.body;
    if (!title || !imageData) return res.status(400).json({ error: 'title and imageData are required' });
    const count = await ProfitScreenshot.countDocuments();
    const screenshot = await ProfitScreenshot.create({
      title, description, imageData, profit, trader,
      platform: platform || 'mt5',
      order: count,
    });
    res.json({ screenshot });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update a screenshot
router.put('/screenshots/:id', async (req, res) => {
  try {
    const screenshot = await ProfitScreenshot.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!screenshot) return res.status(404).json({ error: 'Screenshot not found' });
    res.json({ screenshot });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete a screenshot
router.delete('/screenshots/:id', async (req, res) => {
  try {
    await ProfitScreenshot.findByIdAndDelete(req.params.id);
    res.json({ message: 'Screenshot supprimé.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Search users (lightweight, for robot activation modal)
router.get('/robots/search-users', async (req, res) => {
  try {
    const { q } = req.query;
    if (!q || q.length < 2) return res.json({ users: [] });
    const users = await User.find({
      $or: [
        { firstName: new RegExp(q, 'i') },
        { lastName: new RegExp(q, 'i') },
        { email: new RegExp(q, 'i') }
      ]
    })
      .select('firstName lastName email subscription isActive')
      .limit(10)
      .sort({ createdAt: -1 });
    res.json({ users });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Bot Catalog Management (CRUD) ──────────────────────────────────────────

// List all bots (including inactive)
router.get('/bots/catalog', async (req, res) => {
  try {
    const bots = await Bot.find().sort({ order: 1, createdAt: -1 });
    res.json({ bots });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Create a new bot
router.post('/bots/catalog', async (req, res) => {
  try {
    const {
      name, tier, description, platforms, supportedContracts, supportedSymbols,
      defaultSettings, mt5Settings, features, price, billingCycle, commissionRate,
      minCapital, minTradeAmount, icon, color, badge, isPopular,
      robotFile, robotFileName, robotFileType, isUploaded, image
    } = req.body;

    const finalName = String(name || (robotFileName ? robotFileName.replace(/\.[^/.]+$/, '') : '') || 'Robot Marketplace').trim();
    const finalTier = String(tier || (Number(price || 0) === 0 ? 'free' : 'starter')).trim();

    // Auto-generate slug
    const slug = finalName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || `robot-${Date.now()}`;
    const existing = await Bot.findOne({ slug });
    const finalSlug = existing ? `${slug}-${Date.now()}` : slug;

    const count = await Bot.countDocuments();
    const bot = await Bot.create({
      name: finalName, slug: finalSlug, tier: finalTier, description: description || '',
      platforms: platforms || ['mt5'],
      supportedContracts: supportedContracts || [],
      supportedSymbols: supportedSymbols || [],
      defaultSettings: defaultSettings || {},
      mt5Settings: mt5Settings || {},
      features: features || [],
      price: price || 0,
      currency: req.body.currency || 'XAF',
      billingCycle: billingCycle || 'monthly',
      commissionRate: commissionRate || 0,
      minCapital: minCapital || 0,
      minTradeAmount: minTradeAmount || 0.35,
      icon: icon || 'Bot',
      color: color || '#8b5cf6',
      badge: badge || tier,
      isPopular: isPopular || false,
      isActive: true,
      listingStatus: 'approved',
      order: count,
      robotFile: robotFile || '',
      robotFileName: robotFileName || '',
      robotFileType: robotFileType || '',
      isUploaded: isUploaded || false,
      image: image || '',
    });
    res.json({ bot });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update a bot
router.put('/bots/catalog/:id', async (req, res) => {
  try {
    // If name changed, regenerate slug
    if (req.body.name) {
      const slug = req.body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      const existing = await Bot.findOne({ slug, _id: { $ne: req.params.id } });
      req.body.slug = existing ? `${slug}-${Date.now()}` : slug;
    }

    const bot = await Bot.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!bot) return res.status(404).json({ error: 'Bot not found' });
    res.json({ bot });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete a bot
router.delete('/bots/catalog/:id', async (req, res) => {
  try {
    const bot = await Bot.findById(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Bot not found' });

    // Check if bot has active sessions
    const activeSessions = await BotSession.countDocuments({ bot: req.params.id, status: { $in: ['running', 'paused'] } });
    if (activeSessions > 0) {
      return res.status(400).json({ error: `Ce robot a ${activeSessions} session(s) active(s). Arrêtez-les d'abord.` });
    }

    await Bot.findByIdAndDelete(req.params.id);
    res.json({ message: 'Robot supprimé.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Toggle bot active status
router.put('/bots/catalog/:id/toggle', async (req, res) => {
  try {
    const bot = await Bot.findById(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Bot not found' });
    bot.isActive = !bot.isActive;
    await bot.save();
    res.json({ bot });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ━━━ Platform Settings ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// Get platform settings (admin)
router.get('/settings', async (req, res) => {
  try {
    const fallbackStore = require('../services/RuntimeFallbackStore');
    let settings = await fallbackStore.getSettings();
    if (!settings) {
      settings = await PlatformSettings.findOne({ key: 'main' });
      if (!settings) settings = await PlatformSettings.create({ key: 'main' });
    }
    res.json({ settings });
  } catch (err) {
    const fallbackStore = require('../services/RuntimeFallbackStore');
    res.json({ settings: fallbackStore.settings, warning: err.message });
  }
});

// Update platform settings
router.put('/settings', async (req, res) => {
  try {
    const fallbackStore = require('../services/RuntimeFallbackStore');
    let settings = await PlatformSettings.findOne({ key: 'main' });
    if (!settings) settings = await PlatformSettings.create({ key: 'main' });

    const allowedFields = [
      'platformName', 'logoUrl', 'faviconUrl', 'tagline', 'description',
      'primaryColor', 'secondaryColor', 'gradientFrom', 'gradientTo',
      'heroTitle', 'heroHighlight', 'heroSubtitle', 'heroBadge',
      'stats',
      'footerText', 'copyrightName',
      'contactEmail', 'contactPhone',
      'whatsappLink', 'telegramLink', 'twitterLink', 'facebookLink',
      'instagramLink', 'youtubeLink',
      'brokerSignupUrl',
      'binanceReferralLink', 'binanceAffiliateCode',
      'bybitReferralLink', 'bybitAffiliateCode',
      'derivReferralLink', 'derivPartnerId', 'derivAppId', 'derivWsUrl', 'derivTrialDays',
      'derivBotBuilderEnabled',
      'freeTrialDays', 'freeTrialUnit', 'freeTrialEnabled', 'allRobotsFree', 'subscriptionsEnabled',
      'usdtTronAddress', 'trongridApiKey',
      'binancePayId', 'binancePayMerchantId', 'binancePayApiKey', 'binancePaySecretKey', 'binancePayEmail',
      'sebpayBaseUrl', 'sebpayPublicKey', 'sebpaySecretKey',
      'ikeepayEnabled', 'ikeepayPublicKey', 'ikeepaySecretKey', 'ikeepayCurrency',
      'metaApiToken', 'forexRobotsMonthlyPriceXaf', 'forexRobotsSubscriptionEnabled', 'forexRobotsFree',
      'adminWithdrawalFeePercent', 'annualDiscountPercent',
      'binanceRobotsPublicEnabled', 'bybitRobotsPublicEnabled', 'aiScannerUrl',
      'metaTitle', 'metaDescription', 'metaKeywords', 'googleSiteVerification', 'bingSiteVerification',
    ];

    const updates = {};
    allowedFields.forEach(field => {
      if (req.body[field] !== undefined) {
        settings[field] = req.body[field];
        updates[field] = req.body[field];
      }
    });

    await settings.save().catch(() => {});
    await fallbackStore.updateSettings(updates).catch(() => {});

    if (
      updates.freeTrialEnabled !== undefined ||
      updates.subscriptionsEnabled !== undefined ||
      updates.allRobotsFree !== undefined ||
      updates.derivTrialDays !== undefined ||
      updates.freeTrialDays !== undefined
    ) {
      const derivEngine = require('../services/DerivRobotEngine');
      derivEngine.enforceAccessPolicies().catch(() => {});
    }

    res.json({ settings });
  } catch (err) {
    const fallbackStore = require('../services/RuntimeFallbackStore');
    res.json({ settings: fallbackStore.settings, warning: err.message });
  }
});

// ━━━ Order Management (Robot Marketplace) ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// List all orders
router.get('/orders', async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const query = {};
    if (status) query.paymentStatus = status;

    const orders = await Order.find(query)
      .populate('user', 'firstName lastName email')
      .populate('items.bot', 'name slug')
      .sort({ createdAt: -1 })
      .limit(parseInt(limit))
      .skip((parseInt(page) - 1) * parseInt(limit));

    const total = await Order.countDocuments(query);
    const pendingCount = await Order.countDocuments({ paymentStatus: 'pending' });

    res.json({ orders, pendingCount, pagination: { page: parseInt(page), limit: parseInt(limit), total } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Confirm order payment — grant robots to user & credit wallet + send download email
router.put('/orders/:id/confirm', async (req, res) => {
  try {
    const { adminNotes } = req.body;
    const existing = await Order.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Commande introuvable.' });
    if (existing.paymentStatus === 'confirmed') {
      return res.status(400).json({ error: 'Commande déjà confirmée.' });
    }
    const shopFulfill = require('../services/shopFulfill');
    const order = await shopFulfill.confirmOrderPaid(req.params.id, {
      confirmedBy: req.user._id,
      note: adminNotes || 'Confirmé par administrateur',
    });
    res.json({ order, message: 'Commande confirmée. Robots attribués, email envoyé et portefeuille crédité.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Reject order
router.put('/orders/:id/reject', async (req, res) => {
  try {
    const { rejectionReason } = req.body;
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Commande introuvable.' });

    order.paymentStatus = 'rejected';
    order.rejectionReason = rejectionReason || 'Paiement non vérifié';
    order.confirmedBy = req.user._id;
    order.confirmedAt = new Date();
    await order.save();

    res.json({ order, message: 'Commande rejetée.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Order stats
router.get('/orders/stats', async (req, res) => {
  try {
    const totalOrders = await Order.countDocuments();
    const pendingOrders = await Order.countDocuments({ paymentStatus: 'pending' });
    const confirmedOrders = await Order.countDocuments({ paymentStatus: 'confirmed' });
    const totalRevenue = await Order.aggregate([
      { $match: { paymentStatus: 'confirmed' } },
      { $group: { _id: null, total: { $sum: '$totalAmount' } } }
    ]);

    res.json({
      totalOrders,
      pendingOrders,
      confirmedOrders,
      totalRevenue: totalRevenue[0]?.total || 0
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ━━━ Security Logs ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// Get security logs
router.get('/security-logs', async (req, res) => {
  try {
    const { action, page = 1, limit = 50, blocked } = req.query;
    const query = {};
    if (action) query.action = action;
    if (blocked === 'true') query.blocked = true;

    const logs = await SecurityLog.find(query)
      .populate('user', 'firstName lastName email')
      .sort({ createdAt: -1 })
      .limit(parseInt(limit))
      .skip((parseInt(page) - 1) * parseInt(limit));

    const total = await SecurityLog.countDocuments(query);
    const blockedCount = await SecurityLog.countDocuments({ blocked: true });

    res.json({ logs, blockedCount, pagination: { page: parseInt(page), limit: parseInt(limit), total } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Unblock a user IP (admin override)
router.put('/users/:id/unblock-ip', async (req, res) => {
  try {
    const { newIp } = req.body;
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'Utilisateur introuvable.' });

    if (newIp) {
      user.allowedIps = [newIp];
      user.lastLoginIp = newIp;
      user.registrationIp = newIp;
    }
    user.securityFlags = 0;
    user.ipLocked = false;
    await user.save();

    res.json({ user: user.toPublicJSON(), message: 'IP de l\'utilisateur réinitialisée.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Admin Subscription Wallet & Direct iKeePay Payout (avec réduction 6% modifiable) ───

async function computeAdminWalletData() {
  const AdminWithdrawal = require('../models/AdminWithdrawal');
  const SubscriptionPlan = require('../models/SubscriptionPlan');
  const fallbackStore = require('../services/RuntimeFallbackStore');
  const settings = await fallbackStore.getSettings().catch(() => ({}));
  const feePercent = settings?.adminWithdrawalFeePercent !== undefined ? Number(settings.adminWithdrawalFeePercent) : 6;

  const [revAgg, withdrawnAgg, withdrawals, paidSubsRaw, allPlans, confirmedOrders] = await Promise.all([
    Subscription.aggregate([
      { $match: { paymentStatus: 'confirmed', amount: { $gt: 0 }, paymentMethod: { $ne: 'admin_grant' } } },
      { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]).catch(() => []),
    AdminWithdrawal.aggregate([
      { $match: { status: { $in: ['pending', 'completed'] } } },
      { $group: { _id: null, total: { $sum: '$grossAmount' } } },
    ]).catch(() => []),
    AdminWithdrawal.find().sort({ createdAt: -1 }).limit(30).catch(() => []),
    Subscription.find({ amount: { $gt: 0 }, paymentMethod: { $ne: 'admin_grant' } })
      .populate('user', 'firstName lastName email')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean()
      .catch(() => []),
    SubscriptionPlan.find().select('slug name').lean().catch(() => []),
    Order.find({ paymentStatus: 'confirmed', totalAmount: { $gt: 0 } })
      .populate('user', 'firstName lastName email')
      .sort({ confirmedAt: -1, createdAt: -1 })
      .limit(100)
      .lean()
      .catch(() => []),
  ]);

  const xofPerUsd = Number(settings?.usdToXafRate || settings?.xofPerUsd || 620);
  let totalMarketplaceRevenue = 0;
  const paidOrders = [];
  for (const ord of (confirmedOrders || [])) {
    const vendorSum = (ord.items || []).reduce((s, it) => s + Number(it.vendorRevenue || 0), 0);
    const adminShare = Math.max(0, Number(ord.totalAmount || 0) - vendorSum);
    const inXaf = String(ord.currency || 'USD').toUpperCase() === 'XAF'
      ? adminShare
      : +(adminShare * xofPerUsd).toFixed(2);
    totalMarketplaceRevenue += inXaf;
    const robotNames = (ord.items || []).map(it => it.name).filter(Boolean).join(', ') || 'Robot Marketplace';
    paidOrders.push({
      _id: ord._id,
      createdAt: ord.confirmedAt || ord.createdAt,
      user: ord.user || null,
      motif: `Achat Robot Marketplace : ${robotNames}`,
      amount: inXaf,
      originalAmount: ord.totalAmount,
      originalCurrency: ord.currency || 'XAF',
      currency: 'XAF',
      paymentMethod: ord.paymentMethod,
      mobileMoneyProvider: ord.mobileMoneyProvider,
      paymentStatus: ord.paymentStatus,
    });
  }
  totalMarketplaceRevenue = +totalMarketplaceRevenue.toFixed(2);
  const totalMarketplaceOrdersCount = (confirmedOrders || []).length;

  const planNameMap = new Map(allPlans.map(p => [p.slug, p.name]));
  planNameMap.set('forex_robots_monthly', 'Abonnement Mensuel Robots Forex M5 (MT4/MT5)');
  const paidSubscriptions = paidSubsRaw.map(s => ({
    ...s,
    planName: planNameMap.get(s.plan) || s.plan,
  }));

  const totalForexSubscriptionsRevenue = +(paidSubsRaw
    .filter(s => s.paymentStatus === 'confirmed' && s.plan === 'forex_robots_monthly')
    .reduce((acc, s) => acc + Number(s.amount || 0), 0)).toFixed(2);
  const totalSubscriptionRevenue = +(revAgg?.[0]?.total || 0).toFixed(2);
  const totalSubscriptionsCount = revAgg?.[0]?.count || 0;
  const totalWithdrawn = +(withdrawnAgg?.[0]?.total || 0).toFixed(2);
  const availableBalance = Math.max(0, +(totalSubscriptionRevenue + totalMarketplaceRevenue - totalWithdrawn).toFixed(2));

  return {
    availableBalance,
    totalSubscriptionRevenue,
    totalForexSubscriptionsRevenue,
    totalSubscriptionsCount,
    totalMarketplaceRevenue,
    totalMarketplaceOrdersCount,
    totalWithdrawn,
    feePercent,
    currency: settings?.ikeepayCurrency || 'XAF',
    withdrawals,
    paidSubscriptions,
    paidOrders,
  };
}

router.get('/wallet', async (req, res) => {
  try {
    const wallet = await computeAdminWalletData();
    res.json(wallet);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/wallet/fee', async (req, res) => {
  try {
    const pct = Number(req.body.feePercent);
    if (isNaN(pct) || pct < 0 || pct > 50) {
      return res.status(400).json({ error: 'Le pourcentage de frais doit être compris entre 0% et 50%.' });
    }
    const fallbackStore = require('../services/RuntimeFallbackStore');
    await fallbackStore.updateSettings({ adminWithdrawalFeePercent: pct });
    const settings = await PlatformSettings.findOne({ key: 'main' });
    if (settings) {
      settings.adminWithdrawalFeePercent = pct;
      await settings.save();
    }
    res.json({ success: true, feePercent: pct, message: `Taux de réduction sur retrait mis à jour à ${pct}%.` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/wallet/withdraw', async (req, res) => {
  try {
    const { amount, phoneNumber, operator, country = 'CM', currency = 'XAF' } = req.body;
    const grossAmount = Number(amount);
    if (!grossAmount || grossAmount <= 0) {
      return res.status(400).json({ error: 'Montant invalide.' });
    }
    if (!phoneNumber || !operator) {
      return res.status(400).json({ error: 'Numéro de téléphone et opérateur requis.' });
    }

    const wallet = await computeAdminWalletData();
    if (grossAmount > wallet.availableBalance) {
      return res.status(400).json({ error: `Solde insuffisant (${wallet.availableBalance} disponible).` });
    }

    const feePercent = wallet.feePercent;
    const feeAmount = +(grossAmount * (feePercent / 100)).toFixed(2);
    const netAmount = +(grossAmount - feeAmount).toFixed(2);
    if (netAmount <= 0) {
      return res.status(400).json({ error: 'Le montant net après déduction des frais est trop faible.' });
    }

    const externalReference = `ADMIN_PAYOUT_${Date.now()}`;
    const ikeepay = require('../services/ikeepayService');
    const AdminWithdrawal = require('../models/AdminWithdrawal');

    let payoutRes;
    try {
      payoutRes = await ikeepay.initPayout({
        amount: netAmount,
        currency,
        country,
        phoneNumber,
        operator,
        externalReference,
      });
    } catch (err) {
      const failedRecord = await AdminWithdrawal.create({
        admin: req.user._id,
        grossAmount,
        feePercent,
        feeAmount,
        netAmount,
        currency,
        country,
        phoneNumber,
        operator,
        externalReference,
        status: 'failed',
        errorMessage: err.message,
      }).catch(() => null);
      return res.status(502).json({ error: `Échec du payout iKeePay : ${err.message}`, withdrawal: failedRecord });
    }

    const withdrawal = await AdminWithdrawal.create({
      admin: req.user._id,
      grossAmount,
      feePercent,
      feeAmount,
      netAmount,
      currency,
      country,
      phoneNumber,
      operator,
      externalReference,
      providerReference: payoutRes.providerReference || '',
      status: payoutRes.status === 'completed' ? 'completed' : 'pending',
    });

    const updatedWallet = await computeAdminWalletData();
    res.json({
      success: true,
      withdrawal,
      wallet: updatedWallet,
      message: `Retrait de ${netAmount} ${currency} (après ${feePercent}% de réduction soit ${feeAmount}) envoyé via iKeePay !`,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Utilisateurs en ligne (Temps réel) ──────────────────────────────────────
router.get('/online-users', async (req, res) => {
  try {
    const presenceService = require('../services/PresenceService');
    const onlineUsers = presenceService.getOnlineUsers();
    res.json({
      count: onlineUsers.length,
      onlineUsers,
      serverTime: new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Analytique quotidienne des fonctionnalités parcourues par utilisateur ───
router.get('/user-analytics', async (req, res) => {
  try {
    const presenceService = require('../services/PresenceService');
    const { date, search, feature } = req.query || {};
    const data = await presenceService.getDailyAnalytics({ date, search, feature });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Statut SMTP pour l'envoi d'e-mails directs depuis l'Admin ───────────────
router.get('/emails/status', async (req, res) => {
  try {
    const emailService = require('../services/emailService');
    const transporter = await emailService.getTransporter();
    res.json({
      smtpConfigured: Boolean(transporter),
      from: process.env.SMTP_FROM || 'noreply@royal-bot.online',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Envoi d'e-mails directs aux utilisateurs inscrits (1, sélection ou tous) ─
router.post('/emails/send', async (req, res) => {
  try {
    const emailService = require('../services/emailService');
    const { mode = 'single', userId, userIds = [], email, plan = 'all', subject, message, ctaLabel = '', ctaUrl = '' } = req.body || {};

    if (!subject || !String(subject).trim() || !message || !String(message).trim()) {
      return res.status(400).json({ error: 'Objet et message requis.' });
    }

    const transporter = await emailService.getTransporter();
    if (!transporter) {
      return res.status(503).json({
        error: "Le serveur SMTP n'est pas configuré sur l'hébergement (SMTP_HOST, SMTP_USER, SMTP_PASS). Configurez vos identifiants SMTP dans cPanel → Setup Node.js App puis redémarrez.",
        code: 'SMTP_NOT_CONFIGURED',
      });
    }

    let recipients = [];
    if (mode === 'all') {
      const q = {};
      if (plan && plan !== 'all') q['subscription.plan'] = plan;
      const allUsers = await User.find(q).select('_id firstName lastName email').limit(1000).lean();
      recipients = allUsers.map(u => ({
        userId: u._id,
        email: u.email,
        name: `${u.firstName || ''} ${u.lastName || ''}`.trim(),
      }));
    } else if (mode === 'selected' && Array.isArray(userIds) && userIds.length > 0) {
      const selectedUsers = await User.find({ _id: { $in: userIds } }).select('_id firstName lastName email').lean();
      recipients = selectedUsers.map(u => ({
        userId: u._id,
        email: u.email,
        name: `${u.firstName || ''} ${u.lastName || ''}`.trim(),
      }));
    } else if (userId) {
      const u = await User.findById(userId).select('_id firstName lastName email').lean();
      if (!u) return res.status(404).json({ error: 'Utilisateur introuvable.' });
      recipients = [{ userId: u._id, email: u.email, name: `${u.firstName || ''} ${u.lastName || ''}`.trim() }];
    } else if (email) {
      const cleanEmail = String(email).toLowerCase().trim();
      const u = await User.findOne({ email: cleanEmail }).select('_id firstName lastName email').lean().catch(() => null);
      recipients = [{
        userId: u?._id || null,
        email: cleanEmail,
        name: u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() : '',
      }];
    }

    // Dédupliquer et filtrer les adresses invalides
    const uniqueMap = new Map();
    for (const r of recipients) {
      const addr = String(r.email || '').toLowerCase().trim();
      if (addr && addr.includes('@') && !uniqueMap.has(addr)) {
        uniqueMap.set(addr, { ...r, email: addr });
      }
    }
    const finalRecipients = Array.from(uniqueMap.values());
    if (finalRecipients.length === 0) {
      return res.status(400).json({ error: 'Aucun destinataire avec adresse email valide sélectionné.' });
    }

    let sent = 0;
    let failed = 0;
    const errors = [];

    for (const rec of finalRecipients) {
      const r = await emailService.sendAdminDirectEmail({
        toEmail: rec.email,
        toName: rec.name,
        userId: rec.userId,
        subject: String(subject).trim(),
        message: String(message).trim(),
        ctaLabel: String(ctaLabel || '').trim(),
        ctaUrl: String(ctaUrl || '').trim(),
      });
      if (r.delivered) {
        sent += 1;
      } else {
        failed += 1;
        errors.push({ email: rec.email, error: r.error || r.reason || 'Échec envoi' });
      }
    }

    res.json({
      success: sent > 0,
      total: finalRecipients.length,
      sent,
      failed,
      errors: errors.slice(0, 10),
      message: `${sent} email(s) envoyé(s) sur ${finalRecipients.length}${failed > 0 ? ` (${failed} échec(s))` : ''}.`,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
