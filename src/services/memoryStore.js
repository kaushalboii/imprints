import { buildSeedMemories } from '../utils/photoTools'

/**
 * Server-only storage engine backed by Kaushal's InstaBox Vault (/data/imprints-vault).
 * Photos and metadata are never persisted in local IndexedDB — media is fetched
 * with Bearer auth into temporary in-memory blob: ObjectURLs for the active tab.
 */

export const DEFAULT_REMOTE_URL = 'https://4545-agq2i7yzuidu26jymgrfnit3ea.instabox.tech'
export const DEFAULT_MACHINE_ID = 'm_agq2i7yzuidu26jymgrfnit3ea'

const LEGACY_DB_NAME = 'imprints_private_vault'
const META_KEY_PIN_HASH = 'imprints_pin_hash_v1'
const META_KEY_LOCKED = 'imprints_vault_locked_v1'
const META_KEY_REMOTE_URL = 'imprints_remote_url_v1'
const META_KEY_REMOTE_TOKEN = 'imprints_remote_token_v1'
const META_KEY_INSTABOX_KEY = 'imprints_instabox_key_v1'
const META_KEY_MACHINE_ID = 'imprints_instabox_machine_v1'

// Session-only in-memory ObjectURL cache (never written to browser disk)
const mediaUrlCache = new Map()
const mediaDataUrlPending = new Map()

export function purgeLocalIndexedDb() {
  try {
    if (typeof indexedDB !== 'undefined') {
      indexedDB.deleteDatabase(LEGACY_DB_NAME)
    }
    localStorage.removeItem('imprints_seeded_v1')
  } catch {
    // ignore
  }
}

export function clearSessionMediaCache() {
  for (const blobUrl of mediaUrlCache.values()) {
    try {
      URL.revokeObjectURL(blobUrl)
    } catch {
      // ignore
    }
  }
  mediaUrlCache.clear()
}

export function getRemoteVaultConfig() {
  const savedUrl = (localStorage.getItem(META_KEY_REMOTE_URL) || '').trim().replace(/\/+$/, '')
  const url = savedUrl || DEFAULT_REMOTE_URL
  const token = (localStorage.getItem(META_KEY_REMOTE_TOKEN) || '').trim()
  const instaboxApiKey = (localStorage.getItem(META_KEY_INSTABOX_KEY) || '').trim()
  const machineId = (localStorage.getItem(META_KEY_MACHINE_ID) || DEFAULT_MACHINE_ID).trim()
  return {
    url,
    token,
    instaboxApiKey,
    machineId,
    configured: Boolean(url && token),
  }
}

export function setRemoteVaultConfig({ url, token, instaboxApiKey, machineId }) {
  const cleanUrl = String(url || DEFAULT_REMOTE_URL).trim().replace(/\/+$/, '')
  const cleanToken = String(token || '').trim()
  const cleanKey = String(instaboxApiKey || '').trim()
  const cleanMachine = String(machineId || DEFAULT_MACHINE_ID).trim()

  if (!cleanUrl || !/^https?:\/\/.+/.test(cleanUrl)) {
    throw new Error('Server URL must start with https:// (or http:// for localhost)')
  }
  if (!cleanToken) {
    throw new Error('Vault Bearer token is required')
  }

  localStorage.setItem(META_KEY_REMOTE_URL, cleanUrl)
  localStorage.setItem(META_KEY_REMOTE_TOKEN, cleanToken)
  if (cleanKey) localStorage.setItem(META_KEY_INSTABOX_KEY, cleanKey)
  else localStorage.removeItem(META_KEY_INSTABOX_KEY)
  if (cleanMachine) localStorage.setItem(META_KEY_MACHINE_ID, cleanMachine)

  return getRemoteVaultConfig()
}

export function clearRemoteVaultConfig() {
  localStorage.removeItem(META_KEY_REMOTE_TOKEN)
  clearSessionMediaCache()
  return getRemoteVaultConfig()
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

async function fetchWithTimeout(target, options = {}, timeoutMs = 20000) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    return await fetch(target, { ...options, signal: ctrl.signal })
  } finally {
    clearTimeout(timer)
  }
}

