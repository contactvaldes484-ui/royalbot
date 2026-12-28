const User = require('../models/User');
const SecurityLog = require('../models/SecurityLog');
const fallbackStore = require('../services/RuntimeFallbackStore');

// Extract real IP from request (supports proxies)
function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return req.headers['x-real-ip'] || req.connection?.remoteAddress || req.socket?.remoteAddress || 'unknown';
}

// ─── Attach client IP on REGISTER (no IP-based account blocking) ─────
async function checkRegistrationSecurity(req, res, next) {
  try {
    req.clientIp = getClientIp(req);
    next();
  } catch (err) {
    console.error('Security middleware error (register):', err.message);
    next();
  }
}

// ─── Attach client IP on LOGIN (no IP-based account blocking) ────────
// Mobile networks (4G/5G CGNAT), VPNs, and multi-device users change IPs frequently.
async function checkLoginSecurity(req, res, next) {
  try {
    req.clientIp = getClientIp(req);
    next();
  } catch (err) {
    console.error('Security middleware error (login):', err.message);
    next();
  }
}

// ─── Record IP after successful auth ────────────────────────────────
async function recordLoginIp(userId, ip) {
  try {
    const user = await User.findById(userId);
    if (!user) return;

    const updates = {
      lastLoginIp: ip,
      ipLocked: false,
      securityFlags: 0,
    };

    if (!user.registrationIp) {
      updates.registrationIp = ip;
    }

    if (!user.allowedIps || !user.allowedIps.includes(ip)) {
      updates.$addToSet = { allowedIps: ip };
    }

    await User.findByIdAndUpdate(userId, updates);

    await SecurityLog.create({
      user: userId,
      email: user.email,
      ip,
      action: 'login',
      details: `Successful login from ${ip}`,
    });
  } catch (err) {
    console.error('Record login IP error:', err.message);
  }
}

// ─── Record IP on registration ──────────────────────────────────────
async function recordRegistrationIp(userId, ip) {
  try {
    await User.findByIdAndUpdate(userId, {
      registrationIp: ip,
      lastLoginIp: ip,
      ipLocked: false,
      $addToSet: { allowedIps: ip }
    });

    const user = await User.findById(userId);
    await SecurityLog.create({
      user: userId,
      email: user?.email || '',
      ip,
      action: 'register',
      details: `New registration from ${ip}`,
    });
  } catch (err) {
    console.error('Record registration IP error:', err.message);
  }
}

module.exports = {
  getClientIp,
  checkRegistrationSecurity,
  checkLoginSecurity,
  recordLoginIp,
  recordRegistrationIp,
};
