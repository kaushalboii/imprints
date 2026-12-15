import { useEffect, useState } from 'react'
import HugeWord from './HugeWord'

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]

function CounterColumn({ targetDigit, delayIndex }) {
  const [phase, setPhase] = useState('entering')

  useEffect(() => {
    const t = setTimeout(() => setPhase('ready'), 30 + delayIndex * 60)
    return () => clearTimeout(t)
  }, [delayIndex])

  return (
    <span className="cover-counter-col" data-state={phase} style={{ '--index': delayIndex }}>
      <span className="cover-counter-track" style={{ '--digit': targetDigit }}>
        {DIGITS.map((d) => (
          <span key={d} className="cover-counter-digit">
            {d}
          </span>
        ))}
      </span>
    </span>
  )
}

export default function Cover({ ready = false, theme = 'dark', statusText = '', onFinish }) {
  const [pct, setPct] = useState(0)
  const [exiting, setExiting] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => {
    let raf
    const start = performance.now()
    const tick = (now) => {
      const elapsed = now - start
      const cap = ready ? 100 : 88
      const target = ready
        ? 100
        : Math.min(cap, Math.floor((1 - Math.exp(-elapsed / 420)) * 90))
      setPct((prev) => {
        if (ready) {
          const next = Math.min(100, prev + Math.max(3, Math.ceil((100 - prev) * 0.25)))
          return next
        }
        return Math.max(prev, target)
      })
      if (!ready || elapsed < 650) {
        raf = requestAnimationFrame(tick)
      } else {
        setPct(100)
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [ready])

  useEffect(() => {
    if (ready && pct >= 100 && !exiting) {
      const t1 = setTimeout(() => {
        setExiting(true)
      }, 180)
      return () => clearTimeout(t1)
    }
  }, [ready, pct, exiting])

  useEffect(() => {
    if (!exiting) return
    const t2 = setTimeout(() => {
      setDone(true)
      onFinish?.()
    }, 850)
    return () => clearTimeout(t2)
  }, [exiting, onFinish])

  // Failsafe so the cover can never trap the user indefinitely
  useEffect(() => {
    const t = setTimeout(() => {
      setPct(100)
      setExiting(true)
    }, 45000)
    return () => clearTimeout(t)
  }, [])

  if (done) return null

  const str = String(pct).padStart(3, '0')
  const hundreds = Number(str[0])
  const tens = Number(str[1])
  const ones = Number(str[2])

  return (
    <div
      className={`cover theme-${theme} ${exiting ? 'cover-leaving' : ''}`.trim()}
      aria-hidden="true"
      style={{
        transform: exiting ? 'translateY(-102%) skewY(-4deg)' : 'translateY(0%) skewY(0deg)',
        transition: 'transform 0.82s cubic-bezier(0.76, 0, 0.24, 1)',
      }}
    >
      <div className="cover-word">
        <HugeWord word="imprints" className="cover-huge" enter />
      </div>
      <div className="body cover-counter" data-phase={pct >= 100 ? 'out' : 'in'} style={{ flexDirection: 'column', alignItems: 'center', gap: 10 }}>
        <div style={{ display: 'inline-flex', alignItems: 'baseline' }}>
          {pct === 100 && <CounterColumn targetDigit={hundreds} delayIndex={0} />}
          {pct >= 10 && <CounterColumn targetDigit={tens} delayIndex={1} />}
          <CounterColumn targetDigit={ones} delayIndex={2} />
          <span className="cover-counter-unit">%</span>
        </div>
        {statusText && !ready && (
          <span className="caption" style={{ color: 'var(--neutral-content-support)', opacity: 0.85 }}>
            {statusText}
          </span>
        )}
      </div>
    </div>
  )
}
