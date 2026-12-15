/**
 * Resolves a city/place name (e.g. "Chennai", "Ooty", "Tokyo") into latitude,
 * longitude, and country automatically using an instant built-in gazetteer
 * followed by OpenStreetMap Nominatim geocoding.
 */

const BUILTIN_PLACES = {
  chennai: { place: 'Chennai', country: 'India', lat: 13.0827, lng: 80.2707 },
  madras: { place: 'Chennai', country: 'India', lat: 13.0827, lng: 80.2707 },
  bengaluru: { place: 'Bengaluru', country: 'India', lat: 12.9716, lng: 77.5946 },
  bangalore: { place: 'Bengaluru', country: 'India', lat: 12.9716, lng: 77.5946 },
  mumbai: { place: 'Mumbai', country: 'India', lat: 19.076, lng: 72.8777 },
  delhi: { place: 'New Delhi', country: 'India', lat: 28.6139, lng: 77.209 },
  'new delhi': { place: 'New Delhi', country: 'India', lat: 28.6139, lng: 77.209 },
  hyderabad: { place: 'Hyderabad', country: 'India', lat: 17.385, lng: 78.4867 },
  kolkata: { place: 'Kolkata', country: 'India', lat: 22.5726, lng: 88.3639 },
  pune: { place: 'Pune', country: 'India', lat: 18.5204, lng: 73.8567 },
  kochi: { place: 'Kochi', country: 'India', lat: 9.9312, lng: 76.2673 },
  puducherry: { place: 'Puducherry', country: 'India', lat: 11.9416, lng: 79.8083 },
  pondicherry: { place: 'Puducherry', country: 'India', lat: 11.9416, lng: 79.8083 },
  coimbatore: { place: 'Coimbatore', country: 'India', lat: 11.0168, lng: 76.9558 },
  madurai: { place: 'Madurai', country: 'India', lat: 9.9252, lng: 78.1198 },
  trichy: { place: 'Tiruchirappalli', country: 'India', lat: 10.7905, lng: 78.7047 },
  salem: { place: 'Salem', country: 'India', lat: 11.6643, lng: 78.146 },
  ooty: { place: 'Ooty', country: 'India', lat: 11.4102, lng: 76.695 },
  kodaikanal: { place: 'Kodaikanal', country: 'India', lat: 10.2381, lng: 77.4892 },
  munnar: { place: 'Munnar', country: 'India', lat: 10.0889, lng: 77.0595 },
  mysuru: { place: 'Mysuru', country: 'India', lat: 12.2958, lng: 76.6394 },
  mysore: { place: 'Mysuru', country: 'India', lat: 12.2958, lng: 76.6394 },
  'nandi hills': { place: 'Nandi Hills', country: 'India', lat: 13.3702, lng: 77.6835 },
  goa: { place: 'Goa', country: 'India', lat: 15.2993, lng: 74.124 },
  jaipur: { place: 'Jaipur', country: 'India', lat: 26.9124, lng: 75.7873 },
  udaipur: { place: 'Udaipur', country: 'India', lat: 24.5854, lng: 73.7125 },
  jaisalmer: { place: 'Jaisalmer', country: 'India', lat: 26.9157, lng: 70.9083 },
  ladakh: { place: 'Leh Ladakh', country: 'India', lat: 34.1526, lng: 77.5771 },
  leh: { place: 'Leh', country: 'India', lat: 34.1526, lng: 77.5771 },
  manali: { place: 'Manali', country: 'India', lat: 32.2432, lng: 77.1892 },
  shimla: { place: 'Shimla', country: 'India', lat: 31.1048, lng: 77.1734 },
  rishikesh: { place: 'Rishikesh', country: 'India', lat: 30.0869, lng: 78.2676 },
  varanasi: { place: 'Varanasi', country: 'India', lat: 25.3176, lng: 82.9739 },
  darjeeling: { place: 'Darjeeling', country: 'India', lat: 27.041, lng: 88.2663 },
  ahmedabad: { place: 'Ahmedabad', country: 'India', lat: 23.0225, lng: 72.5714 },
  chandigarh: { place: 'Chandigarh', country: 'India', lat: 30.7333, lng: 76.7794 },
  tokyo: { place: 'Tokyo', country: 'Japan', lat: 35.6762, lng: 139.6503 },
  kyoto: { place: 'Kyoto', country: 'Japan', lat: 35.0116, lng: 135.7681 },
  london: { place: 'London', country: 'United Kingdom', lat: 51.5072, lng: -0.1276 },
  paris: { place: 'Paris', country: 'France', lat: 48.8566, lng: 2.3522 },
  'new york': { place: 'New York', country: 'United States', lat: 40.7128, lng: -74.006 },
  'san francisco': { place: 'San Francisco', country: 'United States', lat: 37.7749, lng: -122.4194 },
  singapore: { place: 'Singapore', country: 'Singapore', lat: 1.3521, lng: 103.8198 },
  dubai: { place: 'Dubai', country: 'United Arab Emirates', lat: 25.2048, lng: 55.2708 },
  zermatt: { place: 'Zermatt', country: 'Switzerland', lat: 46.0207, lng: 7.7491 },
  zurich: { place: 'Zurich', country: 'Switzerland', lat: 47.3769, lng: 8.5417 },
  rome: { place: 'Rome', country: 'Italy', lat: 41.9028, lng: 12.4964 },
  milan: { place: 'Milan', country: 'Italy', lat: 45.4642, lng: 9.19 },
  seceda: { place: 'Seceda', country: 'Italy', lat: 46.6004, lng: 11.7244 },
  bali: { place: 'Bali', country: 'Indonesia', lat: -8.3405, lng: 115.092 },
  sydney: { place: 'Sydney', country: 'Australia', lat: -33.8688, lng: 151.2093 },
}

