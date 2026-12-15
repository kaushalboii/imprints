import { buildSeedMemories } from '../utils/photoTools'

/**
 * Server-only storage engine backed by Kaushal's InstaBox Vault (/data/imprints-vault).
 * - When locked (default for any visitor or unauthenticated device), renders the 10 built-in
 *   sample memories in memory without exposing private data.
 * - When unlocked with Kaushal's password, exchanges the password via POST /api/unlock for
 *   a Bearer token, wakes the InstaBox server if paused, and syncs directly with /data/imprints-vault.
 */

export const DEFAULT_REMOTE_URL = (import.meta.env.VITE_VAULT_URL || '').trim().replace(/\/+$/, '')
export const DEFAULT_MACHINE_ID = (import.meta.env.VITE_VAULT_MACHINE_ID || '').trim()

const LEGACY_DB_NAME = 'imprints_private_vault'
const META_KEY_REMOTE_URL = 'imprints_remote_url_v1'
const META_KEY_REMOTE_TOKEN = 'imprints_remote_token_v1'
const META_KEY_REMOTE_SPACE = 'imprints_remote_space_v1'
const META_KEY_MEDIA_KEY = 'imprints_media_key_v1'
const META_KEY_INSTABOX_KEY = 'imprints_instabox_key_v1'
const META_KEY_MACHINE_ID = 'imprints_instabox_machine_v1'

// Session-only in-memory ImageBitmap caches (zero blob: URLs, never written to disk)
const mediaBitmapCache = new Map()
const mediaBitmapPending = new Map()
let cachedCryptoKey = { rawB64: '', key: null }
let cachedSamples = null

export function listSampleMemories() {
  if (!cachedSamples) {
    cachedSamples = buildSeedMemories()
  }
  return cachedSamples
}

export function purgeLocalIndexedDb() {
  try {
    if (typeof indexedDB !== 'undefined') {
      indexedDB.deleteDatabase(LEGACY_DB_NAME)
    }
    localStorage.removeItem('imprints_seeded_v1')
    localStorage.removeItem('imprints_pin_hash_v1')
    localStorage.removeItem('imprints_vault_locked_v1')
    localStorage.removeItem(META_KEY_REMOTE_TOKEN)
    localStorage.removeItem(META_KEY_REMOTE_URL)
    localStorage.removeItem(META_KEY_REMOTE_SPACE)
    localStorage.removeItem(META_KEY_MEDIA_KEY)
    localStorage.removeItem(META_KEY_INSTABOX_KEY)
    localStorage.removeItem(META_KEY_MACHINE_ID)
  } catch {
    // ignore
  }
}

export function clearSessionMediaCache() {
  for (const bmp of mediaBitmapCache.values()) {
    try {
      bmp?.close?.()
    } catch {
      // ignore
    }
  }
  mediaBitmapCache.clear()
  mediaBitmapPending.clear()
  cachedCryptoKey = { rawB64: '', key: null }
}

export function formatVaultUser(space) {
  const clean = String(space || '').trim().replace(/^user:/, '')
  if (!clean) return ''
  if (clean === 'owner') return 'Owner'
  return `@${clean}`
}

export function getRemoteVaultConfig() {
  const savedUrl = (sessionStorage.getItem(META_KEY_REMOTE_URL) || '').trim().replace(/\/+$/, '')
  const url = savedUrl || DEFAULT_REMOTE_URL
  const token = (sessionStorage.getItem(META_KEY_REMOTE_TOKEN) || '').trim()
  const space = (sessionStorage.getItem(META_KEY_REMOTE_SPACE) || '').trim()
  const mediaKey = (sessionStorage.getItem(META_KEY_MEDIA_KEY) || '').trim()
  const instaboxApiKey = (sessionStorage.getItem(META_KEY_INSTABOX_KEY) || '').trim()
  const machineId = (sessionStorage.getItem(META_KEY_MACHINE_ID) || DEFAULT_MACHINE_ID).trim()
  return {
    url,
    token,
    space,
    mediaKey,
    displayUser: formatVaultUser(space),
    instaboxApiKey,
    machineId,
    unlocked: Boolean(url && token && mediaKey),
  }
}

export function isVaultUnlocked() {
  return getRemoteVaultConfig().unlocked
}

