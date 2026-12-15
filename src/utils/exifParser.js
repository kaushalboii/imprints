/**
 * Zero-dependency EXIF/GPS + XMP metadata parser for JPEG, PNG, and WebP.
 * Extracts camera telemetry, capture date, exact GPS coordinates, and embedded place tags.
 */

const IFD0_TAGS = {
  0x010f: 'Make',
  0x0110: 'Model',
  0x0132: 'DateTime',
  0x8769: 'ExifIFDPointer',
  0x8825: 'GPSInfoIFDPointer',
}

const EXIF_TAGS = {
  0x829a: 'ExposureTime',
  0x829d: 'FNumber',
  0x8827: 'ISOSpeedRatings',
  0x9003: 'DateTimeOriginal',
  0x9004: 'DateTimeDigitized',
  0x920a: 'FocalLength',
  0xa434: 'LensModel',
}

const GPS_TAGS = {
  0x0001: 'GPSLatitudeRef',
  0x0002: 'GPSLatitude',
  0x0003: 'GPSLongitudeRef',
  0x0004: 'GPSLongitude',
  0x0005: 'GPSAltitudeRef',
  0x0006: 'GPSAltitude',
}

function getAscii(view, offset, length) {
  let out = ''
  const end = Math.min(view.byteLength, offset + length)
  for (let i = offset; i < end; i++) {
    const code = view.getUint8(i)
    if (code === 0) break
    out += String.fromCharCode(code)
  }
  return out.trim()
}

function readTagValue(view, entryOffset, tiffStart, littleEndian) {
  const type = view.getUint16(entryOffset + 2, littleEndian)
  const count = view.getUint32(entryOffset + 4, littleEndian)
  const valueOffsetField = entryOffset + 8

  const typeSize = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 }[type] || 1
  const totalBytes = count * typeSize
  if (count <= 0 || totalBytes > 65536) return null
  const dataOffset =
    totalBytes <= 4 ? valueOffsetField : tiffStart + view.getUint32(valueOffsetField, littleEndian)

  if (dataOffset < 0 || dataOffset + totalBytes > view.byteLength) return null

  if (type === 2) return getAscii(view, dataOffset, count)
  if (type === 3) {
    if (count === 1) return view.getUint16(dataOffset, littleEndian)
    return Array.from({ length: count }, (_, i) => view.getUint16(dataOffset + i * 2, littleEndian))
  }
  if (type === 4) {
    if (count === 1) return view.getUint32(dataOffset, littleEndian)
    return Array.from({ length: count }, (_, i) => view.getUint32(dataOffset + i * 4, littleEndian))
  }
  if (type === 5 || type === 10) {
    const readSigned = type === 10
    const readRat = (off) => {
      const num = readSigned ? view.getInt32(off, littleEndian) : view.getUint32(off, littleEndian)
      const den = readSigned ? view.getInt32(off + 4, littleEndian) : view.getUint32(off + 4, littleEndian)
      return den ? num / den : 0
    }
    if (count === 1) return readRat(dataOffset)
    return Array.from({ length: count }, (_, i) => readRat(dataOffset + i * 8))
  }
  if (type === 1) return view.getUint8(dataOffset)
  return null
}

function readIFD(view, ifdOffset, tiffStart, littleEndian, tagMap) {
  const result = {}
  if (!ifdOffset || ifdOffset < tiffStart || ifdOffset + 2 > view.byteLength) return result
  const entries = view.getUint16(ifdOffset, littleEndian)
  if (entries > 512) return result
  for (let i = 0; i < entries; i++) {
    const entryOffset = ifdOffset + 2 + i * 12
    if (entryOffset + 12 > view.byteLength) break
    const tagId = view.getUint16(entryOffset, littleEndian)
    const name = tagMap[tagId]
    if (name) {
      result[name] = readTagValue(view, entryOffset, tiffStart, littleEndian)
    }
  }
  return result
}

function normalizeCoord(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return { latitude: null, longitude: null }
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return { latitude: null, longitude: null }
  if (lat === 0 && lng === 0) return { latitude: null, longitude: null }
  return {
    latitude: Math.round(lat * 1e6) / 1e6,
    longitude: Math.round(lng * 1e6) / 1e6,
  }
}

function dmsToDecimal(dms, ref) {
  if (!Array.isArray(dms) || dms.length < 3) return null
  const val = dms[0] + dms[1] / 60 + dms[2] / 3600
  if (!Number.isFinite(val)) return null
  const r = String(ref || '').trim().toUpperCase()
  return r === 'S' || r === 'W' ? -Math.abs(val) : val
}

function formatShutterSpeed(sec) {
  if (!sec || !Number.isFinite(sec)) return undefined
  if (sec >= 1) return `${Math.round(sec * 10) / 10}s`
  const inv = Math.round(1 / sec)
  return inv > 0 ? `1/${inv}` : undefined
}

