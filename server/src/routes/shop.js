const express = require('express');
const mongoose = require('mongoose');
const Bot = require('../models/Bot');
const Order = require('../models/Order');
const User = require('../models/User');
const VendorProfile = require('../models/VendorProfile');
const { authenticate } = require('../middleware/auth');
const usdtVerifier = require('../services/usdtVerifier');
const sebpay = require('../services/sebpayService');
const ikeepayService = require('../services/ikeepayService');
const shopFulfill = require('../services/shopFulfill');
const fallbackStore = require('../services/RuntimeFallbackStore');

const router = express.Router();

// ─── PUBLIC: Get all robots available for sale ──────────────────────
router.get('/robots', async (req, res) => {
  try {
    const robots = await fallbackStore.getShopRobots(req.query);
    res.json({ robots });
  } catch (err) {
    console.error('Shop /robots error:', err);
    try {
      const robots = await fallbackStore.getShopRobots({});
      res.json({ robots });
    } catch (fallbackErr) {
      res.status(500).json({ error: err.message });
    }
  }
});

// ─── PUBLIC: List approved vendors for filters ───────────────────────
router.get('/vendors', async (req, res) => {
  try {
    let vendors = [];
    if (mongoose.connection.readyState === 1) {
      vendors = await VendorProfile.find({ status: 'approved' })
        .select('displayName slug user')
        .populate('user', 'firstName lastName');
    }
    res.json({ vendors });
  } catch (err) {
    res.json({ vendors: [] });
  }
});

