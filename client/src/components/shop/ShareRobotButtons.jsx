import React, { useState } from 'react'
import { Share2, Copy, Check, Send, MessageCircle } from 'lucide-react'

/**
 * Boutons de partage social (WhatsApp, Facebook, Telegram, X, Copier lien, Partage natif)
 * pour un robot de la Marketplace.
 */
export default function ShareRobotButtons({ robot, compact = false }) {
  const [copied, setCopied] = useState(false)
  if (!robot) return null

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://royal-bot.online'
  const url = `${origin}/shop/robots/${robot.slug || robot._id}`
  const isFree = Number(robot.price || 0) === 0 || robot.billingCycle === 'free'
  const priceLabel = isFree
    ? 'Gratuit'
    : (String(robot.currency || 'USD').toUpperCase() === 'XAF'
      ? `${Number(robot.price || 0).toLocaleString('fr-FR')} XAF`
      : `$${robot.price}`)
  const text = `Découvrez le robot de trading ${robot.name} (${priceLabel}) sur RoyalBot Marketplace :`

  const encUrl = encodeURIComponent(url)
  const encText = encodeURIComponent(`${text} ${url}`)
  const encShort = encodeURIComponent(text)

  const handleCopy = async (e) => {
    e?.stopPropagation?.()
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {}
  }

  const handleNativeShare = async (e) => {
    e?.stopPropagation?.()
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: robot.name, text, url })
      } catch {}
    } else {
      handleCopy(e)
    }
  }

  const btnCls = compact
    ? 'px-2 py-1 rounded-md text-[10px] font-medium border border-border/70 hover:bg-muted transition inline-flex items-center gap-1'
    : 'px-2.5 py-1.5 rounded-lg text-xs font-medium border border-border hover:bg-muted transition inline-flex items-center gap-1.5'

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <a
        href={`https://wa.me/?text=${encText}`}
        target="_blank"
        rel="noopener noreferrer"
        title="Partager sur WhatsApp"
        className={`${btnCls} text-emerald-500 border-emerald-500/30 hover:bg-emerald-500/10`}
      >
        <MessageCircle className="h-3 w-3" />
        <span>WhatsApp</span>
      </a>
      <a
        href={`https://www.facebook.com/sharer/sharer.php?u=${encUrl}`}
        target="_blank"
        rel="noopener noreferrer"
        title="Partager sur Facebook"
        className={`${btnCls} text-blue-500 border-blue-500/30 hover:bg-blue-500/10`}
      >
        <span>Facebook</span>
      </a>
      <a
        href={`https://t.me/share/url?url=${encUrl}&text=${encShort}`}
        target="_blank"
        rel="noopener noreferrer"
        title="Partager sur Telegram"
        className={`${btnCls} text-sky-400 border-sky-400/30 hover:bg-sky-400/10`}
      >
        <Send className="h-3 w-3" />
        <span>Telegram</span>
      </a>
      <a
        href={`https://twitter.com/intent/tweet?text=${encShort}&url=${encUrl}`}
        target="_blank"
        rel="noopener noreferrer"
        title="Partager sur X / Twitter"
        className={`${btnCls} text-slate-400 border-slate-500/30 hover:bg-slate-500/10`}
      >
        <span>X</span>
      </a>
      <button type="button" onClick={handleCopy} className={btnCls} title="Copier le lien">
        {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
        <span>{copied ? 'Copié' : 'Lien'}</span>
      </button>
      {typeof navigator !== 'undefined' && navigator.share && (
        <button type="button" onClick={handleNativeShare} className={btnCls} title="Plus d'options de partage">
          <Share2 className="h-3 w-3" />
        </button>
      )}
    </div>
  )
}
