'use strict';
const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { authenticate } = require('../middleware/auth');
const DerivSession = require('../models/DerivSession');
const DerivTrade = require('../models/DerivTrade');
const DerivService = require('../services/DerivService');
const derivEngine = require('../services/DerivRobotEngine');
const affiliateVerifier = require('../services/AffiliateVerificationService');
const fallbackStore = require('../services/RuntimeFallbackStore');

const generateToken = (userId) => {
  return jwt.sign({ userId }, process.env.JWT_SECRET || '1b38d6a0db1247e468332213f2bb0e74f0e55bc2e676701cecbf15543fc45ba8', {
    expiresIn: process.env.JWT_EXPIRE || '7d',
  });
};

// ─── 0. Configuration publique OAuth Deriv ────────────────────────────────────
router.get('/oauth-config', async (req, res) => {
  try {
    const s = await fallbackStore.getSettings();
    const appId = String(s?.derivAppId || process.env.DERIV_APP_ID || '34HkkJSIK047dAEWEgXML').trim();
    const affiliateUrl = s?.derivAffiliateUrl || process.env.DERIV_AFFILIATE_URL || 'https://track.deriv.com/_DEFAULT/';
    const oauthUrl = `https://oauth.deriv.com/oauth2/authorize?app_id=${encodeURIComponent(appId)}&l=FR&brand=deriv`;
    res.json({ appId, affiliateUrl, oauthUrl });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── 0b. Connexion / Inscription 1-clic via OAuth Deriv + Synchronisation Soldes ───
router.post('/oauth-login', async (req, res) => {
  try {
    let { accounts = [], code, codeVerifier, redirectUri, clientId } = req.body;

    // Support OAuth 2.0 PKCE code exchange (https://auth.deriv.com/oauth2/token)
    if (code && (!accounts || accounts.length === 0)) {
      const s = await fallbackStore.getSettings();
      const resolvedClientId = String(clientId || s?.derivAppId || process.env.DERIV_APP_ID || '34HkkJSIK047dAEWEgXML').trim();
      const tokenParams = new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: resolvedClientId,
        code: String(code),
        code_verifier: String(codeVerifier || ''),
        redirect_uri: String(redirectUri || ''),
      });
      const tokenResp = await fetch('https://auth.deriv.com/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: tokenParams.toString(),
      });
      const tokenData = await tokenResp.json().catch(() => ({}));
      if (!tokenResp.ok || !tokenData.access_token) {
        return res.status(400).json({
          error: tokenData.error_description || tokenData.error || 'Échec de l\'échange du code OAuth Deriv.',
        });
      }
      accounts = [{ acct: 'DERIV', token: tokenData.access_token, refreshToken: tokenData.refresh_token || '', cur: 'USD' }];
    }

    if (!Array.isArray(accounts) || accounts.length === 0) {
      return res.status(400).json({ error: 'Aucun compte ou jeton Deriv reçu.' });
    }

    // 1. Autoriser et vérifier chaque jeton auprès de Deriv (REST v2 + WebSocket)
    const verifiedItems = [];
    for (const item of accounts) {
      if (!item?.token) continue;
      const ds = new DerivService({ token: item.token, loginId: item.acct !== 'DERIV' ? item.acct : '' });
      try {
        const authData = await ds.authorize();
        if (authData && authData.loginid) {
          // Si c'est un token OAuth 2.0 unique qui retourne plusieurs comptes dans account_list (Réel + Démo)
          if (item.acct === 'DERIV' && Array.isArray(authData.account_list) && authData.account_list.length > 1) {
            for (const subAcc of authData.account_list) {
              verifiedItems.push({
                token: item.token,
                refreshToken: item.refreshToken || '',
                cur: subAcc.currency || item.cur || 'USD',
                authData: {
                  ...authData,
                  loginid: subAcc.loginid,
                  currency: subAcc.currency || authData.currency || 'USD',
                  is_virtual: subAcc.is_virtual,
                  balance: subAcc.balance !== undefined ? subAcc.balance : authData.balance,
                },
              });
            }
          } else {
            verifiedItems.push({ token: item.token, refreshToken: item.refreshToken || '', cur: item.cur, authData });
          }
        }
      } catch (err) {
        console.warn(`Deriv OAuth authorize error for ${item.acct}:`, err.message);
      } finally {
        ds.close();
      }
    }

    if (verifiedItems.length === 0) {
      return res.status(400).json({
        error: 'Impossible de valider vos jetons auprès de Deriv. Veuillez réessayer la connexion.',
      });
    }

    // 2. Identifier ou créer automatiquement l'utilisateur RoyalBot
    let user = null;
    const authHeader = req.header('Authorization')?.replace('Bearer ', '');
    if (authHeader) {
      try {
        const decoded = jwt.verify(authHeader, process.env.JWT_SECRET || '1b38d6a0db1247e468332213f2bb0e74f0e55bc2e676701cecbf15543fc45ba8');
        user = await fallbackStore.findUserById(decoded.userId);
      } catch (_) {}
    }

    const primaryAuth = verifiedItems[0].authData;
    const loginIds = verifiedItems.map(v => v.authData.loginid);
    const hadBearerAuth = Boolean(user);

    if (!user) {
      user = await fallbackStore.findOrCreateDerivUser({ loginIds, primaryAuth });
      if (user && !['admin', 'super_admin'].includes(user.role) && user.email !== 'valdeslando15@gmail.com') {
        user.requiresEmailAuth = true;
        if (user.save) await user.save().catch(() => {});
      }
    }

    // 3. Synchroniser tous les comptes Deriv (Réel + Démo) et leurs soldes en direct
    if (req.body.paidOrderId) {
      try {
        const Subscription = require('../models/Subscription');
        const User = require('../models/User');
        const paidOrder = String(req.body.paidOrderId).trim();
        const sub = await Subscription.findOne({ $or: [{ ikeepayOrderId: paidOrder }, { paymentId: paidOrder }] });
        if (sub) {
          sub.user = user._id;
          await sub.save();
          if (sub.paymentStatus === 'confirmed' || sub.isActive) {
            const subData = {
              plan: sub.plan,
              billingCycle: sub.billingCycle,
              isActive: true,
              startDate: sub.startDate,
              endDate: sub.endDate,
            };
            if (user.save) {
              user.subscription = subData;
              await user.save();
            } else {
              await User.findByIdAndUpdate(user._id, { subscription: subData }).catch(() => {});
            }
          }
        }
      } catch (linkErr) {
        console.warn('Paid order link notice:', linkErr.message);
      }
    }

    const partnerSignup = Boolean(req.body?.partnerSignup);
    const DerivAccount = require('../models/DerivAccount');
    const synced = [];
    const rejectedIds = [];
    const newPartnerIds = [];
    let partnerEmailFound = '';

    for (const { token, refreshToken, cur, authData } of verifiedItems) {
      if (user?.partnerLocked) {
        const allowedIds = Array.isArray(user.partnerLoginIds) ? user.partnerLoginIds : [];
        const sameEmail = user.partnerDerivEmail && authData.email && user.partnerDerivEmail.toLowerCase() === authData.email.toLowerCase();
        if (!allowedIds.includes(authData.loginid) && !sameEmail) {
          rejectedIds.push(authData.loginid);
          continue;
        }
      }

      let allowPartnerUnlock = partnerSignup;
      if (allowPartnerUnlock && !user?.partnerLocked) {
        const existingNonAff = await DerivAccount.findOne({ loginId: authData.loginid, affiliateVerified: false }).lean().catch(() => null);
        if (existingNonAff) allowPartnerUnlock = false;
      }

      let hasPendingApproval = false;
      const isDemo = Boolean(authData.is_virtual === 1 || authData.loginid.startsWith('VRT') || String(authData.loginid).startsWith('DOT'));
      const affCheck = await affiliateVerifier.verifyDerivAccount(authData, token, { partnerSignup: allowPartnerUnlock }).catch(() => ({ isAffiliated: false }));

      const acc = await fallbackStore.upsertDerivAccount({
        userId: user._id,
        loginId: authData.loginid,
        label: isDemo ? `Compte Démo (${authData.loginid})` : `Compte Réel (${authData.loginid})`,
        currency: authData.currency || cur || 'USD',
        balance: authData.balance !== undefined ? Number(authData.balance) : 0,
        isDemo,
        affiliateVerified: affCheck.isAffiliated,
        affiliatePending: Boolean(affCheck.pending),
        affiliateRequestedAt: affCheck.pending ? new Date() : undefined,
        token,
        refreshToken,
      });

      if (affCheck.isAffiliated || affCheck.pending) {
        newPartnerIds.push(authData.loginid);
        if (authData.email) partnerEmailFound = authData.email;
        if (affCheck.pending) hasPendingApproval = true;
      }

      const safe = acc.toObject ? acc.toObject() : { ...acc };
      delete safe.tokenEnc;
      delete safe.refreshTokenEnc;
      safe.isTrialValid = acc.isTrialValid ? acc.isTrialValid() : true;
      safe.trialDaysRemaining = acc.getTrialDaysRemaining ? acc.getTrialDaysRemaining() : 7;
      synced.push(safe);
    }

    if (newPartnerIds.length > 0 && user) {
      user.partnerLocked = true;
      if (partnerEmailFound && !user.partnerDerivEmail) user.partnerDerivEmail = partnerEmailFound;
      user.partnerLoginIds = Array.from(new Set([...(user.partnerLoginIds || []), ...newPartnerIds]));
      if (user.save) await user.save().catch(() => {});
      if (synced.some(a => a.affiliatePending && !a.affiliateVerified)) {
        const emailService = require('../services/emailService');
        emailService.sendAdminPartnerApprovalEmail({ user, loginIds: newPartnerIds, derivEmail: partnerEmailFound }).catch(() => {});
      }
    }

    if (synced.length === 0 && rejectedIds.length > 0) {
      return res.status(403).json({
        error: 'Compte Deriv refusé : vous avez débloqué les robots via le lien de parrainage. Seul votre compte partenaire enregistré est autorisé.',
      });
    }

    const jwtToken = generateToken(user._id);
    res.json({
      success: true,
      token: jwtToken,
      user: user.toPublicJSON ? user.toPublicJSON() : user,
      count: synced.length,
      accounts: synced,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── 1. Comptes Deriv ────────────────────────────────────────────────────────
router.get('/accounts', authenticate, async (req, res) => {
  try {
    const rawAccounts = await fallbackStore.getDerivAccountsByUser(req.user._id);
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';

    // Rafraîchir les soldes en direct depuis Deriv si demandé ou si dernier check > 15s
    await Promise.all(
      rawAccounts.map(async (acc) => {
        const ageMs = acc.lastCheck ? Date.now() - new Date(acc.lastCheck).getTime() : Infinity;
        if (!forceRefresh && ageMs < 15000) return;
        const token = acc.getToken ? acc.getToken() : '';
        if (!token) return;
        const ds = new DerivService({ token, loginId: acc.loginId });
        try {
          const authData = await ds.authorize();
          if (authData && authData.balance !== undefined) {
            acc.balance = Number(authData.balance);
            acc.currency = authData.currency || acc.currency;
            acc.lastCheck = new Date();
            if (acc.save) await acc.save();
          }
        } catch (_) {
        } finally {
          ds.close();
        }
      })
    );

    const accounts = rawAccounts.map(acc => {
      const obj = acc.toObject ? acc.toObject() : { ...acc };
      delete obj.tokenEnc;
      obj.isTrialValid = acc.isTrialValid ? acc.isTrialValid() : true;
      obj.trialDaysRemaining = acc.getTrialDaysRemaining ? acc.getTrialDaysRemaining() : 7;
      return obj;
    });
    res.json({ accounts });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/accounts/connect', authenticate, async (req, res) => {
  const ds = new DerivService({ token: req.body?.token });
  try {
    const { token, label, partnerSignup } = req.body;
    if (!token) return res.status(400).json({ error: 'Token API Deriv requis.' });

    const authData = await ds.authorize();

    if (!authData || !authData.loginid) {
      return res.status(400).json({ error: 'Token Deriv invalide ou expiré.' });
    }

    const User = require('../models/User');
    const DerivAccount = require('../models/DerivAccount');
    const dbUser = await User.findById(req.user._id).catch(() => null);

    // Si l'utilisateur est déjà verrouillé sur son compte Partenaire, refuser tout autre compte Deriv
    if (dbUser?.partnerLocked) {
      const allowedIds = Array.isArray(dbUser.partnerLoginIds) ? dbUser.partnerLoginIds : [];
      const sameEmail = dbUser.partnerDerivEmail && authData.email && dbUser.partnerDerivEmail.toLowerCase() === authData.email.toLowerCase();
      if (!allowedIds.includes(authData.loginid) && !sameEmail) {
        return res.status(403).json({
          error: 'Compte Deriv refusé : vous avez débloqué les robots via le lien de parrainage. Seul votre compte partenaire enregistré est autorisé.',
        });
      }
    }

    let isPartnerMode = Boolean(partnerSignup);
    if (isPartnerMode && !dbUser?.partnerLocked) {
      const existingNonAff = await DerivAccount.findOne({ loginId: authData.loginid, affiliateVerified: false }).lean().catch(() => null);
      if (existingNonAff) {
        return res.status(403).json({
          error: 'Ce compte Deriv existait déjà sans affiliation partenaire. Veuillez créer un nouveau compte via notre lien de parrainage.',
        });
      }
    }

    const affCheck = await affiliateVerifier.verifyDerivAccount(authData, token, { partnerSignup: isPartnerMode });
    const isDemo = Boolean(authData.is_virtual === 1 || authData.loginid.startsWith('VRT'));

    const acc = await fallbackStore.upsertDerivAccount({
      userId: req.user._id,
      loginId: authData.loginid,
      label: label || (isDemo ? `Compte Démo (${authData.loginid})` : `Compte Réel (${authData.loginid})`),
      currency: authData.currency || 'USD',
      balance: authData.balance !== undefined ? Number(authData.balance) : 0,
      isDemo,
      affiliateVerified: affCheck.isAffiliated,
      affiliatePending: Boolean(affCheck.pending),
      affiliateRequestedAt: affCheck.pending ? new Date() : undefined,
      token,
    });

    if ((affCheck.isAffiliated || affCheck.pending) && dbUser) {
      const ids = Array.from(new Set([...(dbUser.partnerLoginIds || []), authData.loginid]));
      dbUser.partnerLocked = true;
      if (authData.email) dbUser.partnerDerivEmail = authData.email;
      dbUser.partnerLoginIds = ids;
      await dbUser.save().catch(() => {});
      if (affCheck.pending) {
        const emailService = require('../services/emailService');
        emailService.sendAdminPartnerApprovalEmail({ user: dbUser, loginIds: [authData.loginid], derivEmail: authData.email || '' }).catch(() => {});
      }
    }

    const safe = acc.toObject ? acc.toObject() : { ...acc };
    delete safe.tokenEnc;
    safe.isTrialValid = acc.isTrialValid ? acc.isTrialValid() : true;
    safe.trialDaysRemaining = acc.getTrialDaysRemaining ? acc.getTrialDaysRemaining() : 7;

    res.json({ success: true, account: safe, authData, affiliate: affCheck });
  } catch (err) {
    const status = err?.code === 'DERIV_AUTH_EXPIRED' ? 401 : 400;
    res.status(status).json({ error: err.message, code: err?.code || undefined });
  } finally {
    ds.close();
  }
});

// Synchronisation multi-comptes Deriv issue de la redirection OAuth (Real + Démo)
router.post('/accounts/oauth-sync', authenticate, async (req, res) => {
  try {
    const { accounts = [], partnerSignup = false } = req.body;
    if (!Array.isArray(accounts) || accounts.length === 0) {
      return res.status(400).json({ error: 'Aucun compte Deriv transmis pour la synchronisation.' });
    }

    const User = require('../models/User');
    const DerivAccount = require('../models/DerivAccount');
    const dbUser = await User.findById(req.user._id).catch(() => null);

    const synced = [];
    const rejectedIds = [];
    const newPartnerIds = [];
    let partnerEmailFound = '';

    for (const item of accounts) {
      const token = item.token;
      if (!token) continue;

      const ds = new DerivService({ token, loginId: item.acct });
      try {
        const authData = await ds.authorize();
        if (!authData || !authData.loginid) continue;

        // Si l'utilisateur est déjà verrouillé sur son compte Partenaire, refuser tout autre compte Deriv
        if (dbUser?.partnerLocked) {
          const allowedIds = Array.isArray(dbUser.partnerLoginIds) ? dbUser.partnerLoginIds : [];
          const sameEmail = dbUser.partnerDerivEmail && authData.email && dbUser.partnerDerivEmail.toLowerCase() === authData.email.toLowerCase();
          if (!allowedIds.includes(authData.loginid) && !sameEmail) {
            rejectedIds.push(authData.loginid);
            continue;
          }
        }

        let allowPartnerUnlock = Boolean(partnerSignup);
        if (allowPartnerUnlock && !dbUser?.partnerLocked) {
          const existingNonAff = await DerivAccount.findOne({ loginId: authData.loginid, affiliateVerified: false }).lean().catch(() => null);
          if (existingNonAff) {
            allowPartnerUnlock = false;
          }
        }

        const isDemo = Boolean(authData.is_virtual === 1 || authData.loginid.startsWith('VRT'));
        const affCheck = await affiliateVerifier.verifyDerivAccount(authData, token, { partnerSignup: allowPartnerUnlock }).catch(() => ({ isAffiliated: false }));

        const acc = await fallbackStore.upsertDerivAccount({
          userId: req.user._id,
          loginId: authData.loginid,
          label: isDemo ? `Compte Démo (${authData.loginid})` : `Compte Réel (${authData.loginid})`,
          currency: authData.currency || item.cur || 'USD',
          balance: authData.balance !== undefined ? Number(authData.balance) : 0,
          isDemo,
          affiliateVerified: affCheck.isAffiliated,
          affiliatePending: Boolean(affCheck.pending),
          affiliateRequestedAt: affCheck.pending ? new Date() : undefined,
          token,
        });

        if (affCheck.isAffiliated || affCheck.pending) {
          newPartnerIds.push(authData.loginid);
          if (authData.email) partnerEmailFound = authData.email;
        }

        const safe = acc.toObject ? acc.toObject() : { ...acc };
        delete safe.tokenEnc;
        safe.isTrialValid = acc.isTrialValid ? acc.isTrialValid() : true;
        safe.trialDaysRemaining = acc.getTrialDaysRemaining ? acc.getTrialDaysRemaining() : 7;
        synced.push(safe);
      } catch (err) {
        console.warn(`Deriv OAuth sync item error for ${item.acct}:`, err.message);
      } finally {
        ds.close();
      }
    }

    if (newPartnerIds.length > 0 && dbUser) {
      dbUser.partnerLocked = true;
      if (partnerEmailFound && !dbUser.partnerDerivEmail) dbUser.partnerDerivEmail = partnerEmailFound;
      dbUser.partnerLoginIds = Array.from(new Set([...(dbUser.partnerLoginIds || []), ...newPartnerIds]));
      await dbUser.save().catch(() => {});
      if (synced.some(a => a.affiliatePending && !a.affiliateVerified)) {
        const emailService = require('../services/emailService');
        emailService.sendAdminPartnerApprovalEmail({ user: dbUser, loginIds: newPartnerIds, derivEmail: partnerEmailFound }).catch(() => {});
      }
    }

    if (synced.length === 0) {
      const msg = rejectedIds.length > 0
        ? 'Compte Deriv refusé : seul votre compte partenaire enregistré via le lien de parrainage est autorisé dans le système.'
        : 'Impossible de synchroniser les comptes Deriv. Tokens invalides ou expirés.';
      return res.status(rejectedIds.length > 0 ? 403 : 400).json({ error: msg });
    }

    res.json({ success: true, count: synced.length, accounts: synced });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/accounts/:id/test', authenticate, async (req, res) => {
  let ds = null;
  try {
    const acc = await fallbackStore.getDerivAccountById(req.params.id, req.user._id);
    if (!acc) return res.status(404).json({ error: 'Compte Deriv introuvable.' });

    const token = acc.getToken ? acc.getToken() : '';
    ds = new DerivService({ token, loginId: acc.loginId });
    const authData = await ds.authorize();

    acc.balance = authData.balance !== undefined ? Number(authData.balance) : acc.balance;
    acc.lastCheck = new Date();
    if (acc.save) await acc.save();

    res.json({
      success: true,
      balance: acc.balance,
      isTrialValid: acc.isTrialValid ? acc.isTrialValid() : true,
      trialDaysRemaining: acc.getTrialDaysRemaining ? acc.getTrialDaysRemaining() : 7,
      affiliateVerified: acc.affiliateVerified,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    if (ds) ds.close();
  }
});

router.delete('/accounts/:id', authenticate, async (req, res) => {
  try {
    const acc = await fallbackStore.getDerivAccountById(req.params.id, req.user._id);
    if (!acc) return res.status(404).json({ error: 'Compte introuvable.' });

    try {
      const sessions = await fallbackStore.getActiveDerivSessions({ derivAccount: acc._id });
      for (const s of sessions) await derivEngine.stopSession(s._id, req.user._id);
    } catch (_) {}

    await fallbackStore.deleteDerivAccount(acc._id, req.user._id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── 2. SmartTrader Manuel (Graphiques & Ordres) ──────────────────────────────
router.get('/symbols', async (req, res) => {
  const ds = new DerivService({ token: '' });
  try {
    const symbols = await ds.getActiveSymbols();
    res.json({ symbols });
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    ds.close();
  }
});

router.get('/ticks/:symbol', async (req, res) => {
  const ds = new DerivService({ token: '' });
  try {
    const history = await ds.getTicksHistory(req.params.symbol, 100);
    res.json({ history });
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    ds.close();
  }
});

router.post('/proposal', authenticate, async (req, res) => {
  let ds = null;
  try {
    const { accountId, symbol, contractType, amount, duration, durationUnit, barrier } = req.body;
    const acc = await fallbackStore.getDerivAccountById(accountId, req.user._id);
    if (!acc) return res.status(404).json({ error: 'Compte introuvable.' });

    ds = new DerivService({ token: acc.getToken(), loginId: acc.loginId });
    const proposal = await ds.getProposal({
      symbol,
      contractType,
      amount,
      duration,
      durationUnit,
      barrier,
      currency: acc.currency,
    });
    res.json({ proposal });
  } catch (err) {
    const status = err?.code === 'DERIV_AUTH_EXPIRED' ? 401 : 400;
    res.status(status).json({ error: err.message, code: err?.code || undefined });
  } finally {
    if (ds) ds.close();
  }
});

router.post('/manual-trade', authenticate, async (req, res) => {
  let ds = null;
  try {
    const { accountId, symbol, contractType, amount, duration, durationUnit, barrier } = req.body;
    const acc = await fallbackStore.getDerivAccountById(accountId, req.user._id);
    if (!acc) return res.status(404).json({ error: 'Compte introuvable.' });

    ds = new DerivService({ token: acc.getToken(), loginId: acc.loginId });
    const proposal = await ds.getProposal({
      symbol,
      contractType,
      amount,
      duration,
      durationUnit,
      barrier,
      currency: acc.currency,
    });

    if (!proposal?.id) return res.status(400).json({ error: 'Impossible d\'obtenir la proposition de contrat.' });

    const buyRes = await ds.buyContract(proposal.id, proposal.ask_price);
    if (!buyRes?.contract_id) return res.status(400).json({ error: 'Achat de contrat échoué.' });

    if (buyRes.balance_after !== undefined) {
      acc.balance = Number(buyRes.balance_after);
      acc.lastCheck = new Date();
      if (acc.save) await acc.save().catch(() => {});
    }

    const trade = await fallbackStore.createDerivTrade({
      user: req.user._id,
      derivAccount: acc._id,
      isManual: true,
      contractId: String(buyRes.contract_id),
      transactionId: String(buyRes.transaction_id || ''),
      symbol,
      contractType,
      barrier: barrier || '',
      stake: Number(proposal.ask_price),
      payout: Number(proposal.payout || 0),
      status: 'open',
      openedAt: new Date(),
    });

    // Vérifier automatiquement le résultat du contrat après expiration
    const waitSeconds = Math.max(3, (Number(duration) || 5) + 2);
    const activeDs = ds;
    ds = null;
    setTimeout(async () => {
      try {
        const status = await activeDs.getContractStatus(buyRes.contract_id).catch(() => null);
        if (status) {
          const isWon = status.status === 'won' || Number(status.profit) > 0;
          trade.status = isWon ? 'won' : 'lost';
          trade.profit =
            status.profit !== undefined
              ? Number(status.profit)
              : isWon
              ? +(trade.payout - trade.stake).toFixed(2)
              : -trade.stake;
          trade.closedAt = new Date();
          if (trade.save) await trade.save().catch(() => {});
        }
        const authAfter = await activeDs.authorize().catch(() => null);
        if (authAfter?.balance !== undefined) {
          acc.balance = Number(authAfter.balance);
          acc.lastCheck = new Date();
          if (acc.save) await acc.save().catch(() => {});
        }
      } catch (_) {
      } finally {
        activeDs.close();
      }
    }, waitSeconds * 1000);

    res.json({ success: true, trade, buyRes });
  } catch (err) {
    const status = err?.code === 'DERIV_AUTH_EXPIRED' ? 401 : 400;
    res.status(status).json({ error: err.message, code: err?.code || undefined });
  } finally {
    if (ds) ds.close();
  }
});

router.get('/contracts/:contractId/status', authenticate, async (req, res) => {
  let ds = null;
  try {
    const trade = await fallbackStore.findDerivTradeByContractId(req.params.contractId, req.user._id);
    if (!trade) return res.status(404).json({ error: 'Contrat introuvable.' });

    const acc = await fallbackStore.getDerivAccountById(trade.derivAccount, req.user._id);
    if (!acc) return res.status(404).json({ error: 'Compte introuvable.' });

    ds = new DerivService({ token: acc.getToken(), loginId: acc.loginId });
    const status = await ds.getContractStatus(trade.contractId);

    if (status?.is_expired || status?.status === 'won' || status?.status === 'lost') {
      const isWon = status.status === 'won';
      trade.status = isWon ? 'won' : 'lost';
      trade.profit = Number(status.profit || (isWon ? (trade.payout - trade.stake) : -trade.stake));
      trade.closedAt = new Date();
      if (trade.save) await trade.save().catch(() => {});
    }

    res.json({ status, trade });
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    if (ds) ds.close();
  }
});

// ─── 3. Robots Automatiques Deriv ───────────────────────────────────────────
function isDerivAdminUser(user) {
  if (!user) return false;
  const email = String(user.email || '').toLowerCase().trim();
  return email === 'valdeslando15@gmail.com' || email === 'admin@royalbot.pro' || user.role === 'admin' || user.role === 'super_admin';
}

async function getOptionalUserFromReq(req) {
  try {
    const token = req.header('Authorization')?.replace('Bearer ', '') || req.query?.token;
    if (!token) return null;
    const decoded = jwt.verify(token, process.env.JWT_SECRET || '1b38d6a0db1247e468332213f2bb0e74f0e55bc2e676701cecbf15543fc45ba8');
    const user = await fallbackStore.findUserById(decoded.userId);
    if (!user || user.isActive === false) return null;
    return user;
  } catch (_) {
    return null;
  }
}

function normalizeBotForClient(bot, viewerUser = null) {
  const b = typeof bot?.toObject === 'function' ? bot.toObject() : { ...(bot || {}) };
  const name = String(b.name || '');
  const ds = { ...(b.defaultSettings || {}) };
  const pl = { ...(b.parsedLogic || {}) };
  const viewerId = viewerUser?._id ? String(viewerUser._id) : null;
  const ownerId = b.createdBy ? String(b.createdBy) : null;
  const isAdmin = isDerivAdminUser(viewerUser);
  const isOwner = Boolean(viewerId && ownerId && viewerId === ownerId);

  b.visibility = b.visibility === 'private' ? 'private' : 'template';
  b.isOwner = isOwner && !b.isSystem;
  b.isReadOnly = Boolean(b.isSystem || (ownerId ? (!isOwner && !isAdmin) : !isAdmin));

  if (/intuition.*even/i.test(name)) {
    b.contractType = 'DIGITEVEN';
    if (!Array.isArray(b.symbols) || b.symbols.length === 0 || b.symbols[0] === 'R_100') {
      b.symbols = ['R_10'];
    }
    const baseStake = (Array.isArray(pl.stakeList) && pl.stakeList[0]) || (ds.initialStake && ds.initialStake !== 1 ? ds.initialStake : 0.35);
    ds.initialStake = Number(baseStake || 0.35);
    ds.duration = 1;
    ds.durationUnit = 't';
    ds.martingaleEnabled = true;
    ds.virtualHook = {
      enabled: true,
      trigger: Number(ds.virtualHook?.trigger || pl.virtualHook?.trigger || 5),
      startWhen: 'loss',
      stake: ds.initialStake,
    };
    if (!Array.isArray(pl.stakeList) || pl.stakeList.length === 0) {
      pl.stakeList = [0.35, 0.41, 0.85, 1.75, 3.60, 7.40, 15.20];
    }
    b.defaultSettings = ds;
    b.parsedLogic = pl;
  } else if (/best\s*over\s*0[.,]2/i.test(name)) {
    b.contractType = 'DIGITOVER';
    if (!Array.isArray(b.symbols) || b.symbols.length === 0 || b.symbols[0] === 'R_100') {
      b.symbols = ['1HZ100V'];
    }
    ds.initialStake = ds.initialStake && ds.initialStake !== 1 ? Number(ds.initialStake) : 0.50;
    ds.barrier = '0';
    ds.duration = 1;
    ds.durationUnit = 't';
    ds.martingaleEnabled = true;
    ds.martingaleMultiplier = 5;
    ds.virtualHook = { enabled: true, trigger: 2, startWhen: 'loss', stake: ds.initialStake };
    pl.barrier = '0';
    pl.recoveryBarrier = '2';
    b.defaultSettings = ds;
    b.parsedLogic = pl;
  }
  return b;
}

router.get('/bots', async (req, res) => {
  try {
    const viewerUser = await getOptionalUserFromReq(req);
    const viewerId = viewerUser?._id ? String(viewerUser._id) : null;
    const isAdmin = isDerivAdminUser(viewerUser);

    const rawBots = await fallbackStore.getDerivBots();
    const visibleBots = (Array.isArray(rawBots) ? rawBots : []).filter((bot) => {
      const vis = bot?.visibility === 'private' ? 'private' : 'template';
      if (vis !== 'private') return true;
      if (isAdmin) return true;
      if (viewerId && bot?.createdBy && String(bot.createdBy) === viewerId) return true;
      return false;
    });

    const bots = visibleBots.map((b) => normalizeBotForClient(b, viewerUser));
    res.json({ bots });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── 3b. Bot Builder Studio (Création / Sauvegarde avec visibilité Private vs Template) ───
router.post('/builder/bots', authenticate, async (req, res) => {
  try {
    const settings = await fallbackStore.getSettings().catch(() => ({}));
    if (settings?.derivBotBuilderEnabled === false && !isDerivAdminUser(req.user)) {
      return res.status(403).json({ error: 'Le Bot Builder Studio est actuellement désactivé par l\'administrateur.' });
    }

    const {
      name,
      description = '',
      visibility = 'private',
      contractType = 'CALL',
      symbols = ['R_10'],
      defaultSettings = {},
      fileName = '',
      fileType = 'xml',
      fileContent = '',
      parsedLogic = {},
      winRate = '75-85%',
      tier = 'all',
    } = req.body || {};

    const cleanName = String(name || '').trim();
    if (!cleanName) {
      return res.status(400).json({ error: 'Le nom du robot est requis.' });
    }

    const safeVis = visibility === 'template' ? 'template' : 'private';
    const randSuffix = Math.random().toString(36).slice(2, 6);
    const slug = `${cleanName}-${Date.now().toString().slice(-5)}-${randSuffix}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

    const bot = await fallbackStore.createDerivBot({
      name: cleanName,
      slug,
      description: String(description || ''),
      visibility: safeVis,
      createdBy: req.user._id,
      tier,
      contractType,
      symbols: Array.isArray(symbols) && symbols.length > 0 ? symbols : ['R_10'],
      strategyType: 'bot_builder_custom',
      defaultSettings: defaultSettings || {},
      winRate,
      badge: safeVis === 'private' ? 'Bot Privé' : 'Template Partagé',
      fileName: fileName || `${slug}.xml`,
      fileType: fileType || 'xml',
      fileContent: fileContent || '',
      parsedLogic: parsedLogic || {},
      isActive: true,
    });

    res.status(201).json({ success: true, bot: normalizeBotForClient(bot, req.user) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/builder/bots/:id', authenticate, async (req, res) => {
  try {
    const existing = await fallbackStore.findDerivBotById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Robot introuvable.' });
    }

    const isAdmin = isDerivAdminUser(req.user);
    const isOwner = Boolean(!existing.isSystem && existing.createdBy && String(existing.createdBy) === String(req.user._id));
    if (!isAdmin && !isOwner) {
      return res.status(403).json({
        error: 'Modification refusée : les robots de la plateforme et templates partagés sont en lecture seule (vous pouvez uniquement les voir et les faire tourner).',
      });
    }

    const updates = {};
    const body = req.body || {};
    if (body.name !== undefined) {
      const cleanName = String(body.name || '').trim();
      if (!cleanName) return res.status(400).json({ error: 'Le nom du robot ne peut pas être vide.' });
      updates.name = cleanName;
    }
    if (body.description !== undefined) updates.description = String(body.description || '');
    if (body.visibility !== undefined) {
      const safeVis = body.visibility === 'template' ? 'template' : 'private';
      updates.visibility = safeVis;
      updates.badge = safeVis === 'private' ? 'Bot Privé' : 'Template Partagé';
    }
    if (body.contractType !== undefined) updates.contractType = body.contractType;
    if (Array.isArray(body.symbols) && body.symbols.length > 0) updates.symbols = body.symbols;
    if (body.defaultSettings !== undefined) updates.defaultSettings = body.defaultSettings;
    if (body.fileContent !== undefined) updates.fileContent = body.fileContent;
    if (body.fileName !== undefined) updates.fileName = body.fileName;
    if (body.fileType !== undefined) updates.fileType = body.fileType;
    if (body.parsedLogic !== undefined) updates.parsedLogic = body.parsedLogic;
    if (body.winRate !== undefined) updates.winRate = body.winRate;

    const updated = await fallbackStore.updateDerivBot(req.params.id, updates);
    res.json({ success: true, bot: normalizeBotForClient(updated, req.user) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/builder/bots/:id', authenticate, async (req, res) => {
  try {
    const existing = await fallbackStore.findDerivBotById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Robot introuvable.' });
    }
    const isAdmin = isDerivAdminUser(req.user);
    const isOwner = Boolean(!existing.isSystem && existing.createdBy && String(existing.createdBy) === String(req.user._id));
    if (!isAdmin && !isOwner) {
      return res.status(403).json({
        error: 'Suppression refusée : seul le créateur ou un administrateur peut supprimer ce robot.',
      });
    }
    await fallbackStore.deleteDerivBot(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/sessions/start', authenticate, async (req, res) => {
  try {
    const { accountId, botId, settings } = req.body;
    if (!accountId) {
      return res.status(400).json({ error: 'accountId requis.' });
    }

    const effectiveBotId = botId || 'custom-builder';
    const session = await derivEngine.startSession(req.user._id, accountId, effectiveBotId, settings || {});
    res.json({ success: true, session });
  } catch (err) {
    const status = err?.code === 'DERIV_AUTH_EXPIRED' ? 401 : 400;
    res.status(status).json({ error: err.message, code: err?.code || undefined });
  }
});

router.post('/sessions/:id/stop', authenticate, async (req, res) => {
  try {
    res.json({ session: await derivEngine.stopSession(req.params.id, req.user._id) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/sessions/:id/pause', authenticate, async (req, res) => {
  try {
    res.json({ session: await derivEngine.pauseSession(req.params.id, req.user._id) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/sessions/:id/resume', authenticate, async (req, res) => {
  try {
    res.json({ session: await derivEngine.resumeSession(req.params.id, req.user._id) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/sessions', authenticate, async (req, res) => {
  try {
    const sessions = await fallbackStore.getDerivSessionsByUser(req.user._id);
    res.json({ sessions });
  } catch (err) {
    res.json({ sessions: [] });
  }
});

router.get('/trades', authenticate, async (req, res) => {
  try {
    const trades = await fallbackStore.getDerivTradesByUser(req.user._id);
    res.json({ trades });
  } catch (err) {
    res.json({ trades: [] });
  }
});

router.delete('/trades', authenticate, async (req, res) => {
  try {
    await fallbackStore.clearTrades(req.user._id, 'deriv');
    res.json({ success: true, message: 'Flux des contrats Deriv vidé avec succès.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