// ─── PUBLIC: Get single vendor public profile + robots (by slug or userId) ───────────────
router.get('/vendors/:id', async (req, res) => {
  try {
    const { id } = req.params;
    let profile = null;
    let robots = [];

    if (mongoose.connection.readyState === 1) {
      profile = await VendorProfile.findOne({
        status: 'approved',
        $or: [
          { slug: id },
          { user: id },
        ],
      }).populate('user', 'firstName lastName');

      if (profile) {
        robots = await Bot.find({ vendor: profile.user, isActive: true, price: { $gt: 0 }, listingStatus: 'approved' })
          .select('-robotFile')
          .sort({ createdAt: -1 })
          .populate('vendor', 'firstName lastName');
      }
    }

    if (!profile) return res.status(404).json({ error: 'Vendor not found.' });
    res.json({ vendor: profile, robots });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── PUBLIC: Get single robot details ───────────────────────────────
router.get('/robots/:slug', async (req, res) => {
  try {
    const robot = await fallbackStore.findShopRobotBySlug(req.params.slug);
    if (!robot) return res.status(404).json({ error: 'Robot introuvable.' });
    res.json({ robot });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── AUTH: Create order (checkout) ──────────────────────────────────
router.post('/orders', authenticate, async (req, res) => {
  try {
    const isAdminUser = ['admin', 'super_admin'].includes(req.user?.role) || req.user?.email === 'valdeslando15@gmail.com';
    if (!isAdminUser && req.user?.requiresEmailAuth) {
      return res.status(401).json({
        error: 'Authentification RoyalBot (Email & Mot de passe) requise avant tout achat, même si votre compte Deriv ou Binance est déjà connecté.',
        requireEmailAuth: true,
      });
    }
    const {
      items, paymentMethod,
      transactionHash,                                   // USDT (auto-vérif immédiate si fourni)
      mobileMoneyProvider, mobileMoneyNumber, mobileMoneyCountry, mobileMoneyOtp,
    } = req.body;

    if (!items || !items.length) {
      return res.status(400).json({ error: 'Votre panier est vide.' });
    }

    if (!['usdt_trc20', 'binance_pay', 'mobile_money', 'ikeepay'].includes(paymentMethod)) {
      return res.status(400).json({ error: 'Méthode de paiement invalide. Choisissez Mobile Money, USDT (TRC-20) ou Binance Pay.' });
    }

    // Validate all items exist and get current prices
    const botIds = items.map(i => i.botId);
    let bots = [];
    if (mongoose.connection.readyState === 1) {
      try {
        bots = await Bot.find({ _id: { $in: botIds }, isActive: true });
      } catch (_) {}
    }
    if (bots.length === 0) {
      for (const id of botIds) {
        const b = await fallbackStore.findShopRobotById(id);
        if (b) bots.push(b);
      }
    }

    if (bots.length !== items.length) {
      return res.status(400).json({ error: 'Un ou plusieurs robots sont indisponibles.' });
    }

    // Check if user already owns any of these robots
    let user = null;
    if (mongoose.connection.readyState === 1) {
      try { user = await User.findById(req.user._id); } catch (_) {}
    }
    if (!user) user = await fallbackStore.findUserById(req.user._id);

    const alreadyOwned = bots.filter(b => (user?.purchasedBots || []).includes(b._id.toString()));
    if (alreadyOwned.length > 0) {
      return res.status(400).json({
        error: `Vous possédez déjà : ${alreadyOwned.map(b => b.name).join(', ')}`,
      });
    }

    // Build order items with server-side prices (prevent price manipulation)
    const orderItems = bots.map(bot => ({
      bot: bot._id,
      name: bot.name,
      price: bot.price,
      slug: bot.slug,
      vendor: bot.vendor || null,
    }));

    const totalAmount = orderItems.reduce((sum, item) => sum + item.price, 0);
    const orderCurrency = bots.every(b => String(b.currency || 'USD').toUpperCase() === 'XAF') ? 'XAF' : 'USD';
    const xofPerUsd = sebpay.xofPerUsd ? sebpay.xofPerUsd() : 620;
    const totalUsdEquivalent = orderCurrency === 'XAF' ? +(totalAmount / xofPerUsd).toFixed(2) : totalAmount;

    let order = null;
    if (mongoose.connection.readyState === 1) {
      try {
        order = await Order.create({
          user: req.user._id,
          items: orderItems,
          totalAmount,
          currency: orderCurrency,
          paymentMethod,
          mobileMoneyProvider: paymentMethod === 'mobile_money' ? (mobileMoneyProvider || '') : '',
          mobileMoneyNumber: paymentMethod === 'mobile_money' ? (mobileMoneyNumber || '') : '',
        });
      } catch (err) {
        console.warn('Order.create db error, creating in memory:', err.message);
      }
    }
    if (!order) {
      const orderId = 'ord_' + Date.now();
      order = {
        _id: orderId,
        user: req.user._id,
        items: orderItems,
        totalAmount,
        currency: orderCurrency,
        paymentMethod,
        paymentStatus: 'pending',
        createdAt: new Date(),
        save: async function () { return this; },
      };
    }

    // ── Mobile Money (iKeePay ou SebPay) ──
    if (paymentMethod === 'mobile_money' || paymentMethod === 'ikeepay') {
      const safeDeleteOrder = async () => {
        if (mongoose.connection.readyState === 1 && mongoose.Types.ObjectId.isValid(order._id)) {
          await Order.deleteOne({ _id: order._id }).catch(() => {});
        }
      };

      const ikeepayCreds = await ikeepayService.getCredentials().catch(() => ({ enabled: false }));
      const sebpayReady = await sebpay.isConfigured().catch(() => false);
      const useIkeepay = paymentMethod === 'ikeepay' || (ikeepayCreds.enabled && !sebpayReady);

      if (useIkeepay) {
        if (!ikeepayCreds.enabled || (!ikeepayCreds.secretKey && !ikeepayCreds.publicKey)) {
          await safeDeleteOrder();
          return res.status(503).json({ error: 'Le paiement Mobile Money (iKeePay) n\'est pas encore activé.' });
        }
        const amountToCharge = orderCurrency === 'XAF' ? Math.round(totalAmount) : Math.round(totalAmount * xofPerUsd);
        const chargeCurrency = orderCurrency === 'XAF' ? 'XAF' : (ikeepayCreds.currency || 'XAF');
        const extOrderId = `ORD_${order._id}_${Date.now()}`;
        order.ikeepayOrderId = extOrderId;

        if (mobileMoneyNumber && mobileMoneyProvider && ikeepayCreds.secretKey) {
          try {
            const payin = await ikeepayService.initPayin({
              amount: amountToCharge,
              currency: chargeCurrency,
              country: mobileMoneyCountry || 'CM',
              phoneNumber: mobileMoneyNumber,
              operator: String(mobileMoneyProvider || 'MTN').toUpperCase(),
              externalReference: extOrderId,
              customerEmail: user?.email || 'client@royal-bot.online',
              otp: mobileMoneyOtp,
            });
            order.ikeepayRef = payin.providerReference || extOrderId;
            await order.save();
            return res.status(201).json({
              order,
              paymentInstructions: {
                method: 'Mobile Money (iKeePay)',
                providerLink: payin.paymentLink || undefined,
                amount: amountToCharge,
                amountXof: amountToCharge,
                currency: chargeCurrency,
                orderId: extOrderId,
              },
              message: 'Demande de paiement Mobile Money envoyée. Validez sur votre téléphone puis cliquez sur Vérifier.',
            });
          } catch (err) {
            await safeDeleteOrder();
            return res.status(502).json({ error: `Échec de l'initiation du paiement Mobile Money : ${err.message}` });
          }
        } else {
          await order.save();
          const checkoutUrl = ikeepayService.buildCheckoutUrl({
            publicKey: ikeepayCreds.publicKey,
            amount: amountToCharge,
            currency: chargeCurrency,
            orderId: extOrderId,
          });
          return res.status(201).json({
            order,
            paymentInstructions: {
              method: 'Mobile Money (iKeePay)',
              providerLink: checkoutUrl,
              amount: amountToCharge,
              amountXof: amountToCharge,
              currency: chargeCurrency,
              orderId: extOrderId,
            },
            message: 'Lien de paiement Mobile Money généré.',
          });
        }
      }

      if (!sebpayReady) {
        await safeDeleteOrder();
        return res.status(503).json({ error: 'Le paiement Mobile Money est momentanément indisponible.' });
      }
      if (!mobileMoneyNumber || !mobileMoneyProvider) {
        await safeDeleteOrder();
        return res.status(400).json({ error: 'Numéro et opérateur Mobile Money requis.' });
      }
      try {
        const collectionPayload = {
          phone: mobileMoneyNumber,
          operator: mobileMoneyProvider,
          country: mobileMoneyCountry || 'CM',
          externalRef: `order_${order._id}`,
          otpCode: mobileMoneyOtp,
        };
        if (orderCurrency === 'XAF') collectionPayload.amountXof = totalAmount;
        else collectionPayload.amountUsd = totalAmount;
        const collection = await sebpay.initCollection(collectionPayload);
        order.sebpayTransactionId = collection.transactionId;
        await order.save();
        return res.status(201).json({
          order,
          paymentInstructions: { method: 'Mobile Money', providerLink: collection.providerLink, amount: collection.amount, amountXof: collection.amount, currency: orderCurrency },
          message: 'Demande de paiement Mobile Money envoyée. Validez sur votre téléphone.',
        });
      } catch (err) {
        await safeDeleteOrder();
        return res.status(502).json({ error: `Échec de l'initiation du paiement Mobile Money: ${err.message}` });
      }
    }

    // ── USDT : auto-vérif on-chain immédiate si un hash est fourni ──
    if (paymentMethod === 'usdt_trc20' && transactionHash && usdtVerifier.isConfigured()) {
      const dup = await Order.findOne({ _id: { $ne: order._id }, transactionHash, paymentStatus: 'confirmed' });
      if (!dup) {
        const check = await usdtVerifier.verifyPayment({ txHash: transactionHash, expectedUsd: totalUsdEquivalent });
        if (check.ok) {
          order.transactionHash = transactionHash;
          await order.save();
          const confirmed = await shopFulfill.confirmOrderPaid(order._id, { txRef: transactionHash, note: 'USDT on-chain auto' });
          return res.status(201).json({ order: confirmed, confirmed: true, message: 'Paiement USDT confirmé. Robots débloqués !' });
        }
      }
    }

    // Return payment instructions based on method
    const PlatformSettings = require('../models/PlatformSettings');
    const settings = await PlatformSettings.findOne({ key: 'main' });

    let paymentInstructions = {};
    if (paymentMethod === 'usdt_trc20') {
      paymentInstructions = {
        method: 'USDT (TRC-20)',
        address: process.env.USDT_TRON_ADDRESS || settings?.usdtTronAddress || '',
        amount: totalUsdEquivalent,
        amountXaf: orderCurrency === 'XAF' ? totalAmount : undefined,
        currency: 'USDT',
        autoVerify: usdtVerifier.isConfigured(),
        note: `Envoyez exactement $${totalUsdEquivalent} USDT (TRC-20) à l'adresse ci-dessus. Collez le hash de la transaction pour confirmer.`,
      };
    } else {
      paymentInstructions = {
        method: 'Binance Pay',
        binanceId: process.env.BINANCE_PAY_ID || settings?.binancePayId || '',
        amount: totalUsdEquivalent,
        amountXaf: orderCurrency === 'XAF' ? totalAmount : undefined,
        currency: 'USDT',
        note: `Envoyez $${totalUsdEquivalent} via Binance Pay à l'ID ci-dessus. Collez l'ID de transaction pour confirmer.`,
      };
    }

    res.status(201).json({
      order,
      paymentInstructions,
      message: 'Commande créée. Veuillez effectuer le paiement.',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── AUTH: Submit payment proof for order ───────────────────────────
router.put('/orders/:id/pay', authenticate, async (req, res) => {
  try {
    const { transactionHash, binanceOrderId, paymentProof } = req.body;

    const order = await Order.findOne({ _id: req.params.id, user: req.user._id });
    if (!order) return res.status(404).json({ error: 'Commande introuvable.' });

    if (order.paymentStatus !== 'pending') {
      return res.status(400).json({ error: 'Cette commande a déjà été traitée.' });
    }

    if (order.paymentMethod === 'usdt_trc20' && !transactionHash) {
      return res.status(400).json({ error: 'Le hash de transaction est requis.' });
    }

    if (order.paymentMethod === 'binance_pay' && !binanceOrderId) {
      return res.status(400).json({ error: 'L\'ID de commande Binance est requis.' });
    }

    order.transactionHash = transactionHash || '';
    order.binanceOrderId = binanceOrderId || '';
    order.paymentProof = paymentProof || '';
    await order.save();

    res.json({ order, message: 'Preuve de paiement soumise. En attente de confirmation par l\'administrateur.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── AUTH: Verify USDT payment on-chain for an order ────────────────
router.put('/orders/:id/verify-usdt', authenticate, async (req, res) => {
  try {
    const { transactionHash } = req.body;
    if (!transactionHash) return res.status(400).json({ error: 'Le hash de transaction est requis.' });

    const order = await Order.findOne({ _id: req.params.id, user: req.user._id });
    if (!order) return res.status(404).json({ error: 'Commande introuvable.' });
    if (order.paymentStatus === 'confirmed') return res.json({ order, confirmed: true, message: 'Commande déjà confirmée.' });
    if (order.paymentMethod !== 'usdt_trc20') return res.status(400).json({ error: 'Cette commande n\'est pas un paiement USDT.' });
    if (!usdtVerifier.isConfigured()) return res.status(503).json({ error: 'Vérification USDT indisponible. Un admin validera votre paiement.' });

    const dup = await Order.findOne({ _id: { $ne: order._id }, transactionHash, paymentStatus: 'confirmed' });
    if (dup) return res.status(409).json({ error: 'Ce hash de transaction a déjà été utilisé.' });

    const check = await usdtVerifier.verifyPayment({ txHash: transactionHash, expectedUsd: order.totalAmount });
    if (!check.ok) return res.status(402).json({ error: check.reason || 'Paiement USDT non confirmé.' });

    order.transactionHash = transactionHash;
    await order.save();
    const confirmed = await shopFulfill.confirmOrderPaid(order._id, { txRef: transactionHash, note: 'USDT on-chain auto' });
    res.json({ order: confirmed, confirmed: true, message: 'Paiement USDT confirmé. Robots débloqués !' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── AUTH: Verify iKeePay Mobile Money payment for an order ──────────
router.post('/orders/:id/verify-ikeepay', authenticate, async (req, res) => {
  try {
    const order = await Order.findOne({ _id: req.params.id, user: req.user._id });
    if (!order) return res.status(404).json({ error: 'Commande introuvable.' });
    if (order.paymentStatus === 'confirmed') {
      return res.json({ confirmed: true, order, message: 'Commande déjà confirmée !' });
    }
    const refsToTry = Array.from(new Set([order.ikeepayRef, order.ikeepayOrderId].filter(Boolean)));
    let check = { ok: false, status: 'pending' };
    for (const ref of refsToTry) {
      check = await ikeepayService.verifyTransaction(ref).catch(() => ({ ok: false, status: 'pending' }));
      if (check.ok || check.status === 'failed') break;
    }
    if (check.ok) {
      order.ikeepayRef = check.providerReference || order.ikeepayRef;
      await order.save();
      const confirmed = await shopFulfill.confirmOrderPaid(order._id, {
        txRef: check.providerReference || order.ikeepayRef,
        note: `Confirmé automatiquement via iKeePay H2H (${check.providerReference || order.ikeepayOrderId})`,
      });
      return res.json({ confirmed: true, order: confirmed, message: 'Paiement confirmé ! Robots débloqués et envoyés par email.' });
    }
    return res.json({
      confirmed: false,
      status: check.status || 'pending',
      message: check.status === 'failed' ? 'Paiement iKeePay échoué.' : 'Paiement en attente de validation sur votre téléphone.',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── AUTH: Download a purchased robot file ──────────────────────────
router.get(['/robots/:id/download', '/download/:id'], authenticate, async (req, res) => {
  try {
    const isAdminUser = ['admin', 'super_admin'].includes(req.user?.role) || req.user?.email === 'valdeslando15@gmail.com';
    if (!isAdminUser && req.user?.requiresEmailAuth) {
      return res.status(401).json({
        error: 'Authentification RoyalBot (Email & Mot de passe) requise avant de télécharger un robot, même si votre compte Deriv ou Binance est déjà connecté.',
        requireEmailAuth: true,
      });
    }
    const botId = req.params.id;
    let user = null;
    if (mongoose.connection.readyState === 1) {
      try { user = await User.findById(req.user._id).select('purchasedBots role email'); } catch (_) {}
    }
    if (!user) user = await fallbackStore.findUserById(req.user._id);

    let bot = null;
    if (mongoose.connection.readyState === 1) {
      try { bot = await Bot.findById(botId).select('name slug price billingCycle robotFile robotFileName robotFileType isUploaded'); } catch (_) {}
    }
    if (!bot) {
      bot = await fallbackStore.findShopRobotById(botId, true);
    }
    if (!bot || !bot.robotFile) return res.status(404).json({ error: 'Fichier robot indisponible. Contactez le support.' });

    const isFreeRobot = Number(bot.price || 0) === 0 || bot.billingCycle === 'free';
    const isSuperAdmin = req.user?.role === 'super_admin' || req.user?.role === 'admin' || req.user?.email === 'valdeslando15@gmail.com';
    const owns = isFreeRobot || isSuperAdmin || (user?.purchasedBots || []).some(b => String(b) === String(botId));
    if (!owns) return res.status(403).json({ error: 'Vous devez acheter ce robot avant de le télécharger.' });

    if (isFreeRobot && mongoose.connection.readyState === 1 && !(user?.purchasedBots || []).some(b => String(b) === String(botId))) {
      try {
        await User.findByIdAndUpdate(req.user._id, { $addToSet: { purchasedBots: botId } });
        await Bot.findByIdAndUpdate(botId, { $inc: { totalUsers: 1 } });
      } catch (_) {}
    }

    // robotFile est stocké en base64 (éventuellement préfixé data:...;base64,)
    const raw = String(bot.robotFile);
    const b64 = raw.includes(',') ? raw.split(',').pop() : raw;
    const buffer = Buffer.from(b64, 'base64');
    const filename = bot.robotFileName || `${bot.slug || 'robot'}.ex5`;

    res.setHeader('Content-Type', bot.robotFileType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${filename.replace(/"/g, '')}"`);
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── AUTH: Get user's orders ────────────────────────────────────────
router.get('/orders', authenticate, async (req, res) => {
  try {
    const orders = await Order.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .populate('items.bot', 'name slug icon color');
    res.json({ orders });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── AUTH: Get user's purchased robots ──────────────────────────────
router.get('/my-robots', authenticate, async (req, res) => {
  try {
    const user = await User.findById(req.user._id).populate('purchasedBots', '-robotFile');
    res.json({ robots: user.purchasedBots || [] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
