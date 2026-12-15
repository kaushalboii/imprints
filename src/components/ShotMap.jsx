import { useEffect, useMemo, useState } from 'react'
import { hasCoords } from '../utils/formatters'
import MapView from './MapView'
import ButtonCustom from './ButtonCustom'

export default function ShotMap({ shots, theme, onSelectShot, onOpenUpload }) {
  const [revealed, setRevealed] = useState(false)

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      requestAnimationFrame(() => setRevealed(true))
    })
    return () => cancelAnimationFrame(id)
  }, [])

  const mappedShots = useMemo(() => shots.filter(hasCoords), [shots])
  const firstMapped = mappedShots[0]
  const firstLng = firstMapped?.longitude
  const firstLat = firstMapped?.latitude

  const initialCenter = useMemo(() => {
    if (firstLng === undefined || firstLat === undefined) return [77.6, 20.5]
    return [firstLng, firstLat]
  }, [firstLng, firstLat])

  return (
    <div className="shot-map">
      <div className={`shot-map-mask ${revealed ? 'is-revealed' : ''}`.trim()}>
        <MapView
          markers={mappedShots}
          center={initialCenter}
          zoom={2.15}
          globe
          interactive
          theme={theme}
          onSelectMarker={(shot) => onSelectShot?.(shot, null)}
        />
      </div>

      {mappedShots.length === 0 && (
        <div
          style={{
            position: 'absolute',
            bottom: 'var(--space-24)',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 4,
            display: 'flex',
            alignItems: 'center',
            gap: 'var(--space-12)',
            padding: 'var(--space-8) var(--space-16)',
            borderRadius: 'var(--radius-full)',
            background: 'var(--neutral-surface-main)',
            border: 'var(--stroke-components) solid var(--neutral-border-components)',
          }}
        >
          <span className="caption">No GPS coordinates on your current memories yet.</span>
          <ButtonCustom type="button" size="s" variant="secondary" label="Add memory" onClick={onOpenUpload} />
        </div>
      )}
    </div>
  )
}
