import { useMemo } from 'react'
import wordmarks from '../data/wordmarks.json'

function getPathBox(d) {
  let mode = ''
  let idx = 0
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) || []
  for (const tok of tokens) {
    if (/[A-Za-z]/.test(tok)) {
      mode = tok
      idx = 0
      continue
    }
    const v = Number(tok)
    if (mode === 'H' || (mode !== 'V' && idx % 2 === 0)) {
      minX = Math.min(minX, v)
      maxX = Math.max(maxX, v)
    } else {
      minY = Math.min(minY, v)
      maxY = Math.max(maxY, v)
    }
    idx += 1
  }
  return { x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) }
}

export default function HugeWord({ word = 'imprints', label, enter = false, className = '', style, ...rest }) {
  const data = useMemo(() => {
    const entry = wordmarks[word] || wordmarks.imprints
    const [vx, vy, vw, vh] = entry.viewBox.split(/\s+/).map(Number)
    const letters = entry.paths
      .map((d) => ({ d, box: getPathBox(d) }))
      .sort((a, b) => a.box.x - b.box.x)
    return { vx, vy, vw, vh, letters }
  }, [word])

  const pct = (val, total) => `${(val / total) * 100}%`
  const aria = label ?? word

  return (
    <span
      className={`huge ${className}`.trim()}
      data-word={word}
      data-enter={enter ? '' : undefined}
      data-entering={enter ? '' : undefined}
      role={aria ? 'img' : undefined}
      aria-label={aria || undefined}
      aria-hidden={aria ? undefined : true}
      style={{ aspectRatio: `${data.vw} / ${data.vh}`, ...style }}
      {...rest}
    >
      {data.letters.map(({ d, box }, i) => (
        <svg
          key={i}
          className="huge-letter"
          xmlns="http://www.w3.org/2000/svg"
          viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
          fill="none"
          focusable="false"
          aria-hidden="true"
          style={{
            '--huge-index': i,
            '--huge-count': data.letters.length,
            marginInlineStart: pct(box.x - data.vx, data.vw),
            marginBlockStart: pct(box.y - data.vy, data.vw),
            width: pct(box.width, data.vw),
            height: pct(box.height, data.vh),
          }}
        >
          <path d={d} />
        </svg>
      ))}
    </span>
  )
}
