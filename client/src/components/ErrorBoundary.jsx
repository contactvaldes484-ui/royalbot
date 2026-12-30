import React from 'react'

function isChunkLoadError(error) {
  const msg = String(error?.message || error || '')
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('Loading chunk') ||
    msg.includes('Loading CSS chunk')
  )
}

async function hardReloadClean() {
  try {
    if ('caches' in window) {
      const keys = await caches.keys()
      await Promise.all(keys.map((k) => caches.delete(k)))
    }
  } catch (_) {}
  window.location.reload()
}

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null, reloading: false }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, info) {
    console.error('[ErrorBoundary]', error, info.componentStack)
    if (isChunkLoadError(error)) {
      const lastReload = Number(sessionStorage.getItem('royalbot_chunk_reloaded_at') || 0)
      if (Date.now() - lastReload > 15000) {
        sessionStorage.setItem('royalbot_chunk_reloaded_at', String(Date.now()))
        this.setState({ reloading: true })
        hardReloadClean()
      }
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background p-4">
          <div className="text-center max-w-md">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-red-500/10 flex items-center justify-center">
              <svg className="w-8 h-8 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
              </svg>
            </div>
            <h2 className="text-xl font-bold mb-2">
              {this.state.reloading ? 'Mise à jour de l\'application...' : 'Une erreur est survenue'}
            </h2>
            <p className="text-sm text-muted-foreground mb-4">
              {this.state.reloading
                ? 'Une nouvelle version du site vient d\'être déployée. Rechargement automatique en cours...'
                : (this.state.error?.message || 'Erreur inattendue. Veuillez rafraîchir la page.')}
            </p>
            <button
              onClick={hardReloadClean}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:opacity-90 transition"
            >
              Rafraîchir la page
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