async function triggerInstaboxWakeApi(instaboxApiKey, machineId) {
  if (!instaboxApiKey || !machineId) return false
  try {
    const res = await fetchWithTimeout(
      `https://api.instabox.sh/v1/machines/${encodeURIComponent(machineId)}/wake`,
      {
        method: 'POST',
        headers: {
          'X-API-Key': instaboxApiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
      },
      12000,
    )
    return res.ok
  } catch {
    return false
  }
}

export async function wakeRemoteServer({ url, instaboxApiKey, machineId, onStatus } = {}) {
  const cfg = getRemoteVaultConfig()
  const baseUrl = (url || cfg.url).replace(/\/+$/, '')
  const apiKey = instaboxApiKey ?? cfg.instaboxApiKey
  const mId = machineId ?? cfg.machineId

  const delays = [1500, 2500, 3500, 5000, 6500, 8000]
  let wakeApiTriggered = false

  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      const res = await fetchWithTimeout(`${baseUrl}/health`, { cache: 'no-store' }, 25000)
      if (res.ok) {
        return await res.json()
      }
      if (res.status === 503 || res.status === 502 || res.status === 504) {
        if (!wakeApiTriggered && apiKey) {
          wakeApiTriggered = true
          onStatus?.('Starting InstaBox server...')
          await triggerInstaboxWakeApi(apiKey, mId)
        } else {
          onStatus?.(`Waking InstaBox server (attempt ${attempt + 1})...`)
        }
        if (attempt < delays.length) {
          await sleep(delays[attempt])
          continue
        }
        throw new Error(
          `InstaBox server returned HTTP ${res.status}. If it was manually stopped, start it in InstaBox (or add an InstaBox API key).`,
        )
      }
      throw new Error(`Server health check failed (HTTP ${res.status})`)
    } catch (err) {
      if (!wakeApiTriggered && apiKey) {
        wakeApiTriggered = true
        onStatus?.('Starting InstaBox server...')
        await triggerInstaboxWakeApi(apiKey, mId)
      } else if (attempt < delays.length) {
        onStatus?.(`Waking InstaBox server (attempt ${attempt + 1})...`)
      }
      if (attempt < delays.length) {
        await sleep(delays[attempt])
        continue
      }
      throw new Error(
        err?.name === 'AbortError'
          ? 'Timed out waiting for InstaBox server to wake up.'
          : err?.message || 'Could not reach InstaBox server.',
      )
    }
  }
}

async function remoteFetch(reqPath, options = {}, overrideCfg = null) {
  const cfg = overrideCfg || getRemoteVaultConfig()
  const baseUrl = cfg.url.replace(/\/+$/, '')
  const target = `${baseUrl}${reqPath}`
  const retryDelays = [1500, 3000, 5000]

  for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
    try {
      const headers = new Headers(options.headers || {})
      if (cfg.token) headers.set('Authorization', `Bearer ${cfg.token}`)
      const res = await fetchWithTimeout(target, { ...options, headers }, 30000)
      if ([502, 503, 504].includes(res.status) && attempt < retryDelays.length) {
        if (attempt === 0 && cfg.instaboxApiKey) {
          await triggerInstaboxWakeApi(cfg.instaboxApiKey, cfg.machineId)
        }
        await sleep(retryDelays[attempt])
        continue
      }
      return res
    } catch (err) {
      if (attempt < retryDelays.length) {
        if (attempt === 0 && cfg.instaboxApiKey) {
          await triggerInstaboxWakeApi(cfg.instaboxApiKey, cfg.machineId)
        }
        await sleep(retryDelays[attempt])
        continue
      }
      throw err
    }
  }
}

