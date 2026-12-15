import { extractExifFromFile } from './exifParser'
import { geocodePlaceName, reverseGeocode } from './geocode'

/**
 * Median-cut 5-color quantized palette extractor (matches Nero's pixelated preview shader/canvas).
 */
export function extractMedianPalette(imgOrCanvas, colorCount = 5) {
  try {
    const sampleSize = 32
    const c = document.createElement('canvas')
    c.width = sampleSize
    c.height = sampleSize
    const ctx = c.getContext('2d', { willReadFrequently: true })
    if (!ctx) return ['#2a2a2e', '#45454a', '#68686f', '#8a8a92', '#b8b8c0']
    ctx.drawImage(imgOrCanvas, 0, 0, sampleSize, sampleSize)
    const { data } = ctx.getImageData(0, 0, sampleSize, sampleSize)
    const pixels = []
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 40) continue
      pixels.push([data[i], data[i + 1], data[i + 2]])
    }
    if (!pixels.length) return ['#2a2a2e', '#45454a', '#68686f', '#8a8a92', '#b8b8c0']

    const splitBucket = (bucket) => {
      if (bucket.length < 2) return [bucket]
      let minR = 255, maxR = 0, minG = 255, maxG = 0, minB = 255, maxB = 0
      for (const [r, g, b] of bucket) {
        if (r < minR) minR = r; if (r > maxR) maxR = r
        if (g < minG) minG = g; if (g > maxG) maxG = g
        if (b < minB) minB = b; if (b > maxB) maxB = b
      }
      const rR = maxR - minR, rG = maxG - minG, rB = maxB - minB
      const ch = rR >= rG && rR >= rB ? 0 : rG >= rB ? 1 : 2
      bucket.sort((a, b) => a[ch] - b[ch])
      const mid = Math.floor(bucket.length / 2)
      return [bucket.slice(0, mid), bucket.slice(mid)]
    }

    let buckets = [pixels]
    while (buckets.length < colorCount) {
      buckets.sort((a, b) => b.length - a.length)
      const biggest = buckets.shift()
      if (!biggest || biggest.length < 2) {
        if (biggest) buckets.push(biggest)
        break
      }
      buckets.push(...splitBucket(biggest))
    }

    return buckets
      .map((b) => {
        const len = b.length || 1
        let sr = 0, sg = 0, sb = 0
        for (const [r, g, bl] of b) {
          sr += r; sg += g; sb += bl
        }
        return (
          '#' +
          [sr, sg, sb]
            .map((v) => Math.round(v / len).toString(16).padStart(2, '0'))
            .join('')
        )
      })
      .slice(0, colorCount)
  } catch {
    return ['#2a2a2e', '#45454a', '#68686f', '#8a8a92', '#b8b8c0']
  }
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

function canvasToDataUrl(img, maxDim, quality = 0.88) {
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height))
  const w = Math.max(1, Math.round((img.naturalWidth || img.width) * scale))
  const h = Math.max(1, Math.round((img.naturalHeight || img.height) * scale))
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  ctx.drawImage(img, 0, 0, w, h)
  let dataUrl = c.toDataURL('image/webp', quality)
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = c.toDataURL('image/jpeg', quality)
  }
  return {
    dataUrl,
    width: w,
    height: h,
    canvas: c,
  }
}

async function decodeImageFile(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file)
      return { source: bmp, cleanup: () => bmp?.close?.() }
    } catch {
      // Fallback to object URL below
    }
  }
  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await loadImageElement(objectUrl)
    return { source: img, cleanup: () => URL.revokeObjectURL(objectUrl) }
  } catch (err) {
    URL.revokeObjectURL(objectUrl)
    throw err
  }
}

