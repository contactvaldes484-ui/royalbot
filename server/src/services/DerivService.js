'use strict';
const WebSocket = require('ws');

const PUBLIC_OPTIONS_WS_URL = 'wss://api.derivws.com/trading/v1/options/ws/public';
const _activeSymbolsCache = { data: null, ts: 0 };
const _contractsForCache = new Map(); // `${symbol}:${currency}` -> { data, ts }

class DerivService {
  constructor({ token, refreshToken, loginId, appId, wsUrl, onTokenRefreshed, persistent = false } = {}) {
    this.token = token;
    this.refreshToken = refreshToken || '';
    this.loginId = loginId || '';
    this.appId = appId || process.env.DERIV_APP_ID || '34HkkJSIK047dAEWEgXML';
    this.customWsUrl = wsUrl || process.env.DERIV_WS_URL || '';
    this.onTokenRefreshed = typeof onTokenRefreshed === 'function' ? onTokenRefreshed : null;
    this.persistent = Boolean(persistent);
    this._ws = null;
    this._connectingPromise = null;
    this._isAuthorized = false;
    this._isOtpSocket = false;
    this._isPublicOptionsSocket = false;
    this._authData = null;
    this._reqCounter = 1;
    this._pending = new Map(); // req_id -> { resolve, reject, timeout }
    this._idleTimer = null;
    this._heartbeatTimer = null;
    this._lastRestStatus = null;
    this._lastRestError = '';
    this._didRefreshToken = false;
  }

  _startHeartbeat() {
    this._stopHeartbeat();
    if (!this.persistent) return;
    this._heartbeatTimer = setInterval(() => {
      if (this._ws && this._ws.readyState === WebSocket.OPEN) {
        try {
          this._ws.send(JSON.stringify({ ping: 1 }));
        } catch (_) {}
      } else {
        this._stopHeartbeat();
      }
    }, 25000);
  }

  _stopHeartbeat() {
    if (this._heartbeatTimer) {
      clearInterval(this._heartbeatTimer);
      this._heartbeatTimer = null;
    }
  }

  _resetIdleTimer() {
    if (this._idleTimer) clearTimeout(this._idleTimer);
    // Les connexions persistantes de robots utilisent le heartbeat ping (25s) au lieu de couper après 30s
    if (this.persistent) return;
    this._idleTimer = setTimeout(() => {
      this.close();
    }, 30000);
  }

  close() {
    this._stopHeartbeat();
    if (this._idleTimer) {
      clearTimeout(this._idleTimer);
      this._idleTimer = null;
    }
    if (this._ws) {
      try {
        this._ws.close();
      } catch (_) {}
      this._ws = null;
    }
    this._connectingPromise = null;
    this._isAuthorized = false;
    this._isOtpSocket = false;
    this._isPublicOptionsSocket = false;
  }

  async _resolveConfig() {
    if (this._resolved) return;
    try {
      const fallbackStore = require('./RuntimeFallbackStore');
      const s = await fallbackStore.getSettings();
      if (s && s.derivAppId && String(s.derivAppId).trim()) {
        this.appId = String(s.derivAppId).trim();
      }
      if (s && s.derivWsUrl && String(s.derivWsUrl).trim()) {
        this.customWsUrl = String(s.derivWsUrl).trim();
      }
    } catch (_) {}
    this._resolved = true;
  }

