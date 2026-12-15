import { useEffect, useRef, useState } from 'react'

export default function ShotCard({ shot, onSelect }) {
  const [pixelsState, setPixelsState] = useState('waiting') // 'waiting' | 'loaded' | 'done'
  const cardRef = useRef(null)
  const canvasRef = useRef(null)
  const imgRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const colors = shot.palette?.length
      ? shot.palette
      : ['#222226', '#3d3d44', '#5b5b64', '#858590', '#b4b4c0']
    const cols = 12
    const rows = 16
    canvas.width = cols
    canvas.height = rows
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let hash = 0
    for (let i = 0; i < shot.id.length; i++) hash = (hash * 31 + shot.id.charCodeAt(i)) >>> 0
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        hash = (hash * 1664525 + 1013904223) >>> 0
        ctx.fillStyle = colors[(hash + x + y) % colors.length]
        ctx.fillRect(x, y, 1, 1)
      }
    }
  }, [shot.id, shot.palette])

  useEffect(() => {
    if (imgRef.current?.complete && imgRef.current?.naturalWidth > 0) {
      setPixelsState('loaded')
      const t = setTimeout(() => setPixelsState('done'), 620)
      return () => clearTimeout(t)
    }
  }, [shot.url, shot.thumbUrl])

  const handleLoad = () => {
    setPixelsState('loaded')
    setTimeout(() => setPixelsState('done'), 620)
  }

  const handleClick = () => {
    const rect = cardRef.current?.getBoundingClientRect()
    onSelect?.(shot, rect || null)
  }

  const placeLine = [shot.place, shot.country].filter(Boolean).join(', ')

  return (
    <li className="shot-card">
      <div ref={cardRef} className="shot-card-media" data-pixels={pixelsState}>
        <button
          type="button"
          className="shot-card-button"
          onClick={handleClick}
          aria-label={shot.title || 'Open memory'}
          style={{ height: '100%' }}
        >
          <img
            ref={imgRef}
            className="shot-card-image"
            src={shot.thumbUrl || shot.url}
            alt={shot.title || placeLine || 'Private memory'}
            loading="lazy"
            decoding="async"
            onLoad={handleLoad}
          />
        </button>
        <canvas ref={canvasRef} className="shot-card-pixels" aria-hidden="true" />
      </div>

      {(shot.title || placeLine) && (
        <div className="shot-card-caption">
          <span className="label">{shot.title || placeLine}</span>
          {shot.title && placeLine && (
            <span className="caption shot-card-country">{placeLine}</span>
          )}
        </div>
      )}
    </li>
  )
}