async function fetchMediaBlobUrl(mediaPath, overrideCfg = null) {
  if (!mediaPath) return ''
  const cached = mediaUrlCache.get(mediaPath)
  if (cached) return cached

  const res = await remoteFetch(mediaPath, {}, overrideCfg)
  if (!res.ok) throw new Error(`Failed loading media (${res.status})`)
  const blob = await res.blob()
  const blobUrl = URL.createObjectURL(blob)
  mediaUrlCache.set(mediaPath, blobUrl)
  return blobUrl
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

async function fetchMediaDataUrl(mediaPath) {
  if (!mediaPath) return ''
  const res = await remoteFetch(mediaPath)
  if (!res.ok) throw new Error(`Media fetch failed (${res.status})`)
  return blobToDataUrl(await res.blob())
}

async function hydrateServerMemories(rawList, onStatus) {
  const list = Array.isArray(rawList) ? rawList : []
  const hydrated = new Array(list.length)
  const batchSize = 6

  for (let start = 0; start < list.length; start += batchSize) {
    const slice = list.slice(start, start + batchSize)
    await Promise.all(
      slice.map(async (item, idx) => {
        const thumbPath = item.thumbPath || item.imagePath
        let thumbUrl = ''
        try {
          thumbUrl = await fetchMediaBlobUrl(thumbPath)
        } catch (err) {
          console.warn('Failed loading thumbnail for', item.id, err)
        }
        const cachedFull = item.imagePath ? mediaUrlCache.get(item.imagePath) : null
        hydrated[start + idx] = {
          ...item,
          thumbUrl,
          url: cachedFull || thumbUrl,
        }
      }),
    )
    if (onStatus && list.length > batchSize) {
      const done = Math.min(list.length, start + batchSize)
      onStatus(`Loading ${done} / ${list.length} memories from server...`)
    }
  }

  return hydrated.filter(Boolean).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
}

export async function loadFullMediaUrl(shot) {
  if (!shot?.imagePath) return shot?.url || ''
  const cached = mediaUrlCache.get(shot.imagePath)
  if (cached) return cached
  if (mediaDataUrlPending.has(shot.imagePath)) {
    return mediaDataUrlPending.get(shot.imagePath)
  }
  const p = fetchMediaBlobUrl(shot.imagePath).finally(() => {
    mediaDataUrlPending.delete(shot.imagePath)
  })
  mediaDataUrlPending.set(shot.imagePath, p)
  return p
}

export async function testRemoteVaultConnection({ url, token, instaboxApiKey, machineId, onStatus }) {
  const cleanUrl = String(url || DEFAULT_REMOTE_URL).trim().replace(/\/+$/, '')
  const cleanToken = String(token || '').trim()
  const health = await wakeRemoteServer({
    url: cleanUrl,
    instaboxApiKey,
    machineId,
    onStatus,
  })
  const listRes = await remoteFetch('/api/memories', {}, { url: cleanUrl, token: cleanToken, instaboxApiKey, machineId })
  if (listRes.status === 401) {
    throw new Error('Connected to server, but Bearer token was rejected (401)')
  }
  if (!listRes.ok) {
    throw new Error(`API check failed (HTTP ${listRes.status})`)
  }
  const data = await listRes.json()
  return {
    ok: true,
    count: Array.isArray(data?.memories) ? data.memories.length : 0,
    storageDir: health?.storageDir || '/data/imprints-vault',
  }
}

// --- Server-Only Repository API ---

export async function listMemories({ onStatus } = {}) {
  purgeLocalIndexedDb()
  const cfg = getRemoteVaultConfig()
  if (!cfg.configured) {
    throw new Error('AUTH_REQUIRED')
  }

  await wakeRemoteServer({ onStatus })
  onStatus?.('Syncing memories from InstaBox...')

  const res = await remoteFetch('/api/memories')
  if (res.status === 401) {
    throw new Error('AUTH_INVALID')
  }
  if (!res.ok) {
    throw new Error(`Failed to fetch memories (HTTP ${res.status})`)
  }
  const data = await res.json()
  const rawList = Array.isArray(data?.memories) ? data.memories : []
  return hydrateServerMemories(rawList, onStatus)
}

export async function addMemories(newItems) {
  if (!newItems?.length) return listMemories()
  const res = await remoteFetch('/api/memories', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ memories: newItems }),
  })
  if (!res.ok) {
    throw new Error(`Upload to InstaBox server failed (HTTP ${res.status})`)
  }
  const data = await res.json()
  return hydrateServerMemories(data?.memories || [])
}

