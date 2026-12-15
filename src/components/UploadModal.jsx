import { useEffect, useRef, useState } from 'react'
import { prepareUploadedMemory } from '../utils/photoTools'
import { geocodePlaceName, reverseGeocode } from '../utils/geocode'
import ButtonCustom from './ButtonCustom'

const LOCATION_PRESETS = [
  { label: 'Chennai, IN', place: 'Chennai', country: 'India', lat: 13.0827, lng: 80.2707 },
  { label: 'Bengaluru, IN', place: 'Bengaluru', country: 'India', lat: 12.9716, lng: 77.5946 },
  { label: 'Mumbai, IN', place: 'Mumbai', country: 'India', lat: 19.076, lng: 72.8777 },
  { label: 'Ladakh, IN', place: 'Leh Ladakh', country: 'India', lat: 34.1526, lng: 77.5771 },
]

export default function UploadModal({ onClose, onSave }) {
  const inputRef = useRef(null)
  const geocodeTimersRef = useRef(new Map())
  const [dragging, setDragging] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [items, setItems] = useState([])
  const [pinHints, setPinHints] = useState({})
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !saving) onClose?.()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      for (const timer of geocodeTimersRef.current.values()) clearTimeout(timer)
    }
  }, [onClose, saving])

  const handleFiles = async (fileList) => {
    const incoming = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'))
    if (!incoming.length) {
      setError('Please select valid image files (JPG, PNG, WebP).')
      return
    }
    const existingKeys = new Set(items.map((it) => it._fileKey).filter(Boolean))
    const files = incoming.filter((f) => {
      const k = `${f.name}:${f.size}:${f.lastModified}`
      if (existingKeys.has(k)) return false
      existingKeys.add(k)
      return true
    })
    if (!files.length) return

    setError('')
    setProcessing(true)
    try {
      const prepared = await Promise.all(
        files.map(async (f) => {
          const item = await prepareUploadedMemory(f)
          return { ...item, _fileKey: `${f.name}:${f.size}:${f.lastModified}` }
        }),
      )
      setItems((prev) => [...prev, ...prepared])
      setPinHints((prev) => {
        const next = { ...prev }
        for (const it of prepared) {
          if (it.latitude != null && it.longitude != null) {
            const locLabel = [it.place, it.country].filter(Boolean).join(', ')
            next[it.id] = locLabel
              ? `Extracted from photo: ${locLabel} (${it.latitude}, ${it.longitude})`
              : `Extracted GPS from photo: ${it.latitude}, ${it.longitude}`
          }
        }
        return next
      })
    } catch (err) {
      console.error(err)
      setError('Could not process one or more images.')
    } finally {
      setProcessing(false)
    }
  }

  const updateItem = (idx, patch) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)))
  }

  const scheduleAutoGeocode = (itemId, placeVal, countryVal) => {
    const existingTimer = geocodeTimersRef.current.get(itemId)
    if (existingTimer) clearTimeout(existingTimer)
    if (!placeVal || placeVal.trim().length < 2) return

    const timer = setTimeout(async () => {
      const geo = await geocodePlaceName(placeVal, countryVal)
      if (!geo) return
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== itemId) return it
          // Preserve manual or EXIF edits if user typed a different place meanwhile
          if (it.place.trim().toLowerCase() !== placeVal.trim().toLowerCase()) return it
          return {
            ...it,
            country: it.country || geo.country,
            latitude: geo.lat,
            longitude: geo.lng,
          }
        }),
      )
      setPinHints((prev) => ({
        ...prev,
        [itemId]: `Auto-pinned: ${geo.place}${geo.country ? `, ${geo.country}` : ''} (${geo.lat}, ${geo.lng})`,
      }))
    }, 520)

    geocodeTimersRef.current.set(itemId, timer)
  }

  const removeItem = (idx) => {
    setItems((prev) => prev.filter((_, i) => i !== idx))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!items.length || saving) return
    setError('')
    setSaving(true)
    try {
      // Ensure any pending place name without coordinates gets geocoded before saving
      const resolved = await Promise.all(
        items.map(async (it) => {
          const cleanItem = { ...it }
          delete cleanItem._fileKey
          let latStr = String(cleanItem.latitude ?? '').trim()
          let lngStr = String(cleanItem.longitude ?? '').trim()
          if ((!latStr || !lngStr) && cleanItem.place?.trim().length >= 2) {
            const geo = await geocodePlaceName(cleanItem.place, cleanItem.country)
            if (geo) {
              latStr = String(geo.lat)
              lngStr = String(geo.lng)
              if (!cleanItem.country) cleanItem.country = geo.country
            }
          }
          let latNum = latStr === '' ? null : Number(latStr)
          let lngNum = lngStr === '' ? null : Number(lngStr)
          if (Number.isFinite(latNum) && Number.isFinite(lngNum) && !cleanItem.place?.trim()) {
            const rev = await reverseGeocode(latNum, lngNum)
            if (rev) {
              cleanItem.place = rev.place || cleanItem.place
              cleanItem.country = cleanItem.country || rev.country || ''
            }
          }
          return {
            ...cleanItem,
            latitude: Number.isFinite(latNum) ? latNum : null,
            longitude: Number.isFinite(lngNum) ? lngNum : null,
          }
        }),
      )
      await onSave(resolved)
      onClose()
    } catch (err) {
      console.error(err)
      setError(err?.message || 'Could not save memories to your vault.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="imprints-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Upload Private Memories"
      onClick={onClose}
    >
      <div className="imprints-modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="imprints-modal-header">
          <div>
            <h2 className="title6">Add Private Memory</h2>
            <p className="caption" style={{ color: 'var(--neutral-content-support)', marginTop: 4 }}>
              EXIF camera, date &amp; GPS tags extract automatically. Type any city name (e.g. Chennai) to auto-pin coordinates.
            </p>
          </div>
          <button
            type="button"
            className="imprints-modal-close"
            onClick={onClose}
            aria-label="Close upload dialog"
          >
            ✕
          </button>
        </div>

        <div
          className="imprints-dropzone"
          data-drag={dragging ? 'true' : 'false'}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            handleFiles(e.dataTransfer.files)
          }}
        >
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => {
              handleFiles(e.target.files)
              e.target.value = ''
            }}
          />
          <span className="body">
            {processing ? 'Reading EXIF & generating pixel preview...' : 'Drop photos here or click to browse'}
          </span>
          <span className="caption" style={{ color: 'var(--neutral-content-support)' }}>
            Supports multi-photo upload · Saved privately on your server vault
          </span>
        </div>

        {error && (
          <div className="caption" style={{ color: 'var(--color-content-error)' }}>
            {error}
          </div>
        )}

        {items.length > 0 && (
          <form onSubmit={handleSubmit} className="imprints-upload-list">
            {items.map((item, idx) => (
              <div key={item.id} className="imprints-upload-item">
                <div>
                  <img
                    src={item.thumbUrl || item.url}
                    alt={item.title}
                    className="imprints-upload-thumb"
                  />
                  <button
                    type="button"
                    className="imprints-pill-btn imprints-pill-btn-danger"
                    style={{ width: '100%', justifyContent: 'center', marginTop: 8, height: 26 }}
                    onClick={() => removeItem(idx)}
                  >
                    Remove
                  </button>
                </div>

                <div className="imprints-form-grid">
                  <div className="imprints-field imprints-field-full">
                    <label>Memory Title</label>
                    <input
                      className="imprints-input"
                      value={item.title}
                      onChange={(e) => updateItem(idx, { title: e.target.value })}
                      placeholder="Evening walk after rain..."
                    />
                  </div>
                  <div className="imprints-field">
                    <label>Place / City (auto-maps GPS)</label>
                    <input
                      className="imprints-input"
                      value={item.place}
                      onChange={(e) => {
                        const val = e.target.value
                        updateItem(idx, { place: val })
                        scheduleAutoGeocode(item.id, val, item.country)
                      }}
                      placeholder="e.g. Chennai"
                    />
                  </div>
                  <div className="imprints-field">
                    <label>Country</label>
                    <input
                      className="imprints-input"
                      value={item.country}
                      onChange={(e) => updateItem(idx, { country: e.target.value })}
                      placeholder="India"
                    />
                  </div>
                  <div className="imprints-field">
                    <label>Date Taken</label>
                    <input
                      type="date"
                      className="imprints-input"
                      value={item.takenOn}
                      onChange={(e) => updateItem(idx, { takenOn: e.target.value })}
                    />
                  </div>
                  <div className="imprints-field">
                    <label>Camera</label>
                    <input
                      className="imprints-input"
                      value={item.camera}
                      onChange={(e) => updateItem(idx, { camera: e.target.value })}
                      placeholder="e.g. iPhone 15 Pro"
                    />
                  </div>
                  <div className="imprints-field imprints-field-full">
                    <label>Map Pin (Auto-filled from Place or Preset)</label>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <input
                        className="imprints-input"
                        style={{ flex: 1, minWidth: 90 }}
                        placeholder="Latitude"
                        value={item.latitude ?? ''}
                        onChange={(e) => updateItem(idx, { latitude: e.target.value })}
                      />
                      <input
                        className="imprints-input"
                        style={{ flex: 1, minWidth: 90 }}
                        placeholder="Longitude"
                        value={item.longitude ?? ''}
                        onChange={(e) => updateItem(idx, { longitude: e.target.value })}
                      />
                      {LOCATION_PRESETS.map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          className="imprints-pill-btn"
                          style={{ height: 30, fontSize: 11 }}
                          onClick={() => {
                            updateItem(idx, {
                              place: item.place || p.place,
                              country: item.country || p.country,
                              latitude: p.lat,
                              longitude: p.lng,
                            })
                            setPinHints((prev) => ({
                              ...prev,
                              [item.id]: `Pinned: ${p.place}, ${p.country} (${p.lat}, ${p.lng})`,
                            }))
                          }}
                        >
                          {p.place}
                        </button>
                      ))}
                    </div>
                    {pinHints[item.id] && (
                      <span className="caption" style={{ color: 'var(--neutral-content-support)', marginTop: 2 }}>
                        {pinHints[item.id]}
                      </span>
                    )}
                  </div>
                  <div className="imprints-field imprints-field-full">
                    <label>Private Note</label>
                    <textarea
                      className="imprints-textarea"
                      value={item.note}
                      onChange={(e) => updateItem(idx, { note: e.target.value })}
                      placeholder="Keep a private story or feeling attached to this moment..."
                    />
                  </div>
                </div>
              </div>
            ))}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <ButtonCustom type="button" variant="secondary" size="m" label="Cancel" onClick={onClose} />
              <ButtonCustom
                type="submit"
                variant="primary"
                size="m"
                disabled={saving}
                label={saving ? 'Saving...' : `Save ${items.length} ${items.length === 1 ? 'Memory' : 'Memories'}`}
              />
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
