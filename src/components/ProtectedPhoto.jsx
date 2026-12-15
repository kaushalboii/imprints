import { useEffect, useRef } from 'react'

export default function ProtectedPhoto({
  shot,
  bitmap,
  className = '',
  alt = '',
  loading = 'lazy',
  decoding = 'async',
  dataLoaded,
  onLoad,
}) {
  const canvasRef = useRef(null)
  const onLoadRef = useRef(onLoad)
  onLoadRef.current = onLoad
  const bmp = bitmap || shot?.thumbBitmap || null
  const fallbackSrc = !bmp && !shot?.imagePath ? shot?.thumbUrl || shot?.url || '' : ''

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !bmp) return
    canvas.width = bmp.width || 1
    canvas.height = bmp.height || 1
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bmp, 0, 0)
    }
    onLoadRef.current?.()
  }, [bmp])

  if (bmp) {
    return (
      <canvas
        ref={canvasRef}
        className={`imprints-protected-canvas ${className}`.trim()}
        aria-label={alt}
        role="img"
        data-loaded={dataLoaded}
        draggable={false}
        onContextMenu={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
      />
    )
  }

  if (fallbackSrc) {
    return (
      <img
        className={className}
        src={fallbackSrc}
        alt={alt}
        loading={loading}
        decoding={decoding}
        data-loaded={dataLoaded}
        draggable={false}
        onContextMenu={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
        onLoad={() => onLoadRef.current?.()}
      />
    )
  }

  return null
}
