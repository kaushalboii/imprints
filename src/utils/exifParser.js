/**
 * Lightweight zero-dependency JPEG EXIF/GPS parser.
 * Reads TIFF IFD0, ExifIFD, and GPSInfo directly from ArrayBuffer.
 */

const IFD0_TAGS = {
  0x010f: 'Make',
  0x0110: 'Model',
  0x8769: 'ExifIFDPointer',
  0x8825: 'GPSInfoIFDPointer',
}

const EXIF_TAGS = {
  0x829a: 'ExposureTime',
  0x829d: 'FNumber',
  0x8827: 'ISOSpeedRatings',
  0x9003: 'DateTimeOriginal',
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
  for (let i = 0; i < length; i++) {
    const code = view.getUint8(offset + i)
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
  const dataOffset = totalBytes <= 4 ? valueOffsetField : tiffStart + view.getUint32(valueOffsetField, littleEndian)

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
  if (!ifdOffset || ifdOffset + 2 > view.byteLength) return result
  const entries = view.getUint16(ifdOffset, littleEndian)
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

function dmsToDecimal(dms, ref) {
  if (!Array.isArray(dms) || dms.length < 3) return null
  const val = dms[0] + dms[1] / 60 + dms[2] / 3600
  if (!Number.isFinite(val)) return null
  return ref === 'S' || ref === 'W' ? -val : val
}

function formatShutterSpeed(sec) {
  if (!sec || !Number.isFinite(sec)) return undefined
  if (sec >= 1) return `${Math.round(sec * 10) / 10}s`
  const inv = Math.round(1 / sec)
  return inv > 0 ? `1/${inv}` : undefined
}

export async function extractExifFromFile(file) {
  const fallbackDate = file?.lastModified
    ? new Date(file.lastModified).toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10)

  const defaults = {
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
  }

  try {
    const slice = await file.slice(0, 131072).arrayBuffer()
    const view = new DataView(slice)
    if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) {
      return defaults
    }

    let offset = 2
    while (offset + 4 < view.byteLength) {
      const marker = view.getUint16(offset, false)
      offset += 2
      if (marker === 0xffe1) {
        const size = view.getUint16(offset, false)
        const exifHeader = getAscii(view, offset + 2, 4)
        if (exifHeader !== 'Exif') {
          offset += size
          continue
        }
        const tiffStart = offset + 8
        const endianMark = view.getUint16(tiffStart, false)
        const littleEndian = endianMark === 0x4949
        const ifd0Offset = view.getUint32(tiffStart + 4, littleEndian)
        const ifd0 = readIFD(view, tiffStart + ifd0Offset, tiffStart, littleEndian, IFD0_TAGS)

        const exifData = ifd0.ExifIFDPointer
          ? readIFD(view, tiffStart + ifd0.ExifIFDPointer, tiffStart, littleEndian, EXIF_TAGS)
          : {}
        const gpsData = ifd0.GPSInfoIFDPointer
          ? readIFD(view, tiffStart + ifd0.GPSInfoIFDPointer, tiffStart, littleEndian, GPS_TAGS)
          : {}

        let takenOn = defaults.takenOn
        if (typeof exifData.DateTimeOriginal === 'string') {
          const match = exifData.DateTimeOriginal.match(/^(\d{4}):(\d{2}):(\d{2})/)
          if (match) takenOn = `${match[1]}-${match[2]}-${match[3]}`
        }

        const make = ifd0.Make ? String(ifd0.Make).trim() : ''
        const model = ifd0.Model ? String(ifd0.Model).trim() : ''
        const camera = model
          ? model.toLowerCase().startsWith(make.toLowerCase())
            ? model
            : `${make} ${model}`.trim()
          : undefined

        const latitude = dmsToDecimal(gpsData.GPSLatitude, gpsData.GPSLatitudeRef)
        const longitude = dmsToDecimal(gpsData.GPSLongitude, gpsData.GPSLongitudeRef)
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
      } else if ((marker & 0xff00) !== 0xff00) {
        break
      } else {
        offset += view.getUint16(offset, false)
      }
    }
  } catch {
    return defaults
  }
  return defaults
}
