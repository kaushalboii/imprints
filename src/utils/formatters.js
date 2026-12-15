export const FILTER_KEYS = ['model', 'lens', 'year', 'country']

export const FILTER_LABELS = {
  model: 'Camera',
  lens: 'Lens',
  year: 'Year',
  country: 'Place',
}

export function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : ''
}

export function extractYear(dateStr) {
  const clean = normalizeText(dateStr)
  const match = clean.match(/\b(19|20)\d{2}\b/)
  return match ? match[0] : ''
}

export function formatShotDateShort(dateStr) {
  if (!dateStr) return ''
  const parsed = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T12:00:00`)
  if (Number.isNaN(parsed.getTime())) return dateStr
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export function formatShotDateFull(dateStr) {
  if (!dateStr) return ''
  const parsed = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T12:00:00`)
  if (Number.isNaN(parsed.getTime())) return dateStr
  const now = new Date()
  const months =
    (now.getFullYear() - parsed.getFullYear()) * 12 +
    (now.getMonth() - parsed.getMonth())
  let ago = ''
  if (months <= 0) {
    const days = Math.max(0, Math.round((now - parsed) / 86400000))
    ago = days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
  } else if (months < 12) {
    ago = months === 1 ? '1 month ago' : `${months} months ago`
  } else {
    const years = Math.floor(months / 12)
    ago = years === 1 ? '1 year ago' : `${years} years ago`
  }
  const formatted = parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
  return `${formatted} · ${ago}`
}

export function toDMS(deg, isLat) {
  if (deg === null || deg === undefined || !Number.isFinite(deg)) return ''
  const abs = Math.abs(deg)
  const d = Math.floor(abs)
  const minFloat = (abs - d) * 60
  const m = Math.floor(minFloat)
  const s = Math.round((minFloat - m) * 60)
  const hemi = isLat ? (deg >= 0 ? 'N' : 'S') : deg >= 0 ? 'E' : 'W'
  return `${d}°${String(m).padStart(2, '0')}'${String(s).padStart(2, '0')}"${hemi}`
}

export function formatCoords(lat, lng) {
  if (
    lat === null ||
    lng === null ||
    lat === undefined ||
    lng === undefined ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng)
  ) {
    return ''
  }
  return `${toDMS(lat, true)} ${toDMS(lng, false)}`
}

export function getFilterValue(shot, key) {
  switch (key) {
    case 'model':
      return normalizeText(shot.camera)
    case 'lens':
      return shot.focalLength ? `${shot.focalLength}mm` : normalizeText(shot.lens)
    case 'year':
      return extractYear(shot.takenOn)
    case 'country':
      return normalizeText(shot.country || shot.place)
    default:
      return ''
  }
}

export function getFilterOptions(shots, key) {
  const values = new Set()
  for (const s of shots) {
    const v = getFilterValue(s, key)
    if (v) values.add(v)
  }
  const arr = Array.from(values)
  if (key === 'year') return arr.sort((a, b) => Number(b) - Number(a))
  if (key === 'lens') {
    return arr.sort((a, b) => (parseFloat(a) || 999) - (parseFloat(b) || 999))
  }
  return arr.sort((a, b) => a.localeCompare(b))
}

export function hasCoords(shot) {
  return (
    typeof shot?.latitude === 'number' &&
    typeof shot?.longitude === 'number' &&
    Number.isFinite(shot.latitude) &&
    Number.isFinite(shot.longitude)
  )
}
