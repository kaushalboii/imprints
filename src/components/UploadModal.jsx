import { useEffect, useRef, useState } from 'react'
import { prepareUploadedMemory } from '../utils/photoTools'
import ButtonCustom from './ButtonCustom'

const LOCATION_PRESETS = [
  { label: 'Bengaluru, IN', place: 'Bengaluru', country: 'India', lat: 12.9716, lng: 77.5946 },
  { label: 'Chennai, IN', place: 'Chennai', country: 'India', lat: 13.0827, lng: 80.2707 },
  { label: 'Mumbai, IN', place: 'Mumbai', country: 'India', lat: 19.076, lng: 72.8777 },
  { label: 'Ladakh, IN', place: 'Leh Ladakh', country: 'India', lat: 34.1526, lng: 77.5771 },
]

export default function UploadModal({ onClose, onSave }) {
  const inputRef = useRef(null)
  const [dragging, setDragging] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [items, setItems] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !saving) onClose?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, saving])

  const handleFiles = async (fileList) => {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'))
    if (!files.length) {
      setError('Please select valid image files (JPG, PNG, WebP).')
      return
    }
    setError('')
    setProcessing(true)
    try {
      const prepared = await Promise.all(files.map(prepareUploadedMemory))
      setItems((prev) => [...prev, ...prepared])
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

  const removeItem = (idx) => {
    setItems((prev) => prev.filter((_, i) => i !== idx))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!items.length || saving) return
    setError('')
    setSaving(true)
    try {
      const cleaned = items.map((it) => {
        const latStr = String(it.latitude ?? '').trim()
        const lngStr = String(it.longitude ?? '').trim()
        const latNum = latStr === '' ? null : Number(latStr)
        const lngNum = lngStr === '' ? null : Number(lngStr)
        return {
          ...it,
          latitude: Number.isFinite(latNum) ? latNum : null,
          longitude: Number.isFinite(lngNum) ? lngNum : null,
        }
      })
      await onSave(cleaned)
      onClose()
    } catch (err) {
      console.error(err)
      setError(err?.message || 'Could not save memories to your local vault.')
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
              EXIF camera, date & GPS tags are extracted automatically. Saved privately on this device.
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
            onChange={(e) => handleFiles(e.target.files)}
          />
          <span className="body">
            {processing ? 'Reading EXIF & generating pixel preview...' : 'Drop photos here or click to browse'}
          </span>
          <span className="caption" style={{ color: 'var(--neutral-content-support)' }}>
            Supports multi-photo upload · Stays 100% private in IndexedDB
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
                    <label>Place / City</label>
                    <input
                      className="imprints-input"
                      value={item.place}
                      onChange={(e) => updateItem(idx, { place: e.target.value })}
                      placeholder="Bengaluru"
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
                    <label>Map Pin (Optional Lat / Lng or Quick Preset)</label>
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
                          onClick={() =>
                            updateItem(idx, {
                              place: item.place || p.place,
                              country: item.country || p.country,
                              latitude: p.lat,
                              longitude: p.lng,
                            })
                          }
                        >
                          {p.place}
                        </button>
                      ))}
                    </div>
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
