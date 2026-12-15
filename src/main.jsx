import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/nero.css'
import App from './App'

if (import.meta.env.PROD) {
  const noop = () => {}
  for (const fn of ['log', 'info', 'debug', 'warn', 'table', 'trace']) {
    try {
      console[fn] = noop
    } catch {
      // ignore
    }
  }

  document.addEventListener(
    'contextmenu',
    (e) => {
      const tag = e.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      e.preventDefault()
    },
    { capture: true },
  )

  document.addEventListener(
    'keydown',
    (e) => {
      const key = String(e.key || '').toUpperCase()
      const mod = e.ctrlKey || e.metaKey
      if (
        e.key === 'F12' ||
        (mod && e.shiftKey && (key === 'I' || key === 'J' || key === 'C')) ||
        (e.metaKey && e.altKey && (key === 'I' || key === 'J' || key === 'C' || key === 'U')) ||
        (mod && key === 'U')
      ) {
        e.preventDefault()
        e.stopPropagation()
      }
    },
    { capture: true },
  )
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