const geocodeCache = new Map()
const reverseCache = new Map()
const reversePending = new Map()

function buildCleanPlace(parts) {
  const seen = new Set()
  const out = []
  for (const raw of parts) {
    const val = String(raw || '').trim()
    if (!val) continue
    const key = val.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(val)
    if (out.length >= 2) break
  }
  return out.join(', ')
}

export async function reverseGeocode(lat, lng) {
  const nLat = Number(lat)
  const nLng = Number(lng)
  if (
    !Number.isFinite(nLat) ||
    !Number.isFinite(nLng) ||
    Math.abs(nLat) > 90 ||
    Math.abs(nLng) > 180 ||
    (nLat === 0 && nLng === 0)
  ) {
    return null
  }

  const key = `${nLat.toFixed(4)},${nLng.toFixed(4)}`
  if (reverseCache.has(key)) return reverseCache.get(key)
  if (reversePending.has(key)) return reversePending.get(key)

  const task = (async () => {
    // 1. Primary: OpenStreetMap Nominatim (zoom=16 gives exact neighbourhood/landmark + city)
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(nLat)}&lon=${encodeURIComponent(nLng)}&addressdetails=1&zoom=16`
      const res = await fetch(url, { headers: { Accept: 'application/json' } })
      if (res.ok) {
        const data = await res.json()
        const addr = data?.address || {}
        const specific =
          addr.tourism ||
          addr.natural ||
          addr.park ||
          addr.attraction ||
          addr.neighbourhood ||
          addr.suburb ||
          addr.quarter ||
          addr.residential ||
          addr.village ||
          addr.hamlet ||
          ''
        const city =
          addr.city ||
          addr.town ||
          addr.municipality ||
          addr.city_district ||
          addr.county ||
          addr.state_district ||
          addr.state ||
          ''
        const landmark =
          data?.name &&
          data.name !== addr.road &&
          data.name !== addr.country &&
          !specific
            ? data.name
            : ''
        const place = buildCleanPlace([specific || landmark, city]) || addr.state || ''
        const country = addr.country || ''
        if (place || country) {
          const resolved = { place, country, lat: nLat, lng: nLng }
          reverseCache.set(key, resolved)
          return resolved
        }
      }
    } catch {
      // Fall through to secondary reverse geocoder
    }

    // 2. Fallback: BigDataCloud free client-side reverse geocode (handles burst uploads reliably)
    try {
      const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(nLat)}&longitude=${encodeURIComponent(nLng)}&localityLanguage=en`
      const res = await fetch(url, { headers: { Accept: 'application/json' } })
      if (res.ok) {
        const data = await res.json()
        const place = buildCleanPlace([data?.locality, data?.city || data?.principalSubdivision])
        const country = data?.countryName || ''
        if (place || country) {
          const resolved = { place, country, lat: nLat, lng: nLng }
          reverseCache.set(key, resolved)
          return resolved
        }
      }
    } catch {
      // ignore
    }

    return null
  })().finally(() => {
    reversePending.delete(key)
  })

  reversePending.set(key, task)
  return task
}

export async function geocodePlaceName(placeQuery, countryHint = '') {
  const cleanPlace = String(placeQuery || '').trim()
  const cleanCountry = String(countryHint || '').trim()
  if (cleanPlace.length < 2) return null

  const key = `${cleanPlace.toLowerCase()}|${cleanCountry.toLowerCase()}`
  if (geocodeCache.has(key)) return geocodeCache.get(key)

  const builtin = BUILTIN_PLACES[cleanPlace.toLowerCase()]
  if (builtin && (!cleanCountry || builtin.country.toLowerCase() === cleanCountry.toLowerCase())) {
    geocodeCache.set(key, builtin)
    return builtin
  }

  const q = cleanCountry ? `${cleanPlace}, ${cleanCountry}` : cleanPlace
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=1&q=${encodeURIComponent(q)}`
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) return null
    const list = await res.json()
    const hit = Array.isArray(list) ? list[0] : null
    if (!hit) return null
    const lat = Number(hit.lat)
    const lng = Number(hit.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
    const country = hit.address?.country || cleanCountry || ''
    const resolved = {
      place: cleanPlace,
      country,
      lat: Math.round(lat * 10000) / 10000,
      lng: Math.round(lng * 10000) / 10000,
    }
    geocodeCache.set(key, resolved)
    return resolved
  } catch {
    return builtin || null
  }
}
