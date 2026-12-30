import React from 'react'
import ReactDOM from 'react-dom/client'
import { HelmetProvider } from 'react-helmet-async'
import ErrorBoundary from './components/ErrorBoundary'
import App from './App'
import './index.css'

// Auto-recover seamlessly if a new production build invalidates old Vite lazy chunks
window.addEventListener('vite:preloadError', async (event) => {
  event.preventDefault()
  const lastReload = Number(sessionStorage.getItem('royalbot_chunk_reloaded_at') || 0)
  if (Date.now() - lastReload > 15000) {
    sessionStorage.setItem('royalbot_chunk_reloaded_at', String(Date.now()))
    try {
      if ('caches' in window) {
        const keys = await caches.keys()
        await Promise.all(keys.map((k) => caches.delete(k)))
      }
    } catch (_) {}
    window.location.reload()
  }
})

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <HelmetProvider>
        <App />
      </HelmetProvider>
    </ErrorBoundary>
  </React.StrictMode>,
)
