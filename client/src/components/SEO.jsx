import React from 'react'
import { Helmet } from 'react-helmet-async'

const SITE_NAME = 'RoyalBot'
const SITE_URL =
  (typeof window !== 'undefined' && window.location?.origin && !window.location.origin.includes('localhost'))
    ? window.location.origin
    : 'https://royal-bot.online'
const DEFAULT_DESC = 'Plateforme de robots de trading automatisés multi-brokers : Deriv, MT4/MT5 Forex, Binance et Bybit. Marketplace de robots, Bot Builder et signaux en direct.'
const DEFAULT_IMAGE = `${SITE_URL}/icons/icon-512.png`

export default function SEO({
  title,
  description = DEFAULT_DESC,
  keywords = 'RoyalBot, robot trading automatique, Deriv bot, robot MT4 MT5 forex, robot Binance, robot Bybit, marketplace robot trading, copy trading',
  path = '',
  image = DEFAULT_IMAGE,
  type = 'website',
  noIndex = false,
  jsonLd = null,
}) {
  const fullTitle = title ? `${title} | ${SITE_NAME}` : `${SITE_NAME} - Robots de Trading Automatisés Deriv, Forex & Crypto`
  const normalizedPath = path ? (path.startsWith('/') ? path : `/${path}`) : ''
  const url = `${SITE_URL}${normalizedPath}`
  const resolvedImage = image?.startsWith('http') ? image : `${SITE_URL}${image?.startsWith('/') ? '' : '/'}${image || 'icons/icon-512.png'}`
  const schemas = Array.isArray(jsonLd) ? jsonLd.filter(Boolean) : (jsonLd ? [jsonLd] : [])

  return (
    <Helmet>
      <title>{fullTitle}</title>
      <meta name="description" content={description} />
      {keywords && <meta name="keywords" content={keywords} />}
      <link rel="canonical" href={url} />
      <link rel="alternate" hrefLang="fr" href={url} />

      <meta
        name="robots"
        content={noIndex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'}
      />

      {/* Open Graph */}
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={url} />
      <meta property="og:image" content={resolvedImage} />
      <meta property="og:type" content={type} />
      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:locale" content="fr_FR" />

      {/* Twitter Card */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={resolvedImage} />

      {/* JSON-LD Structured Data */}
      {schemas.map((schema, idx) => (
        <script key={idx} type="application/ld+json">{JSON.stringify(schema)}</script>
      ))}
    </Helmet>
  )
}

export { SITE_NAME, SITE_URL, DEFAULT_DESC }
