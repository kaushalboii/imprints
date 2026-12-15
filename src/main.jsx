import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/nero.css'
import App from './App'

if (import.meta.env.PROD) {
  const CONSOLE_FNS = ['log', 'info', 'debug', 'warn', 'table', 'trace']
  const origConsole = {}
  const noop = () => {}
  for (const fn of CONSOLE_FNS) {
    origConsole[fn] = console[fn]
    try {
      console[fn] = noop
    } catch {
      // ignore
    }
  }

  let debugUnlocked = false
  const showDebugToast = (msg) => {
    const el = document.createElement('div')
    el.textContent = msg
    el.style.cssText =
      'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483647;padding:8px 14px;border-radius:999px;background:#1a1a1b;color:#fdfefe;border:1px solid #424344;font:500 12px/1.2 system-ui,sans-serif;pointer-events:none;box-shadow:0 8px 24px rgba(0,0,0,0.45)'
    document.body.appendChild(el)
    setTimeout(() => el.remove(), 2200)
  }

  const toggleDebugMode = () => {
    debugUnlocked = !debugUnlocked
    for (const fn of CONSOLE_FNS) {
      try {
        console[fn] = debugUnlocked ? origConsole[fn] : noop
      } catch {
        // ignore
      }
    }
    showDebugToast(debugUnlocked ? 'Debug unlocked · F12 & Inspect active' : 'Debug locked · Inspection guarded')
  }

  document.addEventListener(
    'contextmenu',
    (e) => {
      if (debugUnlocked) return
      const tag = e.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      e.preventDefault()
    },
    { capture: true },
  )

  document.addEventListener(
    'keydown',
    (e) => {
      const code = String(e.code || '')
      const key = String(e.key || '').toUpperCase()
      const mod = e.ctrlKey || e.metaKey

      // Secret owner debug toggle: Ctrl+Alt+Shift+D or Cmd+Option+Shift+D
      if (mod && e.altKey && e.shiftKey && (code === 'KeyD' || key === 'D')) {
        e.preventDefault()
        e.stopPropagation()
        toggleDebugMode()
        return
      }

      if (debugUnlocked) return
      if (
        e.key === 'F12' ||
        (mod && e.shiftKey && (key === 'I' || key === 'J' || key === 'C' || code === 'KeyI' || code === 'KeyJ' || code === 'KeyC')) ||
        (e.metaKey && e.altKey && (key === 'I' || key === 'J' || key === 'C' || key === 'U' || code === 'KeyI' || code === 'KeyJ' || code === 'KeyC' || code === 'KeyU')) ||
        (mod && (key === 'U' || code === 'KeyU'))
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
