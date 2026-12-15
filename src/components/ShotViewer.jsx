import { useEffect, useMemo, useRef, useState } from 'react'
import { formatCoords, formatShotDateFull, hasCoords } from '../utils/formatters'
import { geocodePlaceName } from '../utils/geocode'
import { loadFullMediaBitmap } from '../services/memoryStore'
import MapView from './MapView'
import ProtectedPhoto from './ProtectedPhoto'

function computeTargetPhotoRect(shot) {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const desktop = vw > 1200
  const rightReserved = desktop ? 400 : 0
  const padX = desktop ? 48 : 20
  const padY = desktop ? 36 : 80
  const maxW = Math.max(200, vw - rightReserved - padX * 2)
  const maxH = Math.max(200, vh - padY * 2)
  const ratio = shot?.width && shot?.height ? shot.width / shot.height : 0.75
  let w = maxW
  let h = w / ratio
  if (h > maxH) {
    h = maxH
    w = h * ratio
  }
  const left = (vw - rightReserved - w) / 2
  const top = (vh - h) / 2
  return { left, top, width: w, height: h }
}

function RowIcon({ type }) {
  const common = {
    className: 'shot-viewer-icon',
    width: 16,
    height: 16,
    viewBox: '0 0 16 16',
    fill: 'none',
    'aria-hidden': true,
  }
  if (type === 'location') {
    return (
      <svg {...common}>
        <path
          d="M8 13.75C8 13.75 12.25 10.1 12.25 6.75C12.25 4.4 10.35 2.5 8 2.5C5.65 2.5 3.75 4.4 3.75 6.75C3.75 10.1 8 13.75 8 13.75Z"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
        <circle cx="8" cy="6.75" r="1.4" stroke="currentColor" strokeWidth="1.3" />
      </svg>
    )
  }
  if (type === 'date') {
    return (
      <svg {...common}>
        <rect x="2.5" y="3.25" width="11" height="10.25" rx="2" stroke="currentColor" strokeWidth="1.3" />
        <path d="M5.25 2V4.25M10.75 2V4.25M2.5 6.5H13.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    )
  }
  if (type === 'camera') {
    return (
      <svg {...common}>
        <path
          d="M2.5 5.25C2.5 4.56 3.06 4 3.75 4H5.2L6.1 2.75H9.9L10.8 4H12.25C12.94 4 13.5 4.56 13.5 5.25V11.75C13.5 12.44 12.94 13 12.25 13H3.75C3.06 13 2.5 12.44 2.5 11.75V5.25Z"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
        <circle cx="8" cy="8.5" r="2.1" stroke="currentColor" strokeWidth="1.3" />
      </svg>
    )
  }
  if (type === 'optics') {
    return (
      <svg {...common}>
        <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.3" />
        <circle cx="8" cy="8" r="2.1" stroke="currentColor" strokeWidth="1.3" />
      </svg>
    )
  }
  if (type === 'exposure') {
    return (
      <svg {...common}>
        <circle cx="8" cy="8" r="3" stroke="currentColor" strokeWidth="1.3" />
        <path
          d="M8 2V3.3M8 12.7V14M2 8H3.3M12.7 8H14M3.75 3.75L4.7 4.7M11.3 11.3L12.25 12.25M12.25 3.75L11.3 4.7M4.7 11.3L3.75 12.25"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
      </svg>
    )
  }
  if (type === 'coords') {
    return (
      <svg {...common}>
        <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.3" />
        <path d="M2.5 8H13.5M8 2.5C9.6 4.2 9.6 11.8 8 13.5M8 2.5C6.4 4.2 6.4 11.8 8 13.5" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    )
  }
  return (
    <svg {...common}>
      <path d="M2.5 12L6.25 6.5L9.25 10.25L11.25 7.75L13.5 12H2.5Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    </svg>
  )
}

export default function ShotViewer({
  shot,
  sourceRect,
  shots = [],
  theme = 'dark',
  canEdit = false,
  onClose,
  onNavigate,
  onUpdateShot,
  onDeleteShot,
  onRequestUnlock,
}) {
  const [mobileDetailsOpen, setMobileDetailsOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [imageLoaded, setImageLoaded] = useState(false)
  const [fullBitmap, setFullBitmap] = useState(shot?.thumbBitmap || null)
  const [pinHint, setPinHint] = useState('')
  const [draft, setDraft] = useState({})
  const [targetRect, setTargetRect] = useState(() => computeTargetPhotoRect(shot))
  const photoWrapRef = useRef(null)
  const geocodeTimerRef = useRef(null)

  useEffect(() => {
    let active = true
    setFullBitmap(shot?.thumbBitmap || null)
    setImageLoaded(false)
    if (shot?.imagePath) {
      loadFullMediaBitmap(shot)
        .then((resolved) => {
          if (active && resolved) setFullBitmap(resolved)
        })
        .catch(() => {})
    }
    const idx = shots.findIndex((s) => s.id === shot?.id)
    if (idx >= 0) {
      for (const neighbor of [shots[idx + 1], shots[idx - 1]]) {
        if (neighbor?.imagePath) {
          loadFullMediaBitmap(neighbor).catch(() => {})
        }
      }
    }
    return () => {
      active = false
    }
  }, [shot, shots])

  useEffect(() => {
    setDraft({
      title: shot?.title || '',
      place: shot?.place || '',
      country: shot?.country || '',
      takenOn: shot?.takenOn || '',
      camera: shot?.camera || '',
      lens: shot?.lens || '',
      focalLength: shot?.focalLength || '',
      aperture: shot?.aperture || '',
      speed: shot?.speed || '',
      iso: shot?.iso || '',
      altitude: shot?.altitude ?? '',
      note: shot?.note || '',
      latitude: shot?.latitude ?? '',
      longitude: shot?.longitude ?? '',
      visibility: shot?.visibility || 'private',
    })
    setEditing(false)
    setConfirmDelete(false)
    setImageLoaded(false)
    setPinHint('')
    setTargetRect(computeTargetPhotoRect(shot))
  }, [shot])

  useEffect(() => {
    const onResize = () => setTargetRect(computeTargetPhotoRect(shot))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [shot])

  useEffect(() => {
    const el = photoWrapRef.current
    if (!el || !sourceRect) return
    const t = computeTargetPhotoRect(shot)
    const dx = sourceRect.left - t.left
    const dy = sourceRect.top - t.top
    const sx = sourceRect.width / t.width
    const sy = sourceRect.height / t.height
    el.style.transformOrigin = 'top left'
    el.style.transition = 'none'
    el.style.transform = `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        el.style.transition = 'transform 0.56s cubic-bezier(0.16, 1, 0.3, 1)'
        el.style.transform = 'translate(0px, 0px) scale(1, 1)'
      })
    })
  }, [shot, sourceRect])

  const currentIdx = useMemo(() => shots.findIndex((s) => s.id === shot?.id), [shots, shot?.id])

  const goPrev = () => {
    if (shots.length <= 1 || currentIdx < 0) return
    const prev = shots[(currentIdx - 1 + shots.length) % shots.length]
    if (prev) onNavigate?.(prev)
  }

  const goNext = () => {
    if (shots.length <= 1 || currentIdx < 0) return
    const next = shots[(currentIdx + 1) % shots.length]
    if (next) onNavigate?.(next)
  }

  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target?.tagName
      if (e.key === 'Escape') {
        if (editing) setEditing(false)
        else onClose?.()
      } else if (!editing && tag !== 'INPUT' && tag !== 'TEXTAREA') {
        if (e.key === 'ArrowRight' && shots.length > 1) {
          const next = shots[(currentIdx + 1) % shots.length]
          if (next) onNavigate?.(next)
        } else if (e.key === 'ArrowLeft' && shots.length > 1) {
          const prev = shots[(currentIdx - 1 + shots.length) % shots.length]
          if (prev) onNavigate?.(prev)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editing, currentIdx, shots, onClose, onNavigate])

  if (!shot) return null

  const exposureParts = [
    shot.aperture ? `f/${shot.aperture}` : null,
    shot.speed || null,
    shot.iso ? `ISO ${shot.iso}` : null,
  ].filter(Boolean)

  const scheduleEditGeocode = (placeVal, countryVal) => {
    if (geocodeTimerRef.current) clearTimeout(geocodeTimerRef.current)
    if (!placeVal || placeVal.trim().length < 2) return
    geocodeTimerRef.current = setTimeout(async () => {
      const geo = await geocodePlaceName(placeVal, countryVal)
      if (!geo) return
      setDraft((prev) => {
        if ((prev.place || '').trim().toLowerCase() !== placeVal.trim().toLowerCase()) return prev
        return {
          ...prev,
          country: prev.country || geo.country,
          latitude: geo.lat,
          longitude: geo.lng,
        }
      })
      setPinHint(`Auto-pinned: ${geo.place}${geo.country ? `, ${geo.country}` : ''} (${geo.lat}, ${geo.lng})`)
    }, 520)
  }

  const handleSaveEdit = async (e) => {
    e.preventDefault()
    let latStr = String(draft.latitude ?? '').trim()
    let lngStr = String(draft.longitude ?? '').trim()
    let nextCountry = draft.country.trim()
    if ((!latStr || !lngStr) && draft.place.trim().length >= 2) {
      const geo = await geocodePlaceName(draft.place, nextCountry)
      if (geo) {
        latStr = String(geo.lat)
        lngStr = String(geo.lng)
        if (!nextCountry) nextCountry = geo.country
      }
    }
    const altStr = String(draft.altitude ?? '').trim()
    const latNum = latStr === '' ? null : Number(latStr)
    const lngNum = lngStr === '' ? null : Number(lngStr)
    const altNum = altStr === '' ? null : Number(altStr)
    onUpdateShot?.(shot.id, {
      title: draft.title.trim() || 'Untitled Memory',
      place: draft.place.trim(),
      country: nextCountry,
      takenOn: draft.takenOn,
      camera: draft.camera.trim(),
      lens: draft.lens.trim(),
      focalLength: draft.focalLength.trim(),
      aperture: draft.aperture.trim(),
      speed: draft.speed.trim(),
      iso: draft.iso.trim(),
      altitude: Number.isFinite(altNum) ? altNum : null,
      note: draft.note.trim(),
      latitude: Number.isFinite(latNum) ? latNum : null,
      longitude: Number.isFinite(lngNum) ? lngNum : null,
      visibility: draft.visibility,
    })
    setEditing(false)
  }

  return (
    <div
      className="shot-viewer"
      role="dialog"
      aria-modal="true"
      aria-label={shot.title || 'Memory details'}
    >
      <div className="shot-viewer-backdrop" onClick={onClose} />

      <div
        ref={photoWrapRef}
        className="shot-viewer-photo"
        onClick={onClose}
        style={{
          left: targetRect.left,
          top: targetRect.top,
          width: targetRect.width,
          height: targetRect.height,
          borderRadius: 'var(--radius-8)',
        }}
      >
        <ProtectedPhoto
          shot={shot}
          bitmap={fullBitmap || shot.thumbBitmap}
          className="shot-viewer-image"
          alt={shot.title || 'Memory'}
          dataLoaded={imageLoaded ? '' : undefined}
          onLoad={() => setImageLoaded(true)}
        />
      </div>

      <aside className={`shot-viewer-panel ${mobileDetailsOpen ? 'is-visible' : ''}`.trim()}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span className="imprints-private-tag">
            <span>{shot.visibility === 'private' ? 'Private Vault' : 'Local'}</span>
            {shot.isSample ? ' · Sample' : ''}
          </span>
          <button
            type="button"
            className="imprints-modal-close"
            onClick={onClose}
            aria-label="Close viewer"
          >
            ✕
          </button>
        </div>

        {editing ? (
          <form onSubmit={handleSaveEdit} className="imprints-form-grid">
            <div className="imprints-field imprints-field-full">
              <label>Title</label>
              <input
                className="imprints-input"
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              />
            </div>
            <div className="imprints-field">
              <label>Place / City (auto-pins GPS)</label>
              <input
                className="imprints-input"
                value={draft.place}
                onChange={(e) => {
                  const val = e.target.value
                  setDraft({ ...draft, place: val })
                  scheduleEditGeocode(val, draft.country)
                }}
              />
            </div>
            <div className="imprints-field">
              <label>Country</label>
              <input
                className="imprints-input"
                value={draft.country}
                onChange={(e) => setDraft({ ...draft, country: e.target.value })}
              />
            </div>
            <div className="imprints-field">
              <label>Date Taken</label>
              <input
                type="date"
                className="imprints-input"
                value={draft.takenOn}
                onChange={(e) => setDraft({ ...draft, takenOn: e.target.value })}
              />
            </div>
            <div className="imprints-field">
              <label>Camera</label>
              <input
                className="imprints-input"
                value={draft.camera}
                onChange={(e) => setDraft({ ...draft, camera: e.target.value })}
              />
            </div>
            <div className="imprints-field">
              <label>Lens</label>
              <input
                className="imprints-input"
                value={draft.lens}
                onChange={(e) => setDraft({ ...draft, lens: e.target.value })}
                placeholder="e.g. 35mm f/1.8"
              />
            </div>
            <div className="imprints-field">
              <label>Focal (mm)</label>
              <input
                className="imprints-input"
                value={draft.focalLength}
                onChange={(e) => setDraft({ ...draft, focalLength: e.target.value })}
              />
            </div>
            <div className="imprints-field">
              <label>Aperture / Speed / ISO</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  className="imprints-input"
                  placeholder="f/"
                  value={draft.aperture}
                  onChange={(e) => setDraft({ ...draft, aperture: e.target.value })}
                />
                <input
                  className="imprints-input"
                  placeholder="1/250"
                  value={draft.speed}
                  onChange={(e) => setDraft({ ...draft, speed: e.target.value })}
                />
                <input
                  className="imprints-input"
                  placeholder="ISO"
                  value={draft.iso}
                  onChange={(e) => setDraft({ ...draft, iso: e.target.value })}
                />
              </div>
            </div>
            <div className="imprints-field">
              <label>Elevation (m)</label>
              <input
                className="imprints-input"
                placeholder="e.g. 920"
                value={draft.altitude}
                onChange={(e) => setDraft({ ...draft, altitude: e.target.value })}
              />
            </div>
            <div className="imprints-field imprints-field-full">
              <label>Latitude / Longitude</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  className="imprints-input"
                  placeholder="Lat"
                  value={draft.latitude}
                  onChange={(e) => setDraft({ ...draft, latitude: e.target.value })}
                />
                <input
                  className="imprints-input"
                  placeholder="Lng"
                  value={draft.longitude}
                  onChange={(e) => setDraft({ ...draft, longitude: e.target.value })}
                />
              </div>
              {pinHint && (
                <span className="caption" style={{ color: 'var(--neutral-content-support)', marginTop: 2 }}>
                  {pinHint}
                </span>
              )}
            </div>
            <div className="imprints-field imprints-field-full">
              <label>Private Note</label>
              <textarea
                className="imprints-textarea"
                value={draft.note}
                onChange={(e) => setDraft({ ...draft, note: e.target.value })}
                placeholder="Write what happened in this moment..."
              />
            </div>
            <div className="imprints-viewer-controls imprints-field-full">
              <button type="submit" className="imprints-pill-btn imprints-pill-btn-primary">
                Save changes
              </button>
              <button
                type="button"
                className="imprints-pill-btn"
                onClick={() => setEditing(false)}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-12)' }}>
              <h2 className="title5" style={{ fontSize: 'var(--size-title6)' }}>
                {shot.title || shot.place || 'Untitled Memory'}
              </h2>
              {shot.note && <div className="imprints-viewer-note">{shot.note}</div>}
            </div>

            <div className="shot-viewer-rows">
              {(shot.place || shot.country) && (
                <div className="shot-viewer-row">
                  <RowIcon type="location" />
                  <div className="shot-viewer-text">
                    <span className="shot-viewer-value body">
                      {[shot.place, shot.country].filter(Boolean).join(', ')}
                    </span>
                    <span className="shot-viewer-label caption">Location</span>
                  </div>
                </div>
              )}
              {shot.takenOn && (
                <div className="shot-viewer-row">
                  <RowIcon type="date" />
                  <div className="shot-viewer-text">
                    <span className="shot-viewer-value body">
                      {formatShotDateFull(shot.takenOn)}
                    </span>
                    <span className="shot-viewer-label caption">Captured</span>
                  </div>
                </div>
              )}
              {shot.camera && (
                <div className="shot-viewer-row">
                  <RowIcon type="camera" />
                  <div className="shot-viewer-text">
                    <span className="shot-viewer-value body">{shot.camera}</span>
                    <span className="shot-viewer-label caption">Camera</span>
                  </div>
                </div>
              )}
              {(shot.lens || shot.focalLength) && (
                <div className="shot-viewer-row">
                  <RowIcon type="optics" />
                  <div className="shot-viewer-text">
                    <span className="shot-viewer-value body">
                      {[shot.lens, shot.focalLength ? `${shot.focalLength}mm` : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    <span className="shot-viewer-label caption">Optics</span>
                  </div>
                </div>
              )}
              {exposureParts.length > 0 && (
                <div className="shot-viewer-row">
                  <RowIcon type="exposure" />
                  <div className="shot-viewer-text">
                    <span className="shot-viewer-value body">{exposureParts.join(' · ')}</span>
                    <span className="shot-viewer-label caption">Exposure</span>
                  </div>
                </div>
              )}
              {hasCoords(shot) && (
                <div className="shot-viewer-row">
                  <RowIcon type="coords" />
                  <div className="shot-viewer-text">
                    <span className="shot-viewer-value caption" style={{ fontFamily: 'var(--font-mono)' }}>
                      {formatCoords(shot.latitude, shot.longitude)}
                    </span>
                    <span className="shot-viewer-label caption">Coordinates</span>
                  </div>
                </div>
              )}
              {shot.altitude !== null && shot.altitude !== undefined && (
                <div className="shot-viewer-row">
                  <RowIcon type="elevation" />
                  <div className="shot-viewer-text">
                    <span className="shot-viewer-value body">{shot.altitude}m</span>
                    <span className="shot-viewer-label caption">Elevation</span>
                  </div>
                </div>
              )}
            </div>

            {hasCoords(shot) && (
              <div className="shot-viewer-globe-frame">
                <div className="shot-viewer-globe">
                  <MapView
                    markers={[{ ...shot, active: true }]}
                    center={[shot.longitude, shot.latitude]}
                    zoom={1.85}
                    globe
                    interactive={false}
                    size="s"
                    theme={theme}
                  />
                </div>
              </div>
            )}

            <div className="imprints-viewer-controls">
              {canEdit ? (
                <>
                  <button
                    type="button"
                    className="imprints-pill-btn"
                    onClick={() => setEditing(true)}
                  >
                    Edit details
                  </button>
                  {!confirmDelete ? (
                    <button
                      type="button"
                      className="imprints-pill-btn imprints-pill-btn-danger"
                      onClick={() => setConfirmDelete(true)}
                    >
                      Delete
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="imprints-pill-btn imprints-pill-btn-danger"
                      onClick={() => onDeleteShot?.(shot.id)}
                    >
                      Confirm delete
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  className="imprints-pill-btn imprints-pill-btn-primary"
                  onClick={onRequestUnlock}
                >
                  Unlock Private Vault to Edit
                </button>
              )}
            </div>

            {shots.length > 1 && currentIdx >= 0 && (
              <div className="imprints-viewer-nav">
                <button
                  type="button"
                  className="imprints-pill-btn"
                  onClick={goPrev}
                  aria-label="Previous memory"
                >
                  ← Prev
                </button>
                <span className="caption" style={{ color: 'var(--neutral-content-support)', fontVariantNumeric: 'tabular-nums' }}>
                  {currentIdx + 1} / {shots.length}
                </span>
                <button
                  type="button"
                  className="imprints-pill-btn"
                  onClick={goNext}
                  aria-label="Next memory"
                >
                  Next →
                </button>
              </div>
            )}
          </>
        )}
      </aside>

      <div className="shot-viewer-controls">
        {shots.length > 1 && (
          <button type="button" className="shot-viewer-button label" onClick={goPrev} aria-label="Previous memory">
            ←
          </button>
        )}
        <button
          type="button"
          className={`shot-viewer-button label ${mobileDetailsOpen ? 'is-active' : ''}`.trim()}
          onClick={() => setMobileDetailsOpen((v) => !v)}
        >
          {mobileDetailsOpen ? 'Photo' : 'Details'}
        </button>
        {shots.length > 1 && (
          <button type="button" className="shot-viewer-button label" onClick={goNext} aria-label="Next memory">
            →
          </button>
        )}
        <button type="button" className="shot-viewer-button label" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  )
}
