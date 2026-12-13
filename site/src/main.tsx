import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// After a deploy, a tab opened earlier asks for chunks that no longer exist. Reload once to get the new build.
window.addEventListener('vite:preloadError', (e) => {
  try {
    if (sessionStorage.getItem('sb:reloaded')) return
    sessionStorage.setItem('sb:reloaded', '1')
  } catch {
    return // no storage: a reload loop is worse than one failed screen
  }
  e.preventDefault()
  window.location.reload()
})
window.addEventListener('load', () => setTimeout(() => { try { sessionStorage.removeItem('sb:reloaded') } catch { /* storage blocked */ } }, 10_000))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
