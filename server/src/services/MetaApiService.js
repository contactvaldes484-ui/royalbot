'use strict';
const crypto = require('crypto');
const fallbackStore = require('./RuntimeFallbackStore');

const PROVISIONING_BASE = 'https://mt-provisioning-api-v1.agiliumtrade.agiliumtrade.ai';

function clientBase(region) {
  if (region && typeof region === 'string' && region.trim()) {
    return `https://mt-client-api-v1.${region.trim()}.agiliumtrade.ai`;
  }
  return 'https://mt-client-api-v1.agiliumtrade.agiliumtrade.ai';
}

function txId() {
  return crypto.randomBytes(16).toString('hex');
}

class MetaApiService {
  async getToken() {
    const settings = await fallbackStore.getSettings().catch(() => ({}));
    const token = String(settings?.metaApiToken || process.env.METAAPI_TOKEN || '').trim();
    if (!token) {
      throw new Error('Clé API MetaApi non configurée. Configurez-la dans Paramètres Administrateur → Brokers.');
    }
    return token;
  }

  async _fetchJson(url, { method = 'GET', body = null, headers = {}, timeoutMs = 25000 } = {}) {
    const token = await this.getToken();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method,
        signal: controller.signal,
        headers: {
          'auth-token': token,
          Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...headers,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const text = await res.text();
      let data = {};
      try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
      if (!res.ok) {
        const msg = data?.message || data?.error || data?.raw || `MetaApi HTTP ${res.status}`;
        const err = new Error(msg);
        err.status = res.status;
        err.data = data;
        throw err;
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Create (or reuse) + deploy an MT4 / MT5 cloud account on MetaApi.
   */
  async createOrConnectAccount({ login, password, server, platform = 'mt5', name = '' }) {
    const normPlatform = String(platform).toLowerCase() === 'mt4' ? 'mt4' : 'mt5';
    const cleanLogin = String(login || '').trim();
    const cleanServer = String(server || '').trim();
    if (!cleanLogin || !password || !cleanServer) {
      throw new Error('Login ID, mot de passe trading et nom du serveur broker requis.');
    }

    // Check existing accounts for same login + server to avoid duplicates
    let existing = null;
    try {
      const list = await this._fetchJson(`${PROVISIONING_BASE}/users/current/accounts`);
      if (Array.isArray(list)) {
        existing = list.find(
          (a) => String(a.login) === cleanLogin &&
            String(a.server || '').toLowerCase() === cleanServer.toLowerCase() &&
            String(a.platform || '').toLowerCase() === normPlatform
        );
      }
    } catch (_) { /* proceed to create */ }

    let accountId = existing?._id || existing?.id || '';
    let region = existing?.region || '';

    if (!accountId) {
      const created = await this._fetchJson(`${PROVISIONING_BASE}/users/current/accounts`, {
        method: 'POST',
        headers: { 'transaction-id': txId() },
        body: {
          name: name || `RoyalBot ${normPlatform.toUpperCase()} ${cleanLogin}`,
          type: 'cloud',
          login: cleanLogin,
          password: String(password),
          server: cleanServer,
          platform: normPlatform,
          magic: 202605,
          application: 'MetaApi',
          quoteStreamingIntervalInSeconds: 2.5,
          reliability: 'regular',
        },
      });
      accountId = created?.id || created?._id;
      region = created?.region || '';
    }

    if (!accountId) throw new Error('MetaApi n\'a pas retourné d\'identifiant de compte.');

    // Deploy account on cloud terminal
    try {
      await this._fetchJson(`${PROVISIONING_BASE}/users/current/accounts/${accountId}/deploy`, {
        method: 'POST',
      });
    } catch (e) {
      // Ignore if already deploying/deployed
      if (e.status !== 409) {
        console.warn('[MetaApi] deploy note:', e.message);
      }
    }

    // Fetch updated account status & region
    const info = await this.getProvisioningAccount(accountId);
    return {
      metaApiAccountId: accountId,
      region: info?.region || region || '',
      state: info?.state || 'DEPLOYING',
      connectionStatus: info?.connectionStatus || 'DISCONNECTED',
    };
  }

  async getProvisioningAccount(metaApiAccountId) {
    return this._fetchJson(`${PROVISIONING_BASE}/users/current/accounts/${metaApiAccountId}`);
  }

  /**
   * Polls briefly until account state is DEPLOYED & CONNECTED, then fetches balance/equity/tradeAllowed.
   */
  async syncAccountState(metaApiAccountId, knownRegion = '', { waitMs = 20000 } = {}) {
    const deadline = Date.now() + waitMs;
    let prov = await this.getProvisioningAccount(metaApiAccountId);
    let region = prov?.region || knownRegion || '';

    while (Date.now() < deadline && prov?.connectionStatus !== 'CONNECTED') {
      await new Promise((r) => setTimeout(r, 2500));
      prov = await this.getProvisioningAccount(metaApiAccountId);
      if (prov?.region) region = prov.region;
    }

    let accountInfo = null;
    if (prov?.connectionStatus === 'CONNECTED' || prov?.state === 'DEPLOYED') {
      try {
        accountInfo = await this.getAccountInformation(metaApiAccountId, region);
      } catch (_) {}
    }

    return {
      region,
      state: prov?.state || 'DEPLOYING',
      connectionStatus: prov?.connectionStatus === 'CONNECTED' ? 'connected'
        : prov?.state === 'DEPLOYING' ? 'deploying' : 'disconnected',
      accountInfo,
    };
  }

  async getAccountInformation(metaApiAccountId, region = '') {
    return this._fetchJson(`${clientBase(region)}/users/current/accounts/${metaApiAccountId}/account-information`);
  }

  async getPositions(metaApiAccountId, region = '') {
    return this._fetchJson(`${clientBase(region)}/users/current/accounts/${metaApiAccountId}/positions`);
  }

  async getSymbolPrice(metaApiAccountId, region = '', symbol = 'EURUSD') {
    return this._fetchJson(
      `${clientBase(region)}/users/current/accounts/${metaApiAccountId}/symbols/${encodeURIComponent(symbol)}/current-price`
    );
  }

  async placeMarketOrder(metaApiAccountId, region = '', { symbol, side, volume, stopLoss, takeProfit, comment = 'RoyalBot M5' }) {
    const actionType = String(side).toUpperCase() === 'BUY' ? 'ORDER_TYPE_BUY' : 'ORDER_TYPE_SELL';
    const body = {
      actionType,
      symbol,
      volume: Number(Number(volume).toFixed(2)),
      comment: String(comment).slice(0, 31),
    };
    if (stopLoss && Number(stopLoss) > 0) body.stopLoss = Number(stopLoss);
    if (takeProfit && Number(takeProfit) > 0) body.takeProfit = Number(takeProfit);

    return this._fetchJson(`${clientBase(region)}/users/current/accounts/${metaApiAccountId}/trade`, {
      method: 'POST',
      body,
      timeoutMs: 30000,
    });
  }

  async modifyPositionSlTp(metaApiAccountId, region = '', positionId, { stopLoss, takeProfit }) {
    return this._fetchJson(`${clientBase(region)}/users/current/accounts/${metaApiAccountId}/trade`, {
      method: 'POST',
      body: {
        actionType: 'POSITION_MODIFY',
        positionId: String(positionId),
        ...(stopLoss !== undefined ? { stopLoss: Number(stopLoss) } : {}),
        ...(takeProfit !== undefined ? { takeProfit: Number(takeProfit) } : {}),
      },
    });
  }

  async closePosition(metaApiAccountId, region = '', positionId) {
    return this._fetchJson(`${clientBase(region)}/users/current/accounts/${metaApiAccountId}/trade`, {
      method: 'POST',
      body: {
        actionType: 'POSITION_CLOSE_ID',
        positionId: String(positionId),
      },
    });
  }

  async removeAccount(metaApiAccountId) {
    if (!metaApiAccountId) return;
    try {
      await this._fetchJson(`${PROVISIONING_BASE}/users/current/accounts/${metaApiAccountId}/undeploy`, { method: 'POST' });
    } catch (_) {}
    try {
      await this._fetchJson(`${PROVISIONING_BASE}/users/current/accounts/${metaApiAccountId}`, { method: 'DELETE' });
    } catch (_) {}
  }
}

module.exports = new MetaApiService();