  async _refreshOAuthToken() {
    if (!this.refreshToken || this._didRefreshToken) return false;
    this._didRefreshToken = true;
    await this._resolveConfig();
    try {
      const params = new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: String(this.appId || '34HkkJSIK047dAEWEgXML').trim(),
        refresh_token: String(this.refreshToken).trim(),
      });
      const resp = await fetch('https://auth.deriv.com/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.access_token) return false;

      this.token = data.access_token;
      if (data.refresh_token) this.refreshToken = data.refresh_token;
      if (this.onTokenRefreshed) {
        try {
          await this.onTokenRefreshed({
            accessToken: this.token,
            refreshToken: this.refreshToken,
          });
        } catch (_) {}
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  _buildV2Headers() {
    const headers = {
      Authorization: `Bearer ${this.token}`,
      Accept: 'application/json',
    };
    // Selon la doc officielle Deriv: Deriv-App-ID est requis pour les PATs, pas pour les tokens OAuth 2.0 (ory_at_...)
    if (!String(this.token).startsWith('ory_at_') && this.appId) {
      headers['Deriv-App-ID'] = String(this.appId);
    }
    return headers;
  }

  /**
   * Récupère les comptes Options v1 via REST (GET https://api.derivws.com/trading/v1/options/accounts)
   * Compatible avec les tokens OAuth 2.0 (ory_at_...) et les PATs Deriv v2
   */
  async fetchV2Accounts(allowRefresh = true) {
    await this._resolveConfig();
    if (!this.token) return null;

    try {
      const resp = await fetch('https://api.derivws.com/trading/v1/options/accounts', {
        method: 'GET',
        headers: this._buildV2Headers(),
      });
      this._lastRestStatus = resp.status;
      if ((resp.status === 401 || resp.status === 403) && allowRefresh && this.refreshToken) {
        const refreshed = await this._refreshOAuthToken();
        if (refreshed) return this.fetchV2Accounts(false);
      }
      if (!resp.ok) {
        this._lastRestError = await resp.text().catch(() => '');
        return null;
      }
      const json = await resp.json();
      if (Array.isArray(json?.data) && json.data.length > 0) {
        return json.data;
      }
      return null;
    } catch (err) {
      this._lastRestError = err?.message || '';
      return null;
    }
  }

  /**
   * Génère une URL WebSocket OTP authentifiée pour un compte Deriv v2 (ex: DOT90004580)
   * POST https://api.derivws.com/trading/v1/options/accounts/{accountId}/otp
   */
  async _fetchOtpWsUrl(accountId, allowRefresh = true) {
    await this._resolveConfig();
    if (!this.token || !accountId) return null;

    try {
      const resp = await fetch(
        `https://api.derivws.com/trading/v1/options/accounts/${encodeURIComponent(accountId)}/otp`,
        { method: 'POST', headers: this._buildV2Headers() }
      );
      this._lastRestStatus = resp.status;
      if ((resp.status === 401 || resp.status === 403) && allowRefresh && this.refreshToken) {
        const refreshed = await this._refreshOAuthToken();
        if (refreshed) return this._fetchOtpWsUrl(accountId, false);
      }
      if (!resp.ok) {
        this._lastRestError = await resp.text().catch(() => '');
        return null;
      }
      const json = await resp.json();
      return json?.data?.url || json?.url || null;
    } catch (err) {
      this._lastRestError = err?.message || '';
      return null;
    }
  }

  async _ensureSocket() {
    if (this._ws && this._ws.readyState === WebSocket.OPEN) {
      this._resetIdleTimer();
      return this._ws;
    }
    if (this._connectingPromise) {
      return this._connectingPromise;
    }

    this._connectingPromise = (async () => {
      await this._resolveConfig();

      let targetWsUrl = null;
      let preAuthorizedByOtp = false;
      let isPublicOptionsUrl = false;

      // 1. Si un token est présent, toujours tenter l'API officielle Deriv Options v1 (api.derivws.com + OTP)
      if (this.token) {
        if (this.loginId) {
          const otpUrl = await this._fetchOtpWsUrl(this.loginId);
          if (otpUrl) {
            targetWsUrl = otpUrl;
            preAuthorizedByOtp = true;
          }
        }

        // Si le loginId n'était pas renseigné ou n'a pas directement matché, interroger /options/accounts
        if (!targetWsUrl) {
          const v2Accs = await this.fetchV2Accounts();
          if (v2Accs && v2Accs.length > 0) {
            const wantDemo = String(this.loginId).startsWith('VRT') || String(this.loginId).startsWith('DOT');
            const matched =
              (this.loginId && v2Accs.find(a => a.account_id === this.loginId)) ||
              (this.loginId && v2Accs.find(a => (a.account_type === 'demo') === wantDemo)) ||
              v2Accs[0];
            if (matched?.account_id) {
              this.loginId = matched.account_id;
              const otpUrl = await this._fetchOtpWsUrl(matched.account_id);
              if (otpUrl) {
                targetWsUrl = otpUrl;
                preAuthorizedByOtp = true;
              }
            }
          }
        }

        // Un token OAuth 2.0 (ory_at_...) ne fonctionne jamais sur l'ancien ws.derivws.com/v3
        if (!targetWsUrl && String(this.token).startsWith('ory_at_') && (this._lastRestStatus === 401 || this._lastRestStatus === 403)) {
          this._connectingPromise = null;
          const authErr = new Error('Session Deriv expirée. Cliquez sur « Connecter votre Compte Deriv → Se connecter avec Deriv en 1-Clic » pour reconnecter votre compte.');
          authErr.code = 'DERIV_AUTH_EXPIRED';
          throw authErr;
        }
      }

      // Fallback sur les endpoints WebSocket
      const numericAppId = /^\d+$/.test(String(this.appId)) ? String(this.appId) : '1089';
      const buildMirrorUrl = (base) => {
        const clean = String(base).trim();
        if (clean.includes('/trading/v1/options/ws/')) return clean;
        if (clean.includes('app_id=')) return clean.replace(/app_id=[^&]+/, `app_id=${numericAppId}`);
        return `${clean.replace(/\/$/, '')}?app_id=${numericAppId}`;
      };

      const candidateUrls = [];
      if (targetWsUrl) {
        candidateUrls.push({ url: targetWsUrl, isOtp: true, isPublic: false });
        candidateUrls.push({ url: targetWsUrl, isOtp: true, isPublic: false });
      } else if (!this.token) {
        // Pour les données publiques (ticks_history, active_symbols), utiliser api.derivws.com/public en priorité
        candidateUrls.push({ url: PUBLIC_OPTIONS_WS_URL, isOtp: false, isPublic: true });
        const primary = buildMirrorUrl(this.customWsUrl || 'wss://ws.derivws.com/websockets/v3');
        if (primary !== PUBLIC_OPTIONS_WS_URL) {
          candidateUrls.push({ url: primary, isOtp: false, isPublic: false });
        }
      } else {
        const primary = buildMirrorUrl(this.customWsUrl || 'wss://ws.derivws.com/websockets/v3');
        candidateUrls.push(
          { url: primary, isOtp: false, isPublic: false },
          { url: `wss://green.derivws.com/websockets/v3?app_id=${numericAppId}`, isOtp: false, isPublic: false },
          { url: `wss://blue.derivws.com/websockets/v3?app_id=${numericAppId}`, isOtp: false, isPublic: false },
          { url: `wss://ws.binaryws.com/websockets/v3?app_id=${numericAppId}`, isOtp: false, isPublic: false }
        );
      }

      const wsHeaders = {
        Origin: 'https://app.deriv.com',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      };

      const connectSingle = (entry) => new Promise((resolve, reject) => {
        let settled = false;
        const ws = new WebSocket(entry.url, { headers: wsHeaders, handshakeTimeout: 10000 });
        const connectTimeout = setTimeout(() => {
          if (settled) return;
          settled = true;
          try { ws.terminate ? ws.terminate() : ws.close(); } catch (_) {}
          reject(new Error('Deriv WebSocket connection timeout'));
        }, 11000);

        ws.on('open', () => {
          if (settled) return;
          settled = true;
          clearTimeout(connectTimeout);
          this._ws = ws;
          this._connectingPromise = null;
          this._isAuthorized = Boolean(entry.isOtp && preAuthorizedByOtp);
          this._isOtpSocket = Boolean(entry.isOtp);
          this._isPublicOptionsSocket = Boolean(entry.isPublic);
          this._startHeartbeat();
          this._resetIdleTimer();
          resolve(ws);
        });

        ws.on('message', (raw) => {
          try {
            const data = JSON.parse(raw);
            const reqId = data.req_id;
            if (reqId && this._pending.has(reqId)) {
              const p = this._pending.get(reqId);
              this._pending.delete(reqId);
              clearTimeout(p.timeout);
              if (data.error) {
                const err = new Error(data.error.message || 'Erreur Deriv API');
                err.code = data.error.code;
                p.reject(err);
              } else {
                p.resolve(data);
              }
            }
          } catch (_) {}
        });

        ws.on('close', () => {
          this._stopHeartbeat();
          this._ws = null;
          this._connectingPromise = null;
          this._isAuthorized = false;
          this._isOtpSocket = false;
          this._isPublicOptionsSocket = false;
          for (const [, p] of this._pending.entries()) {
            clearTimeout(p.timeout);
            p.reject(new Error('Connexion Deriv fermée'));
          }
          this._pending.clear();
        });

        ws.on('error', (err) => {
          clearTimeout(connectTimeout);
          if (!settled) {
            settled = true;
            try { ws.terminate ? ws.terminate() : ws.close(); } catch (_) {}
            reject(err);
          }
        });
      });

      let lastErr = null;
      for (let idx = 0; idx < candidateUrls.length; idx++) {
        try {
          isPublicOptionsUrl = candidateUrls[idx].isPublic;
          return await connectSingle(candidateUrls[idx]);
        } catch (err) {
          lastErr = err;
          if (idx < candidateUrls.length - 1) {
            await new Promise(r => setTimeout(r, 300 * (idx + 1)));
          }
        }
      }
      this._connectingPromise = null;

      const errMsg = String(lastErr?.message || '');
      if (this.token && errMsg.includes('530')) {
        const friendly = (this._lastRestStatus === 401 || this._lastRestStatus === 403)
          ? new Error('Session Deriv expirée ou token non valide sur api.derivws.com. Reconnectez votre compte via « Connecter votre Compte Deriv → Se connecter avec Deriv en 1-Clic ».')
          : new Error('Serveur WebSocket Deriv hérité indisponible (erreur 530). Reconnectez votre compte via « Se connecter avec Deriv en 1-Clic » (API officielle api.derivws.com).');
        friendly.code = 'DERIV_AUTH_EXPIRED';
        throw friendly;
      }

      throw lastErr || new Error('Impossible de se connecter au serveur WebSocket Deriv');
    })();

    return this._connectingPromise;
  }

  async _sendRaw(payload) {
    const ws = await this._ensureSocket();
    const reqId = this._reqCounter++;
    const body = { ...payload, req_id: reqId };

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this._pending.delete(reqId);
        reject(new Error('Deriv API timeout'));
      }, 15000);

      this._pending.set(reqId, { resolve, reject, timeout });
      this._resetIdleTimer();
      ws.send(JSON.stringify(body));
    });
  }

  async _send(payload, { requireAuth = false } = {}) {
    if (requireAuth && this.token && !this._isAuthorized) {
      await this.authorize();
    }
    return this._sendRaw(payload);
  }

  /**
   * Vérifie le token Deriv et récupère les informations du compte (compatible v2 REST + v1 WebSocket).
   */
  async authorize() {
    if (!this.token) throw new Error('Token Deriv manquant');

    // 1. Tester d'abord l'API REST Deriv v2 (/trading/v1/options/accounts)
    const v2Accounts = await this.fetchV2Accounts();
    if (v2Accounts && v2Accounts.length > 0) {
      const matched = (this.loginId && v2Accounts.find(a => a.account_id === this.loginId)) || v2Accounts[0];
      this.loginId = matched.account_id;
      this._isAuthorized = true;
      const authObj = {
        loginid: matched.account_id,
        balance: matched.balance !== undefined ? Number(matched.balance) : 0,
        currency: matched.currency || 'USD',
        is_virtual: matched.account_type === 'demo' ? 1 : 0,
        account_list: v2Accounts.map(a => ({
          loginid: a.account_id,
          currency: a.currency || 'USD',
          is_virtual: a.account_type === 'demo' ? 1 : 0,
          balance: a.balance !== undefined ? Number(a.balance) : 0,
        })),
      };
      this._authData = authObj;
      return authObj;
    }

    if (String(this.token).startsWith('ory_at_') && (this._lastRestStatus === 401 || this._lastRestStatus === 403)) {
      const err = new Error('Session Deriv expirée. Veuillez reconnecter votre compte Deriv en 1 clic.');
      err.code = 'DERIV_AUTH_EXPIRED';
      throw err;
    }

    // 2. Fallback sur WebSocket v3 standard ({ authorize: token })
    const res = await this._sendRaw({ authorize: this.token });
    this._isAuthorized = true;
    this._authData = res.authorize;
    if (res.authorize?.loginid) this.loginId = res.authorize.loginid;
    return res.authorize;
  }

  /**
   * Récupère le solde en temps réel de tous les comptes ou du compte actif
   */
  async getBalance(account = 'current') {
    const res = await this._send({ balance: 1, account }, { requireAuth: true });
    return res.balance;
  }

  /**
   * Liste des symboles actifs (Volatility, Crash/Boom, Forex...)
   * Utilise toujours le flux public api.derivws.com en priorité (évite les erreurs 530).
   */
  async getActiveSymbols() {
    if (this.token) {
      const pub = new DerivService({ token: '' });
      try {
        return await pub.getActiveSymbols();
      } finally {
        pub.close();
      }
    }
    try {
      const res = await this._send({ active_symbols: 'brief' });
      return res.active_symbols || [];
    } catch (_) {
      const res = await this._send({ active_symbols: 'brief', product_type: 'basic' });
      return res.active_symbols || [];
    }
  }

  /**
   * Historique des derniers ticks
   * Utilise toujours le flux public api.derivws.com en priorité (évite les erreurs 530).
   */
  async getTicksHistory(symbol, count = 100) {
    if (this.token) {
      const pub = new DerivService({ token: '' });
      try {
        return await pub.getTicksHistory(symbol, count);
      } finally {
        pub.close();
      }
    }
    const res = await this._send({
      ticks_history: symbol,
      end: 'latest',
      count,
      style: 'ticks',
    });
    return res.history || {};
  }

  /**
   * Liste complète des symboles actifs (avec cache 5 min) pour Deriv SmartTrader.
   */
  async getActiveSymbolsFull() {
    if (_activeSymbolsCache.data && Date.now() - _activeSymbolsCache.ts < 5 * 60 * 1000) {
      return _activeSymbolsCache.data;
    }
    const list = await this.getActiveSymbols();
    if (Array.isArray(list) && list.length > 0) {
      _activeSymbolsCache.data = list;
      _activeSymbolsCache.ts = Date.now();
    }
    return list || [];
  }

  /**
   * Contrats officiellement supportés pour un symbole donné via l'API Deriv `contracts_for`.
   * Utilisé pour filtrer dynamiquement les types de contrats, durées et barrières compatibles.
   */
  async getContractsFor(symbol, currency = 'USD') {
    const sym = String(symbol || '').trim();
    if (!sym) throw new Error('Symbole requis pour contracts_for');
    const cur = String(currency || 'USD').toUpperCase();
    const cacheKey = `${sym}:${cur}`;
    const cached = _contractsForCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < 5 * 60 * 1000) {
      return cached.data;
    }

    if (this.token) {
      const pub = new DerivService({ token: '' });
      try {
        return await pub.getContractsFor(sym, cur);
      } finally {
        pub.close();
      }
    }

    const res = await this._send({
      contracts_for: sym,
      currency: cur,
      product_type: 'basic',
    });
    const available = Array.isArray(res?.contracts_for?.available) ? res.contracts_for.available : [];
    const data = {
      symbol: sym,
      currency: cur,
      spot: res?.contracts_for?.spot ?? null,
      open: res?.contracts_for?.open ?? null,
      close: res?.contracts_for?.close ?? null,
      available: available.map((c) => ({
        contract_type: c.contract_type,
        contract_category: c.contract_category,
        contract_category_display: c.contract_category_display,
        contract_display: c.contract_display,
        barriers: Number(c.barriers || 0),
        barrier: c.barrier,
        high_barrier: c.high_barrier,
        low_barrier: c.low_barrier,
        min_contract_duration: c.min_contract_duration,
        max_contract_duration: c.max_contract_duration,
        expiry_type: c.expiry_type,
        sentiment: c.sentiment,
        submarket: c.submarket,
        market: c.market,
      })),
    };
    _contractsForCache.set(cacheKey, { data, ts: Date.now() });
    return data;
  }

  /**
   * Historique des derniers ticks (ou bougies) pour backtest & analyse.
   */
  async getTicksHistoryRange(symbol, { count = 500, end = 'latest', style = 'ticks', granularity } = {}) {
    if (this.token) {
      const pub = new DerivService({ token: '' });
      try {
        return await pub.getTicksHistoryRange(symbol, { count, end, style, granularity });
      } finally {
        pub.close();
      }
    }
    const payload = {
      ticks_history: String(symbol),
      end: String(end || 'latest'),
      count: Math.max(10, Math.min(5000, Number(count || 500))),
      style: style === 'candles' ? 'candles' : 'ticks',
    };
    if (payload.style === 'candles' && granularity) {
      payload.granularity = Number(granularity);
    }
    const res = await this._send(payload);
    return payload.style === 'candles'
      ? { candles: res.candles || [], pip_size: res.pip_size }
      : { history: res.history || { prices: [], times: [] }, pip_size: res.pip_size };
  }

  /**
   * Demande de proposition de contrat (calcul de payout et vérification)
   * Compatible à la fois avec le nouveau WebSocket OTP Deriv v2 (underlying_symbol) et le WebSocket v3 (symbol)
   */
  async getProposal({ symbol, contractType, amount, duration = 5, durationUnit = 't', barrier, barrier2, currency = 'USD' }) {
    // Ouvrir/réutiliser d'abord la connexion WebSocket (un socket OTP déjà ouvert reste autorisé sans rappeler REST /options/accounts)
    await this._ensureSocket();
    if (this.token && !this._isAuthorized) {
      await this.authorize();
    }

    const ct = String(contractType || '').toUpperCase();
    const basePayload = {
      proposal: 1,
      amount: Number(amount),
      basis: 'stake',
      contract_type: ct,
      currency: currency || 'USD',
      duration: Number(duration),
      duration_unit: durationUnit,
    };
    const noBarrierTypes = ['DIGITEVEN', 'DIGITODD', 'RUNHIGH', 'RUNLOW'];
    if (barrier !== undefined && barrier !== null && barrier !== '' && !noBarrierTypes.includes(ct)) {
      basePayload.barrier = String(barrier);
    }
    if (barrier2 !== undefined && barrier2 !== null && barrier2 !== '' && !noBarrierTypes.includes(ct)) {
      basePayload.barrier2 = String(barrier2);
    }

    const useUnderlying = this._isOtpSocket || this._isPublicOptionsSocket;
    const primaryPayload = useUnderlying
      ? { ...basePayload, underlying_symbol: symbol }
      : { ...basePayload, symbol };

    try {
      const res = await this._sendRaw(primaryPayload);
      return res.proposal;
    } catch (err) {
      // Fallback automatique si le serveur attendait symbol au lieu de underlying_symbol (ou inversement)
      const fallbackPayload = useUnderlying
        ? { ...basePayload, symbol }
        : { ...basePayload, underlying_symbol: symbol };
      try {
        const retryRes = await this._sendRaw(fallbackPayload);
        return retryRes.proposal;
      } catch (_) {
        throw err;
      }
    }
  }

  /**
   * Achat / exécution du contrat (manuel ou automatique) sur la même connexion WebSocket autorisée
   */
  async buyContract(proposalId, price) {
    const res = await this._send({
      buy: proposalId,
      price: Number(price),
    }, { requireAuth: true });
    return res.buy;
  }

  /**
   * Vente anticipée d'un contrat ouvert (uniquement si is_valid_to_sell === 1 selon l'API officielle Deriv).
   */
  async sellContract(contractId, price = 0) {
    const res = await this._send({
      sell: Number(contractId),
      price: Number(price || 0),
    }, { requireAuth: true });
    return res.sell;
  }

  /**
   * Vérifier le statut d'un contrat en cours
   */
  async getContractStatus(contractId) {
    const res = await this._send({
      proposal_open_contract: 1,
      contract_id: Number(contractId),
    }, { requireAuth: true });
    return res.proposal_open_contract;
  }
}

DerivService.PUBLIC_OPTIONS_WS_URL = PUBLIC_OPTIONS_WS_URL;

module.exports = DerivService;