export function saveWakeSettings({ url, instaboxApiKey, machineId }) {
  const cleanUrl = String(url || DEFAULT_REMOTE_URL).trim().replace(/\/+$/, '')
  const cleanKey = String(instaboxApiKey || '').trim()
  const cleanMachine = String(machineId || DEFAULT_MACHINE_ID).trim()

  if (!cleanUrl || !/^https?:\/\/.+/.test(cleanUrl)) {
    throw new Error('Server URL must start with https:// (or http:// for localhost)')
  }
  if (cleanUrl !== DEFAULT_REMOTE_URL) {
    sessionStorage.setItem(META_KEY_REMOTE_URL, cleanUrl)
  } else {
    sessionStorage.removeItem(META_KEY_REMOTE_URL)
  }
  if (cleanKey) sessionStorage.setItem(META_KEY_INSTABOX_KEY, cleanKey)
  else sessionStorage.removeItem(META_KEY_INSTABOX_KEY)
  if (cleanMachine && cleanMachine !== DEFAULT_MACHINE_ID) {
    sessionStorage.setItem(META_KEY_MACHINE_ID, cleanMachine)
  } else {
    sessionStorage.removeItem(META_KEY_MACHINE_ID)
  }

  return getRemoteVaultConfig()
}

export function lockServerVault() {
  const cfg = getRemoteVaultConfig()
  if (cfg.unlocked) {
    remoteFetch('/api/logout', { method: 'POST' }, cfg).catch(() => {})
  }
  sessionStorage.removeItem(META_KEY_REMOTE_TOKEN)
  sessionStorage.removeItem(META_KEY_REMOTE_SPACE)
  sessionStorage.removeItem(META_KEY_MEDIA_KEY)
  sessionStorage.removeItem(META_KEY_REMOTE_URL)
  sessionStorage.removeItem(META_KEY_INSTABOX_KEY)
  sessionStorage.removeItem(META_KEY_MACHINE_ID)
  purgeLocalIndexedDb()
  clearSessionMediaCache()
  return listSampleMemories()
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

async function remoteFetch(reqPath, options = {}, overrideCfg = null, { maxRetries } = {}) {
  const cfg = overrideCfg || getRemoteVaultConfig()
  const baseUrl = cfg.url.replace(/\/+$/, '')
  const target = `${baseUrl}${reqPath}`
  const defaultDelays = [1500, 3000, 5000]
  const retryDelays =
    typeof maxRetries === 'number' ? defaultDelays.slice(0, Math.max(0, maxRetries)) : defaultDelays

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

async function getSessionAesKey(mediaKeyB64) {
  if (!mediaKeyB64) throw new Error('Missing session encryption key')
  if (cachedCryptoKey.rawB64 === mediaKeyB64 && cachedCryptoKey.key) {
    return cachedCryptoKey.key
  }
  const bin = atob(mediaKeyB64)
  const raw = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) raw[i] = bin.charCodeAt(i)
  const key = await crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['decrypt'])
  cachedCryptoKey = { rawB64: mediaKeyB64, key }
  return key
}

async function fetchMediaBlob(mediaPath, overrideCfg = null) {
  const cfg = overrideCfg || getRemoteVaultConfig()
  const res = await remoteFetch(
    mediaPath,
    { headers: { 'X-Imprints-Enc': '1' } },
    cfg,
  )
  if (!res.ok) throw new Error(`Failed loading media (${res.status})`)
  const buf = await res.arrayBuffer()
  const ctype = (res.headers.get('content-type') || '').toLowerCase()
  if (ctype.includes('application/octet-stream')) {
    if (buf.byteLength <= 28) throw new Error('Invalid encrypted media payload')
    const key = await getSessionAesKey(cfg.mediaKey)
    const iv = new Uint8Array(buf, 0, 12)
    const cipherAndTag = new Uint8Array(buf, 12)
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipherAndTag)
    return new Blob([plain])
  }
  return new Blob([buf], { type: ctype || 'image/webp' })
}

async function fetchMediaBitmap(mediaPath, overrideCfg = null) {
  if (!mediaPath) return null
  const cached = mediaBitmapCache.get(mediaPath)
  if (cached) return cached

  const blob = await fetchMediaBlob(mediaPath, overrideCfg)
  const bitmap = await createImageBitmap(blob)
  mediaBitmapCache.set(mediaPath, bitmap)
  return bitmap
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
  const blob = await fetchMediaBlob(mediaPath)
  return blobToDataUrl(blob)
}