export async function prepareUploadedMemory(file) {
  const [exif, decoded] = await Promise.all([extractExifFromFile(file), decodeImageFile(file)])

  const locationPromise =
    exif.latitude != null && exif.longitude != null
      ? reverseGeocode(exif.latitude, exif.longitude).catch(() => null)
      : exif.place
        ? geocodePlaceName(exif.place, exif.country).catch(() => null)
        : Promise.resolve(null)

  let full
  let thumb
  try {
    full = canvasToDataUrl(decoded.source, 2000, 0.9)
    // Downsample thumbnail from the already-resized 2000px canvas instead of the raw camera image
    thumb = canvasToDataUrl(full.canvas, 640, 0.82)
  } finally {
    decoded.cleanup?.()
  }

  const geo = await locationPromise
  const palette = extractMedianPalette(thumb.canvas, 5)
  const baseTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim()

  const place = exif.place || geo?.place || ''
  const country = exif.country || geo?.country || ''
  const latitude = exif.latitude ?? geo?.lat ?? null
  const longitude = exif.longitude ?? geo?.lng ?? null

  return {
    id: `mem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    url: full.dataUrl,
    thumbUrl: thumb.dataUrl,
    width: full.width,
    height: full.height,
    palette,
    title: baseTitle || 'Untitled Memory',
    note: '',
    place,
    country,
    takenOn: exif.takenOn,
    camera: exif.camera || '',
    lens: exif.lens || '',
    focalLength: exif.focalLength || '',
    aperture: exif.aperture || '',
    speed: exif.speed || '',
    iso: exif.iso || '',
    latitude,
    longitude,
    altitude: exif.altitude,
    visibility: 'private',
    isSample: false,
    createdAt: Date.now(),
  }
}

/**
 * Generates clean, atmospheric editorial sample film photographs on canvas for first-visit experience.
 * Zero external image URLs required; users can clear or add their own private memories anytime.
 */
const SEED_SPECS = [
  {
    id: 'seed_01',
    title: 'Nandi Mist Dawn',
    note: 'Early morning fog lifting across the valley ridge before sunrise.',
    place: 'Nandi Hills',
    country: 'India',
    takenOn: '2026-10-14',
    camera: 'Fujifilm X100VI',
    focalLength: '23',
    aperture: '2.8',
    speed: '1/500',
    iso: '200',
    latitude: 13.3702,
    longitude: 77.6835,
    altitude: 1478,
    colors: ['#16213e', '#32486b', '#8aa2b8', '#f2c18d', '#242b3b'],
    mood: 'ridges',
  },
  {
    id: 'seed_02',
    title: 'Monsoon Glass, Indiranagar',
    note: 'Late evening rain streaking across café windows on 12th Main.',
    place: 'Bengaluru',
    country: 'India',
    takenOn: '2026-08-22',
    camera: 'iPhone 15 Pro',
    focalLength: '24',
    aperture: '1.8',
    speed: '1/60',
    iso: '640',
    latitude: 12.9716,
    longitude: 77.6412,
    altitude: 920,
    colors: ['#0c0e14', '#1d2738', '#d97b3e', '#587896', '#0a0b0f'],
    mood: 'rain',
  },
  {
    id: 'seed_03',
    title: 'Pondicherry Quiet Hour',
    note: 'First light along Promenade Beach before the fishing boats returned.',
    place: 'Puducherry',
    country: 'India',
    takenOn: '2026-06-05',
    camera: 'Sony A7C II',
    focalLength: '35',
    aperture: '4.0',
    speed: '1/1000',
    iso: '100',
    latitude: 11.9341,
    longitude: 79.8371,
    altitude: 6,
    colors: ['#182936', '#466c85', '#b9ced9', '#f0d7b8', '#223340'],
    mood: 'sea',
  },
  {
    id: 'seed_04',
    title: 'Pangong High Pass',
    note: 'Cold stillness at 4,250 meters where the sky and water blend into cobalt.',
    place: 'Ladakh',
    country: 'India',
    takenOn: '2025-09-18',
    camera: 'Sony A7C II',
    focalLength: '50',
    aperture: '5.6',
    speed: '1/1600',
    iso: '100',
    latitude: 33.7595,
    longitude: 78.6674,
    altitude: 4250,
    colors: ['#0f2544', '#2c5b8c', '#88b3db', '#e2ebf2', '#3f3d39'],
    mood: 'peaks',
  },
  {
    id: 'seed_05',
    title: 'Tea Terraces After Storms',
    note: 'Crisp emerald slopes in Munnar right after a passing afternoon shower.',
    place: 'Munnar',
    country: 'India',
    takenOn: '2025-11-09',
    camera: 'Fujifilm X100VI',
    focalLength: '23',
    aperture: '2.0',
    speed: '1/320',
    iso: '320',
    latitude: 10.0889,
    longitude: 77.0595,
    altitude: 1532,
    colors: ['#0f2419', '#254f34', '#5c8f61', '#c7dac2', '#172b1f'],
    mood: 'ridges',
  },
  {
    id: 'seed_06',
    title: 'Last Train from Shibuya',
    note: 'Amber street reflections and warm tungsten haze after midnight.',
    place: 'Tokyo',
    country: 'Japan',
    takenOn: '2025-04-03',
    camera: 'Leica Q3',
    focalLength: '28',
    aperture: '1.7',
    speed: '1/125',
    iso: '1250',
    latitude: 35.6595,
    longitude: 139.7004,
    altitude: 24,
    colors: ['#09090d', '#291c28', '#e36434', '#f4c078', '#1f364d'],
    mood: 'bokeh',
  },
  {
    id: 'seed_07',
    title: 'Matterhorn Dusk Grain',
    note: 'Blue hour creeping up the snow face as valley cabin lights flickered on.',
    place: 'Zermatt',
    country: 'Switzerland',
    takenOn: '2024-12-27',
    camera: 'Leica Q3',
    focalLength: '28',
    aperture: '2.8',
    speed: '1/250',
    iso: '400',
    latitude: 46.0207,
    longitude: 7.7491,
    altitude: 1620,
    colors: ['#101829', '#2b3f63', '#8ca4c9', '#f7b29c', '#1c2433'],
    mood: 'peaks',
  },
  {
    id: 'seed_08',
    title: 'Fort Kochi Chinese Nets',
    note: 'Warm salt wind at sunset with long wooden silhouettes against gold.',
    place: 'Kochi',
    country: 'India',
    takenOn: '2026-02-11',
    camera: 'iPhone 15 Pro',
    focalLength: '77',
    aperture: '2.8',
    speed: '1/400',
    iso: '125',
    latitude: 9.9658,
    longitude: 76.2421,
    altitude: 3,
    colors: ['#241712', '#5c2f24', '#d16d3b', '#f5c784', '#161112'],
    mood: 'sea',
  },
  {
    id: 'seed_09',
    title: 'Thar Dune Shadows',
    note: 'Low sun carving razor-sharp geometry across quiet windblown sand.',
    place: 'Jaisalmer',
    country: 'India',
    takenOn: '2025-01-19',
    camera: 'Sony A7C II',
    focalLength: '85',
    aperture: '4.0',
    speed: '1/1250',
    iso: '100',
    latitude: 26.9157,
    longitude: 70.9083,
    altitude: 225,
    colors: ['#261a14', '#7d4d2c', '#c9884f', '#f0c999', '#1b1412'],
    mood: 'dunes',
  },
  {
    id: 'seed_10',
    title: 'Dolomites First Snow',
    note: 'Sudden October squall frosting jagged limestone spires in mist.',
    place: 'Seceda',
    country: 'Italy',
    takenOn: '2024-10-18',
    camera: 'Fujifilm X100VI',
    focalLength: '35',
    aperture: '5.6',
    speed: '1/500',
    iso: '160',
    latitude: 46.6004,
    longitude: 11.7244,
    altitude: 2519,
    colors: ['#171c24', '#3d4859', '#94a2b3', '#e8edf2', '#262d38'],
    mood: 'peaks',
  },
]

function renderSeedCardCanvas(spec, idx) {
  const w = 720
  const h = 960
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')

  const [c0, c1, c2, c3, c4] = spec.colors
  const bg = ctx.createLinearGradient(0, 0, 0, h)
  bg.addColorStop(0, c0)
  bg.addColorStop(0.45, c1)
  bg.addColorStop(0.75, c2)
  bg.addColorStop(1, c4)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)

  // Glowing sun / horizon orb
  const sunX = w * (0.28 + ((idx * 37) % 45) / 100)
  const sunY = h * (0.26 + ((idx * 19) % 24) / 100)
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 340)
  glow.addColorStop(0, c3 + 'dd')
  glow.addColorStop(0.35, c2 + '55')
  glow.addColorStop(1, 'transparent')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, w, h)

  if (spec.mood === 'ridges' || spec.mood === 'peaks' || spec.mood === 'dunes') {
    for (let layer = 0; layer < 5; layer++) {
      ctx.beginPath()
      const baseY = h * (0.42 + layer * 0.115)
      ctx.moveTo(0, h)
      ctx.lineTo(0, baseY)
      const freq = spec.mood === 'peaks' ? 0.011 + layer * 0.004 : 0.005 + layer * 0.0018
      const amp = spec.mood === 'peaks' ? 110 - layer * 14 : 65 - layer * 8
      for (let x = 0; x <= w; x += 12) {
        const wave =
          Math.sin(x * freq + idx * 1.9 + layer * 1.4) * amp +
          Math.cos(x * freq * 2.3 - layer) * (amp * 0.4)
        const ridge = spec.mood === 'peaks' ? -Math.abs(wave) * 0.75 : wave
        ctx.lineTo(x, baseY + ridge)
      }
      ctx.lineTo(w, h)
      ctx.closePath()
      ctx.fillStyle = layer === 4 ? c4 : layer === 3 ? c0 : layer % 2 === 0 ? c1 : c4 + 'cc'
      ctx.globalAlpha = 0.45 + layer * 0.13
      ctx.fill()
    }
    ctx.globalAlpha = 1
  } else if (spec.mood === 'sea') {
    const horizon = h * 0.54
    const seaGrad = ctx.createLinearGradient(0, horizon, 0, h)
    seaGrad.addColorStop(0, c2 + '99')
    seaGrad.addColorStop(0.5, c1)
    seaGrad.addColorStop(1, c0)
    ctx.fillStyle = seaGrad
    ctx.fillRect(0, horizon, w, h - horizon)
    for (let i = 0; i < 42; i++) {
      const y = horizon + 12 + i * 10
      const span = 60 + Math.sin(i * 0.7 + idx) * 90 + i * 3.2
      ctx.fillStyle = c3
      ctx.globalAlpha = Math.max(0.03, 0.24 - i * 0.004)
      ctx.fillRect(sunX - span * 0.5, y, span, 2)
    }
    ctx.globalAlpha = 1
  } else {
    // Bokeh / Rain street lights
    for (let i = 0; i < 28; i++) {
      const bx = ((Math.sin(i * 12.9898 + idx) * 43758.5453) % 1 + 1) % 1 * w
      const by = ((Math.cos(i * 78.233 + idx) * 19341.221) % 1 + 1) % 1 * h
      const r = 18 + (i % 5) * 26
      const g = ctx.createRadialGradient(bx, by, 0, bx, by, r)
      g.addColorStop(0, (i % 2 === 0 ? c3 : c2) + 'cc')
      g.addColorStop(0.7, (i % 2 === 0 ? c2 : c1) + '44')
      g.addColorStop(1, 'transparent')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(bx, by, r, 0, Math.PI * 2)
      ctx.fill()
    }
    if (spec.mood === 'rain') {
      ctx.strokeStyle = c3 + '33'
      ctx.lineWidth = 1.5
      for (let i = 0; i < 90; i++) {
        const rx = ((i * 73 + idx * 41) % w)
        const ry = ((i * 137 + idx * 19) % h)
        ctx.beginPath()
        ctx.moveTo(rx, ry)
        ctx.lineTo(rx - 4, ry + 48 + (i % 30))
        ctx.stroke()
      }
    }
  }

  // Subtle 35mm film grain overlay
  const imgData = ctx.getImageData(0, 0, w, h)
  const d = imgData.data
  let seed = (idx + 1) * 9301 + 49297
  for (let i = 0; i < d.length; i += 4) {
    seed = (seed * 9301 + 49297) % 233280
    const n = (seed / 233280 - 0.5) * 22
    d[i] = Math.min(255, Math.max(0, d[i] + n))
    d[i + 1] = Math.min(255, Math.max(0, d[i + 1] + n))
    d[i + 2] = Math.min(255, Math.max(0, d[i + 2] + n))
  }
  ctx.putImageData(imgData, 0, 0)

  const url = c.toDataURL('image/webp', 0.88)
  return {
    ...spec,
    url,
    thumbUrl: url,
    width: w,
    height: h,
    palette: spec.colors,
    visibility: 'private',
    isSample: true,
    createdAt: Date.now() - (SEED_SPECS.length - idx) * 60000,
  }
}

export function buildSeedMemories() {
  return SEED_SPECS.map((spec, idx) => renderSeedCardCanvas(spec, idx))
}
