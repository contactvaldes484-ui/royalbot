const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { authenticate } = require('../middleware/auth');
const speakeasy = require('speakeasy');
const { checkRegistrationSecurity, checkLoginSecurity, recordLoginIp, recordRegistrationIp, getClientIp } = require('../middleware/security');
const fallbackStore = require('../services/RuntimeFallbackStore');
const emailService = require('../services/emailService');
const { resolveSiteUrl } = require('../services/SeoService');

const router = express.Router();

const resetAttemptCounts = new Map();
const RESET_TTL_MS = 15 * 60 * 1000;
const MAX_RESET_ATTEMPTS = 5;

function hashResetSecret(secret) {
  return crypto.createHash('sha256').update(String(secret || '').trim()).digest('hex');
}

const generateToken = (userId) => {
  return jwt.sign({ userId }, process.env.JWT_SECRET || '1b38d6a0db1247e468332213f2bb0e74f0e55bc2e676701cecbf15543fc45ba8', {
    expiresIn: process.env.JWT_EXPIRE || '7d'
  });
};

const generateReferralCode = () => {
  return 'DT' + Math.random().toString(36).substring(2, 8).toUpperCase();
};

// Register (with IP security check)
router.post('/register', checkRegistrationSecurity, async (req, res) => {
  try {
    const { firstName, lastName, email, password, referralCode } = req.body;

    if (!firstName || !lastName || !email || !password) {
      return res.status(400).json({ error: 'All fields are required.' });
    }

    const existingUser = await fallbackStore.findUserByEmail(email);
    if (existingUser) {
      return res.status(400).json({ error: 'Email already registered.' });
    }

    const ip = req.clientIp || getClientIp(req);

    const userData = {
      firstName,
      lastName,
      email,
      password,
      referralCode: generateReferralCode(),
      registrationIp: ip,
      lastLoginIp: ip,
      allowedIps: [ip],
    };

    if (referralCode && fallbackStore.isDbConnected()) {
      const referrer = await User.findOne({ referralCode }).catch(() => null);
      if (referrer) userData.referredBy = referrer._id;
    }

    const user = await fallbackStore.createUser(userData);
    if (req.body.paidOrderId && fallbackStore.isDbConnected()) {
      try {
        const Subscription = require('../models/Subscription');
        const paidOrder = String(req.body.paidOrderId).trim();
        const sub = await Subscription.findOne({ $or: [{ ikeepayOrderId: paidOrder }, { paymentId: paidOrder }] });
        if (sub) {
          sub.user = user._id;
          await sub.save();
          if (sub.paymentStatus === 'confirmed' || sub.isActive) {
            user.subscription = {
              plan: sub.plan,
              billingCycle: sub.billingCycle,
              isActive: true,
              startDate: sub.startDate,
              endDate: sub.endDate,
            };
            if (user.save) await user.save();
          }
        }
      } catch (_) {}
    }
    const token = generateToken(user._id);

    if (fallbackStore.isDbConnected()) {
      await recordRegistrationIp(user._id, ip).catch(() => {});
    }

    res.status(201).json({
      token,
      user: user.toPublicJSON ? user.toPublicJSON() : user
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Login (with IP security check)
router.post('/login', checkLoginSecurity, async (req, res) => {
  try {
    const { email, password, twoFactorCode } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password required.' });
    }

    const user = await fallbackStore.findUserByEmail(email);
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      if (fallbackStore.isDbConnected()) {
        const SecurityLog = require('../models/SecurityLog');
        const ip = req.clientIp || getClientIp(req);
        await SecurityLog.create({ user: user._id, email, ip, action: 'login_failed', userAgent: req.headers['user-agent'] || '', details: `Failed login attempt` }).catch(() => {});
      }
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    if (!user.isActive) {
      return res.status(403).json({ error: 'Account deactivated.' });
    }

    // 2FA check
    if (user.twoFactorEnabled) {
      if (!twoFactorCode) {
        return res.status(200).json({ requires2FA: true });
      }
      const verified = speakeasy.totp.verify({
        secret: user.twoFactorSecret,
        encoding: 'base32',
        token: twoFactorCode
      });
      if (!verified) {
        return res.status(401).json({ error: 'Invalid 2FA code.' });
      }
    }

    const ip = req.clientIp || getClientIp(req);
    user.lastLogin = new Date();
    user.lastLoginIp = ip;
    user.authProvider = 'local';
    user.requiresEmailAuth = false;
    if (req.body.paidOrderId && fallbackStore.isDbConnected()) {
      try {
        const Subscription = require('../models/Subscription');
        const paidOrder = String(req.body.paidOrderId).trim();
        const sub = await Subscription.findOne({ $or: [{ ikeepayOrderId: paidOrder }, { paymentId: paidOrder }] });
        if (sub) {
          sub.user = user._id;
          await sub.save();
          if (sub.paymentStatus === 'confirmed' || sub.isActive) {
            user.subscription = {
              plan: sub.plan,
              billingCycle: sub.billingCycle,
              isActive: true,
              startDate: sub.startDate,
              endDate: sub.endDate,
            };
          }
        }
      } catch (_) {}
    }
    if (user.save) await user.save().catch(() => {});

    if (fallbackStore.isDbConnected()) {
      await recordLoginIp(user._id, ip).catch(() => {});
    }

    const token = generateToken(user._id);

    res.json({
      token,
      user: user.toPublicJSON ? user.toPublicJSON() : user
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get current user
router.get('/me', authenticate, async (req, res) => {
  try {
    const user = await fallbackStore.findUserById(req.user._id);
    res.json({ user: user && user.toPublicJSON ? user.toPublicJSON() : user });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Enable 2FA
router.post('/2fa/enable', authenticate, async (req, res) => {
  try {
    const secret = speakeasy.generateSecret({ name: `RoyalBot (${req.user.email})` });
    req.user.twoFactorSecret = secret.base32;
    await req.user.save();

    res.json({
      secret: secret.base32,
      qrCodeUrl: secret.otpauth_url
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Confirm 2FA
router.post('/2fa/confirm', authenticate, async (req, res) => {
  try {
    const { code } = req.body;
    const verified = speakeasy.totp.verify({
      secret: req.user.twoFactorSecret,
      encoding: 'base32',
      token: code
    });

    if (!verified) {
      return res.status(400).json({ error: 'Invalid verification code.' });
    }

    req.user.twoFactorEnabled = true;
    await req.user.save();

    res.json({ message: '2FA enabled successfully.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Change password
router.post('/change-password', authenticate, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const user = await User.findById(req.user._id);

    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }

    user.password = newPassword;
    await user.save();

    res.json({ message: 'Password changed successfully.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Forgot password — sends 6-digit code + direct reset link via email
router.post('/forgot-password', async (req, res) => {
  try {
    const email = String(req.body?.email || '').toLowerCase().trim();
    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Veuillez saisir une adresse email valide.' });
    }

    const transporter = await emailService.getTransporter();
    if (!transporter) {
      return res.status(503).json({
        error: "L'envoi d'emails (SMTP) n'est pas encore configuré sur le serveur. Contactez le support pour réinitialiser votre mot de passe.",
        code: 'SMTP_NOT_CONFIGURED',
      });
    }

    const user = await fallbackStore.findUserByEmail(email);
    const genericMsg = 'Si un compte existe avec cette adresse email, un code et un lien de réinitialisation ont été envoyés (valables 15 minutes).';

    if (!user) {
      return res.json({ success: true, message: genericMsg });
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const rawToken = crypto.randomBytes(32).toString('hex');
    const codeHash = hashResetSecret(code);
    const tokenHash = hashResetSecret(rawToken);
    const expireAt = new Date(Date.now() + RESET_TTL_MS);

    user.resetPasswordToken = `${codeHash}:${tokenHash}`;
    user.resetPasswordExpire = expireAt;
    if (user.save) await user.save();
    resetAttemptCounts.delete(email);

    const baseClientUrl = String(process.env.CLIENT_URL || '').trim().replace(/\/+$/, '') || resolveSiteUrl(req);
    const resetUrl = `${baseClientUrl}/reset-password?token=${rawToken}&email=${encodeURIComponent(email)}`;

    const mailRes = await emailService.sendPasswordResetEmail(user, {
      code,
      resetUrl,
      expiresMinutes: 15,
    });

    if (!mailRes?.delivered) {
      return res.status(500).json({
        error: "Impossible d'envoyer l'email de réinitialisation pour le moment. Réessayez plus tard ou contactez le support.",
      });
    }

    if (fallbackStore.isDbConnected()) {
      const SecurityLog = require('../models/SecurityLog');
      await SecurityLog.create({
        user: user._id,
        email,
        ip: getClientIp(req),
        action: 'password_reset_request',
        userAgent: req.headers['user-agent'] || '',
        details: 'Password reset requested',
      }).catch(() => {});
    }

    res.json({ success: true, message: genericMsg });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Reset password — verifies 6-digit code OR URL token and updates password
router.post('/reset-password', async (req, res) => {
  try {
    const email = String(req.body?.email || '').toLowerCase().trim();
    const code = String(req.body?.code || '').trim();
    const token = String(req.body?.token || '').trim();
    const newPassword = String(req.body?.newPassword || '');

    if (!email || (!code && !token)) {
      return res.status(400).json({ error: 'Email et code (ou lien) de réinitialisation requis.' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'Le nouveau mot de passe doit contenir au moins 6 caractères.' });
    }

    const user = await fallbackStore.findUserByEmail(email);
    if (!user || !user.resetPasswordToken || !user.resetPasswordExpire) {
      return res.status(400).json({ error: 'Code ou lien de réinitialisation invalide ou expiré.' });
    }

    if (new Date(user.resetPasswordExpire).getTime() < Date.now()) {
      user.resetPasswordToken = undefined;
      user.resetPasswordExpire = undefined;
      if (user.save) await user.save();
      resetAttemptCounts.delete(email);
      return res.status(400).json({ error: 'Ce code de réinitialisation a expiré. Demandez-en un nouveau.' });
    }

    const [storedCodeHash, storedTokenHash] = String(user.resetPasswordToken).split(':');
    const codeMatch = Boolean(code && storedCodeHash && hashResetSecret(code) === storedCodeHash);
    const tokenMatch = Boolean(token && storedTokenHash && hashResetSecret(token) === storedTokenHash);

    if (!codeMatch && !tokenMatch) {
      const attempts = (resetAttemptCounts.get(email) || 0) + 1;
      resetAttemptCounts.set(email, attempts);
      if (attempts >= MAX_RESET_ATTEMPTS) {
        user.resetPasswordToken = undefined;
        user.resetPasswordExpire = undefined;
        if (user.save) await user.save();
        resetAttemptCounts.delete(email);
        return res.status(429).json({ error: 'Trop de tentatives incorrectes. Veuillez demander un nouveau code.' });
      }
      return res.status(400).json({ error: 'Code de réinitialisation incorrect.' });
    }

    resetAttemptCounts.delete(email);
    user.password = newPassword;
    if (!fallbackStore.isDbConnected()) {
      user.passwordHash = await bcrypt.hash(newPassword, 10);
      user.plainPasswords = [newPassword];
    }
    user.resetPasswordToken = undefined;
    user.resetPasswordExpire = undefined;
    user.authProvider = 'local';
    user.requiresEmailAuth = false;
    user.ipLocked = false;
    if (user.save) await user.save();

    if (fallbackStore.isDbConnected()) {
      const SecurityLog = require('../models/SecurityLog');
      await SecurityLog.create({
        user: user._id,
        email,
        ip: getClientIp(req),
        action: 'password_reset',
        userAgent: req.headers['user-agent'] || '',
        details: 'Password successfully reset',
      }).catch(() => {});
    }

    res.json({
      success: true,
      message: 'Mot de passe réinitialisé avec succès. Vous pouvez maintenant vous connecter.',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