async function hydrateServerMemories(rawList, onStatus) {
  const list = Array.isArray(rawList) ? rawList : []
  if (!list.length) return []

  const hydrated = new Array(list.length)
  const concurrency = Math.min(12, list.length)
  let nextIdx = 0
  let completed = 0

  const worker = async () => {
    while (true) {
      const idx = nextIdx++
      if (idx >= list.length) break
      const item = list[idx]
      const thumbPath = item.thumbPath || item.imagePath
      let thumbBitmap = null
      try {
        thumbBitmap = await fetchMediaBitmap(thumbPath)
      } catch (err) {
        console.warn('Failed loading thumbnail for', item.id, err)
      }
      hydrated[idx] = {
        ...item,
        thumbBitmap,
        thumbUrl: '',
        url: '',
      }
      completed += 1
      if (onStatus && list.length > concurrency && (completed % 6 === 0 || completed === list.length)) {
        onStatus(`Loading ${completed} / ${list.length} memories from server...`)
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, worker))
  return hydrated.filter(Boolean).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
}

export async function loadFullMediaBitmap(shot) {
  if (!shot?.imagePath) return shot?.thumbBitmap || null
  const cached = mediaBitmapCache.get(shot.imagePath)
  if (cached) return cached
  if (mediaBitmapPending.has(shot.imagePath)) {
    return mediaBitmapPending.get(shot.imagePath)
  }
  const p = fetchMediaBitmap(shot.imagePath).finally(() => {
    mediaBitmapPending.delete(shot.imagePath)
  })
  mediaBitmapPending.set(shot.imagePath, p)
  return p
}

export async function unlockServerVault({ username, password, url, instaboxApiKey, machineId, onStatus }) {
  const cfg = saveWakeSettings({ url, instaboxApiKey, machineId })
  const cleanPw = String(password || '').trim()
  const cleanUser = String(username || '').trim().toLowerCase()
  if (!cleanUser) throw new Error('Username is required')
  if (!cleanPw) throw new Error('Password is required')

  const unlockReqInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: cleanUser, password: cleanPw, includeMemories: true }),
  }

  onStatus?.('Verifying credentials...')
  let unlockRes = null
  let needsWake = false
  try {
    unlockRes = await remoteFetch('/api/unlock', unlockReqInit, { ...cfg, token: '' }, { maxRetries: 0 })
    if ([502, 503, 504].includes(unlockRes.status)) {
      needsWake = true
    }
  } catch {
    needsWake = true
  }

  if (needsWake) {
    await wakeRemoteServer({
      url: cfg.url,
      instaboxApiKey: cfg.instaboxApiKey,
      machineId: cfg.machineId,
      onStatus,
    })
    onStatus?.('Verifying credentials...')
    unlockRes = await remoteFetch('/api/unlock', unlockReqInit, { ...cfg, token: '' })
  }

  let sessionToken = ''
  let mediaKey = ''
  let space = cleanUser
  let inlineMemories = null
  if (unlockRes.ok) {
    const data = await unlockRes.json()
    sessionToken = String(data?.token || '').trim()
    mediaKey = String(data?.mediaKey || '').trim()
    space = String(data?.sub || cleanUser).trim()
    if (Array.isArray(data?.memories)) {
      inlineMemories = data.memories
    }
  } else {
    let errMsg = `Unlock failed (HTTP ${unlockRes.status})`
    try {
      const errJson = await unlockRes.json()
      if (errJson?.error) errMsg = errJson.error
    } catch {
      // ignore
    }
    throw new Error(errMsg)
  }

  if (!sessionToken || !mediaKey) {
    throw new Error('Server did not return valid session encryption credentials')
  }

  sessionStorage.setItem(META_KEY_REMOTE_TOKEN, sessionToken)
  sessionStorage.setItem(META_KEY_REMOTE_SPACE, space)
  sessionStorage.setItem(META_KEY_MEDIA_KEY, mediaKey)
  clearSessionMediaCache()
  if (inlineMemories) {
    onStatus?.('Loading memories...')
    return hydrateServerMemories(inlineMemories, onStatus)
  }
  return listMemories({ onStatus, skipWake: true })
}