function parseExifDate(raw) {
  if (typeof raw !== 'string') return undefined
  const m = raw.match(/^(\d{4})[-:](\d{2})[-:](\d{2})/)
  return m ? `${m[1]}-${m[2]}-${m[3]}` : undefined
}

function parseTiffExif(view, tiffStart) {
  if (tiffStart < 0 || tiffStart + 8 > view.byteLength) return null
  const endianMark = view.getUint16(tiffStart, false)
  if (endianMark !== 0x4949 && endianMark !== 0x4d4d) return null
  const littleEndian = endianMark === 0x4949
  const ifd0Offset = view.getUint32(tiffStart + 4, littleEndian)
  const ifd0 = readIFD(view, tiffStart + ifd0Offset, tiffStart, littleEndian, IFD0_TAGS)

  const exifData = ifd0.ExifIFDPointer
    ? readIFD(view, tiffStart + ifd0.ExifIFDPointer, tiffStart, littleEndian, EXIF_TAGS)
    : {}
  const gpsData = ifd0.GPSInfoIFDPointer
    ? readIFD(view, tiffStart + ifd0.GPSInfoIFDPointer, tiffStart, littleEndian, GPS_TAGS)
    : {}

  const takenOn =
    parseExifDate(exifData.DateTimeOriginal) ||
    parseExifDate(exifData.DateTimeDigitized) ||
    parseExifDate(ifd0.DateTime)

  const make = ifd0.Make ? String(ifd0.Make).trim() : ''
  const model = ifd0.Model ? String(ifd0.Model).trim() : ''
  const camera = model
    ? model.toLowerCase().startsWith(make.toLowerCase())
      ? model
      : `${make} ${model}`.trim()
    : undefined

  const rawLat = dmsToDecimal(gpsData.GPSLatitude, gpsData.GPSLatitudeRef)
  const rawLng = dmsToDecimal(gpsData.GPSLongitude, gpsData.GPSLongitudeRef)
  const { latitude, longitude } = normalizeCoord(rawLat, rawLng)

  let altitude = null
  if (typeof gpsData.GPSAltitude === 'number' && Number.isFinite(gpsData.GPSAltitude)) {
    altitude = Math.round(gpsData.GPSAltitude * (gpsData.GPSAltitudeRef === 1 ? -1 : 1))
  }

  const isoRaw = Array.isArray(exifData.ISOSpeedRatings)
    ? exifData.ISOSpeedRatings[0]
    : exifData.ISOSpeedRatings

  return {
    takenOn,
    camera,
    lens: exifData.LensModel || undefined,
    focalLength:
      typeof exifData.FocalLength === 'number' && exifData.FocalLength > 0
        ? String(Math.round(exifData.FocalLength))
        : undefined,
    aperture:
      typeof exifData.FNumber === 'number' && exifData.FNumber > 0
        ? String(Math.round(exifData.FNumber * 10) / 10)
        : undefined,
    speed: formatShutterSpeed(exifData.ExposureTime),
    iso: isoRaw ? String(isoRaw) : undefined,
    latitude,
    longitude,
    altitude,
  }
}

function readXmpTag(xml, names) {
  for (const name of names) {
    const attrRe = new RegExp(`${name}\\s*=\\s*["']([^"']+)["']`, 'i')
    const attrMatch = xml.match(attrRe)
    if (attrMatch?.[1]) return attrMatch[1].trim()
    const elemRe = new RegExp(`<${name}[^>]*>([^<]+)</${name}>`, 'i')
    const elemMatch = xml.match(elemRe)
    if (elemMatch?.[1]) return elemMatch[1].trim()
  }
  return ''
}

function parseXmpCoord(raw) {
  if (!raw) return null
  const str = String(raw).trim()
  if (/^-?\d+(\.\d+)?$/.test(str)) {
    const n = Number(str)
    return Number.isFinite(n) ? n : null
  }
  const m = str.match(/^(\d+),(\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?))?([NSEW])$/i)
  if (!m) return null
  const deg = Number(m[1])
  const min = Number(m[2])
  const sec = m[3] ? Number(m[3]) : 0
  const ref = m[4].toUpperCase()
  const val = deg + min / 60 + sec / 3600
  if (!Number.isFinite(val)) return null
  return ref === 'S' || ref === 'W' ? -val : val
}

function parseXmpMetadata(xml) {
  if (!xml || typeof xml !== 'string') return null
  const rawLat = parseXmpCoord(readXmpTag(xml, ['exif:GPSLatitude']))
  const rawLng = parseXmpCoord(readXmpTag(xml, ['exif:GPSLongitude']))
  const { latitude, longitude } = normalizeCoord(rawLat, rawLng)
  const place = readXmpTag(xml, ['Iptc4xmpCore:Location', 'photoshop:City'])
  const country = readXmpTag(xml, ['photoshop:Country', 'Iptc4xmpCore:CountryName'])
  const takenOn = parseExifDate(readXmpTag(xml, ['exif:DateTimeOriginal', 'photoshop:DateCreated', 'xmp:CreateDate']))
  return {
    latitude,
    longitude,
    place: place || '',
    country: country || '',
    takenOn,
  }
}

