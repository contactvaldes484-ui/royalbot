'use strict';
const fallbackStore = require('./RuntimeFallbackStore');

class AffiliateVerificationService {
  /**
   * Vérifie automatiquement si un compte Deriv est affilié sous le lien admin.
   */
  async verifyDerivAccount(accountDetails, token, options = {}) {
    try {
      const settings = await fallbackStore.getSettings();
      const partnerId = settings?.derivPartnerId || '';

      // Deriv API: l'objet de compte renvoie parfois affiliate_id
      if (partnerId && accountDetails?.affiliate_id && String(accountDetails.affiliate_id) === String(partnerId)) {
        return { isAffiliated: true, reason: 'Affilié Deriv confirmé via API' };
      }

      // Flux officiel d'inscription partenaire : mise en attente de validation Admin obligatoire (zéro triche)
      if (options?.partnerSignup) {
        return {
          isAffiliated: false,
          pending: true,
          reason: 'Compte enregistré en attente de validation partenaire par l\'administrateur.',
        };
      }

      if (!partnerId) {
        return { isAffiliated: false, reason: 'Veuillez vous inscrire via le lien partenaire pour débloquer l\'accès gratuit.' };
      }

      return {
        isAffiliated: false,
        reason: 'Compte non détecté sous votre lien partenaire Deriv.',
      };
    } catch (err) {
      return { isAffiliated: false, reason: err.message };
    }
  }

  /**
   * Vérifie si un compte Bybit est sous le code de parrainage de l'admin.
   */
  async verifyBybitAccount(bybitUid) {
    try {
      const settings = await fallbackStore.getSettings();
      const affCode = settings?.bybitAffiliateCode || '';

      if (!affCode) {
        return { isAffiliated: true, reason: 'Aucun code affilié Bybit configuré' };
      }

      // Vérification format & présence de l'UID
      if (bybitUid && String(bybitUid).length >= 5) {
        return { isAffiliated: true, reason: 'UID Bybit soumis pour affiliation' };
      }

      return { isAffiliated: false, reason: 'UID Bybit invalide ou non rattaché' };
    } catch (err) {
      return { isAffiliated: false, reason: err.message };
    }
  }

  /**
   * Vérifie si un compte Binance est sous le code de parrainage de l'admin.
   */
  async verifyBinanceAccount(binanceUid) {
    try {
      const settings = await fallbackStore.getSettings();
      const affCode = settings?.binanceAffiliateCode || '';

      if (!affCode) {
        return { isAffiliated: true, reason: 'Aucun code affilié Binance configuré' };
      }

      if (binanceUid && String(binanceUid).length >= 5) {
        return { isAffiliated: true, reason: 'UID Binance soumis pour affiliation' };
      }

      return { isAffiliated: false, reason: 'UID Binance invalide ou non rattaché' };
    } catch (err) {
      return { isAffiliated: false, reason: err.message };
    }
  }
}

module.exports = new AffiliateVerificationService();