export async function updateMemory(id, patch) {
  const res = await remoteFetch(`/api/memories/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  })
  if (!res.ok) {
    throw new Error(`Update on server failed (HTTP ${res.status})`)
  }
  const data = await res.json()
  return hydrateServerMemories(data?.memories || [])
}

export async function deleteMemory(id) {
  const res = await remoteFetch(`/api/memories/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
  if (!res.ok) {
    throw new Error(`Delete on server failed (HTTP ${res.status})`)
  }
  const data = await res.json()
  return hydrateServerMemories(data?.memories || [])
}

export async function clearSampleMemories() {
  const res = await remoteFetch('/api/samples', { method: 'DELETE' })
  if (!res.ok) {
    throw new Error(`Clear samples failed (HTTP ${res.status})`)
  }
  const data = await res.json()
  return hydrateServerMemories(data?.memories || [])
}

export async function restoreSampleMemories() {
  const seeds = buildSeedMemories()
  return addMemories(seeds)
}

export async function exportVaultBackup() {
  const res = await remoteFetch('/api/memories')
  if (!res.ok) throw new Error(`Export failed (HTTP ${res.status})`)
  const data = await res.json()
  const list = Array.isArray(data?.memories) ? data.memories : []

  const memories = await Promise.all(
    list.map(async (item) => {
      const url = item.imagePath ? await fetchMediaDataUrl(item.imagePath) : ''
      const thumbUrl =
        item.thumbPath && item.thumbPath !== item.imagePath
          ? await fetchMediaDataUrl(item.thumbPath)
          : url
      return {
        ...item,
        url,
        thumbUrl,
      }
    }),
  )

  return JSON.stringify(
    {
      app: 'imprints',
      version: 1,
      exportedAt: new Date().toISOString(),
      memories,
    },
    null,
    2,
  )
}

export async function importVaultBackup(jsonText) {
  const parsed = JSON.parse(jsonText)
  const list = Array.isArray(parsed) ? parsed : parsed?.memories
  if (!Array.isArray(list)) {
    throw new Error('Invalid backup format: missing memories array')
  }
  const clean = list
    .filter((item) => item && item.id && item.url)
    .map((item) => ({
      ...item,
      createdAt: Number.isFinite(item.createdAt) ? item.createdAt : Date.now(),
      visibility: item.visibility || 'private',
      isSample: Boolean(item.isSample),
    }))
  if (!clean.length) return listMemories()
  return addMemories(clean)
}

// --- Client-side Privacy Lock (SHA-256) ---

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(`imprints_salt_v1::${text}`)
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

export function getVaultLockState() {
  const hasPasscode = Boolean(localStorage.getItem(META_KEY_PIN_HASH))
  const isLocked = hasPasscode && localStorage.getItem(META_KEY_LOCKED) === '1'
  return { hasPasscode, isLocked }
}

export async function setVaultPasscode(pin) {
  const clean = String(pin || '').trim()
  if (clean.length < 4) throw new Error('Passcode must be at least 4 characters')
  const digest = await sha256Hex(clean)
  localStorage.setItem(META_KEY_PIN_HASH, digest)
  localStorage.setItem(META_KEY_LOCKED, '0')
  return { hasPasscode: true, isLocked: false }
}

export async function verifyVaultPasscode(pin) {
  const saved = localStorage.getItem(META_KEY_PIN_HASH)
  if (!saved) return true
  const digest = await sha256Hex(String(pin || '').trim())
  const ok = digest === saved
  if (ok) {
    localStorage.setItem(META_KEY_LOCKED, '0')
  }
  return ok
}

export function lockVaultNow() {
  if (!localStorage.getItem(META_KEY_PIN_HASH)) return false
  localStorage.setItem(META_KEY_LOCKED, '1')
  return true
}

export function removeVaultPasscode() {
  localStorage.removeItem(META_KEY_PIN_HASH)
  localStorage.removeItem(META_KEY_LOCKED)
  return { hasPasscode: false, isLocked: false }
}