function mergeMetadata(base, patch) {
  if (!patch) return base
  return {
    ...base,
    takenOn: patch.takenOn || base.takenOn,
    camera: patch.camera ?? base.camera,
    lens: patch.lens ?? base.lens,
    focalLength: patch.focalLength ?? base.focalLength,
    aperture: patch.aperture ?? base.aperture,
    speed: patch.speed ?? base.speed,
    iso: patch.iso ?? base.iso,
    latitude: base.latitude ?? patch.latitude ?? null,
    longitude: base.longitude ?? patch.longitude ?? null,
    altitude: base.altitude ?? patch.altitude ?? null,
    place: base.place || patch.place || '',
    country: base.country || patch.country || '',
  }
}

export async function extractExifFromFile(file) {
  const fallbackDate = file?.lastModified
    ? new Date(file.lastModified).toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10)

  let result = {
    takenOn: fallbackDate,
    camera: undefined,
    lens: undefined,
    focalLength: undefined,
    aperture: undefined,
    speed: undefined,
    iso: undefined,
    latitude: null,
    longitude: null,
    altitude: null,
    place: '',
    country: '',
  }

  try {
    const slice = await file.slice(0, 1048576).arrayBuffer()
    const view = new DataView(slice)
    if (view.byteLength < 12) return result

    // 1. JPEG
    if (view.getUint16(0, false) === 0xffd8) {
      let offset = 2
      while (offset + 4 <= view.byteLength) {
        const marker = view.getUint16(offset, false)
        offset += 2
        if (marker === 0xffda || marker === 0xffd9) break
        if ((marker >= 0xffd0 && marker <= 0xffd8) || marker === 0xff01 || marker === 0xff00) {
          continue
        }
        if ((marker & 0xff00) !== 0xff00) break
        const size = view.getUint16(offset, false)
        if (size < 2 || offset + size > view.byteLength) break

        if (marker === 0xffe1) {
          const exifHeader = getAscii(view, offset + 2, 4)
          if (exifHeader === 'Exif') {
            const parsed = parseTiffExif(view, offset + 8)
            result = mergeMetadata(result, parsed)
          } else {
            const xmpHeader = getAscii(view, offset + 2, 29)
            if (xmpHeader.startsWith('http://ns.adobe.com/xap/1.0/')) {
              const xmpBytes = new Uint8Array(slice, offset + 31, Math.max(0, size - 31))
              const xml = new TextDecoder('utf-8', { fatal: false }).decode(xmpBytes)
              result = mergeMetadata(result, parseXmpMetadata(xml))
            }
          }
        }
        offset += size
      }
      return result
    }

    // 2. PNG (eXIf / XMP iTXt)
    if (view.getUint32(0, false) === 0x89504e47 && view.getUint32(4, false) === 0x0d0a1a0a) {
      let offset = 8
      while (offset + 12 <= view.byteLength) {
        const len = view.getUint32(offset, false)
        const type = getAscii(view, offset + 4, 4)
        const dataStart = offset + 8
        if (dataStart + len + 4 > view.byteLength) break
        if (type === 'eXIf') {
          const parsed = parseTiffExif(view, dataStart)
          result = mergeMetadata(result, parsed)
        } else if (type === 'iTXt') {
          const chunkBytes = new Uint8Array(slice, dataStart, len)
          const text = new TextDecoder('utf-8', { fatal: false }).decode(chunkBytes)
          if (text.includes('XML:com.adobe.xmp')) {
            result = mergeMetadata(result, parseXmpMetadata(text))
          }
        } else if (type === 'IDAT' || type === 'IEND') {
          break
        }
        offset = dataStart + len + 4
      }
      return result
    }

    // 3. WebP (RIFF....WEBP -> EXIF / XMP )
    if (getAscii(view, 0, 4) === 'RIFF' && getAscii(view, 8, 4) === 'WEBP') {
      let offset = 12
      while (offset + 8 <= view.byteLength) {
        const fourCC = getAscii(view, offset, 4)
        const chunkSize = view.getUint32(offset + 4, true)
        const dataStart = offset + 8
        if (dataStart + chunkSize > view.byteLength) break
        if (fourCC === 'EXIF') {
          const hasExifPrefix = getAscii(view, dataStart, 4) === 'Exif'
          const parsed = parseTiffExif(view, hasExifPrefix ? dataStart + 6 : dataStart)
          result = mergeMetadata(result, parsed)
        } else if (fourCC === 'XMP ') {
          const xmpBytes = new Uint8Array(slice, dataStart, chunkSize)
          const xml = new TextDecoder('utf-8', { fatal: false }).decode(xmpBytes)
          result = mergeMetadata(result, parseXmpMetadata(xml))
        }
        offset = dataStart + chunkSize + (chunkSize % 2)
      }
      return result
    }
  } catch {
    return result
  }

  return result
}