export async function requestVaultAccess({ name, contact, desiredUsername, reason, onStatus }) {
  const cleanName = String(name || '').trim()
  const cleanContact = String(contact || '').trim()
  const cleanUser = String(desiredUsername || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
  const cleanReason = String(reason || '').trim()

  if (!cleanName || !cleanContact) {
    throw new Error('Please enter your name and email/contact handle.')
  }

  const issueTitle = `[Access Request] ${cleanName}${cleanUser ? ` (@${cleanUser})` : ''}`
  const issueBody = [
    `### Imprints Private Space Access Request`,
    `- **Name**: ${cleanName}`,
    `- **Preferred Username**: \`${cleanUser || 'not specified'}\``,
    `- **Contact**: ${cleanContact}`,
    cleanReason ? `- **Message**: ${cleanReason}` : '',
  ]
    .filter(Boolean)
    .join('\n')

  const githubIssueUrl = `https://github.com/kaushalboii/imprints/issues/new?title=${encodeURIComponent(issueTitle)}&body=${encodeURIComponent(issueBody)}&labels=access-request`
  const mailtoUrl = `mailto:kaushal.work.0809@gmail.com?subject=${encodeURIComponent(issueTitle)}&body=${encodeURIComponent(issueBody)}`

  let savedOnServer = false
  let emailedOwner = false
  let notifiedViaGitHub = false
  try {
    onStatus?.('Sending access request...')
    await wakeRemoteServer({ onStatus })
    const res = await remoteFetch(
      '/api/access-requests',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          contact: cleanContact,
          desiredUsername: cleanUser,
          reason: cleanReason,
        }),
      },
      { ...getRemoteVaultConfig(), token: '' },
    )
    if (res.ok) {
      const data = await res.json()
      savedOnServer = true
      emailedOwner = Boolean(data?.emailedOwner)
      notifiedViaGitHub = Boolean(data?.notifiedViaGitHub)
    } else if (res.status === 429) {
      const data = await res.json().catch(() => ({}))
      throw new Error(data?.error || 'Too many requests. Please try again later.')
    }
  } catch (err) {
    if (err?.message?.includes('Too many requests')) throw err
  }

  return {
    ok: true,
    savedOnServer,
    emailedOwner,
    notifiedViaGitHub,
    copyText: issueBody,
    githubIssueUrl,
    mailtoUrl,
  }
}

// --- Repository API ---

export async function listMemories({ onStatus, skipWake = false } = {}) {
  purgeLocalIndexedDb()
  const cfg = getRemoteVaultConfig()
  if (!cfg.unlocked) {
    return listSampleMemories()
  }

  onStatus?.('Syncing memories from InstaBox...')
  let res = null
  let needsWake = false
  try {
    res = await remoteFetch('/api/memories', {}, null, { maxRetries: 0 })
    if ([502, 503, 504].includes(res.status)) {
      needsWake = true
    }
  } catch {
    needsWake = true
  }

  if (needsWake && !skipWake) {
    await wakeRemoteServer({ onStatus })
    onStatus?.('Syncing memories from InstaBox...')
    res = await remoteFetch('/api/memories')
  } else if (needsWake) {
    res = await remoteFetch('/api/memories')
  }

  if (res.status === 401) {
    sessionStorage.removeItem(META_KEY_REMOTE_TOKEN)
    sessionStorage.removeItem(META_KEY_REMOTE_SPACE)
    sessionStorage.removeItem(META_KEY_MEDIA_KEY)
    localStorage.removeItem(META_KEY_REMOTE_TOKEN)
    localStorage.removeItem(META_KEY_REMOTE_SPACE)
    localStorage.removeItem(META_KEY_MEDIA_KEY)
    clearSessionMediaCache()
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
  if (!isVaultUnlocked()) throw new Error('AUTH_REQUIRED')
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
  if (!isVaultUnlocked()) throw new Error('AUTH_REQUIRED')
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
  if (!isVaultUnlocked()) throw new Error('AUTH_REQUIRED')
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
  if (!isVaultUnlocked()) throw new Error('AUTH_REQUIRED')
  const res = await remoteFetch('/api/samples', { method: 'DELETE' })
  if (!res.ok) {
    throw new Error(`Clear samples failed (HTTP ${res.status})`)
  }
  const data = await res.json()
  return hydrateServerMemories(data?.memories || [])
}

export async function restoreSampleMemories() {
  if (!isVaultUnlocked()) throw new Error('AUTH_REQUIRED')
  const seeds = buildSeedMemories()
  return addMemories(seeds)
}

export async function exportVaultBackup() {
  if (!isVaultUnlocked()) {
    return JSON.stringify(
      {
        app: 'imprints',
        version: 1,
        exportedAt: new Date().toISOString(),
        memories: listSampleMemories(),
      },
      null,
      2,
    )
  }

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
  if (!isVaultUnlocked()) throw new Error('Unlock your private vault before importing')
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
