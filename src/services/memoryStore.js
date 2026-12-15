import { buildSeedMemories } from '../utils/photoTools'

/**
 * Local-first IndexedDB storage engine for Kaushal's Private Memories,
 * with optional authenticated sync to an InstaBox / self-hosted Imprints Vault server.
 */

const DB_NAME = 'imprints_private_vault'
const DB_VERSION = 1
const STORE_NAME = 'memories'
const META_KEY_SEEDED = 'imprints_seeded_v1'
const META_KEY_PIN_HASH = 'imprints_pin_hash_v1'
const META_KEY_LOCKED = 'imprints_vault_locked_v1'
const META_KEY_REMOTE_URL = 'imprints_remote_url_v1'
const META_KEY_REMOTE_TOKEN = 'imprints_remote_token_v1'

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' })
        store.createIndex('createdAt', 'createdAt', { unique: false })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function readAllRaw() {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const req = tx.objectStore(STORE_NAME).getAll()
    req.onsuccess = () => {
      const items = req.result || []
      items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      resolve(items)
    }
    req.onerror = () => reject(req.error)
  })
}

async function writeItemsRaw(items) {
  if (!items?.length) return []
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)
    for (const item of items) {
      store.put(item)
    }
    tx.oncomplete = () => resolve(items)
    tx.onerror = () => reject(tx.error)
  })
}

async function deleteItemRaw(id) {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

async function ensureLocalSeeded() {
  const existing = await readAllRaw()
  const wasSeeded = localStorage.getItem(META_KEY_SEEDED) === '1'
  if (!wasSeeded && existing.length === 0) {
    const seeds = buildSeedMemories()
    await writeItemsRaw(seeds)
    localStorage.setItem(META_KEY_SEEDED, '1')
    return seeds.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  }
  return existing
}

// --- Remote Vault Sync (InstaBox / Custom HTTPS Backend) ---

export function getRemoteVaultConfig() {
  const url = (localStorage.getItem(META_KEY_REMOTE_URL) || '').trim().replace(/\/+$/, '')
  const token = (localStorage.getItem(META_KEY_REMOTE_TOKEN) || '').trim()
  return {
    url,
    token,
    configured: Boolean(url && token),
  }
}

export function setRemoteVaultConfig({ url, token }) {
  const cleanUrl = String(url || '').trim().replace(/\/+$/, '')
  const cleanToken = String(token || '').trim()
  if (!cleanUrl) throw new Error('Server URL is required')
  if (!/^https?:\/\/.+/.test(cleanUrl)) {
    throw new Error('Server URL must start with https:// (or http:// for localhost)')
  }
  if (!cleanToken) throw new Error('Vault Bearer token is required')
  localStorage.setItem(META_KEY_REMOTE_URL, cleanUrl)
  localStorage.setItem(META_KEY_REMOTE_TOKEN, cleanToken)
  return { url: cleanUrl, token: cleanToken, configured: true }
}

export function clearRemoteVaultConfig() {
  localStorage.removeItem(META_KEY_REMOTE_URL)
  localStorage.removeItem(META_KEY_REMOTE_TOKEN)
  return { url: '', token: '', configured: false }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

async function remoteFetch(baseUrl, token, reqPath, options = {}) {
  const target = `${baseUrl.replace(/\/+$/, '')}${reqPath}`
  const retryDelays = [1500, 3000]

  for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
    try {
      const headers = new Headers(options.headers || {})
      if (token) headers.set('Authorization', `Bearer ${token}`)
      const res = await fetch(target, { ...options, headers })
      if ([502, 503, 504].includes(res.status) && attempt < retryDelays.length) {
        await sleep(retryDelays[attempt])
        continue
      }
      return res
    } catch (err) {
      if (attempt < retryDelays.length) {
        await sleep(retryDelays[attempt])
        continue
      }
      throw err
    }
  }
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

async function fetchMediaDataUrl(baseUrl, token, mediaPath) {
  const res = await remoteFetch(baseUrl, token, mediaPath)
  if (!res.ok) throw new Error(`Media fetch failed (${res.status})`)
  const blob = await res.blob()
  return blobToDataUrl(blob)
}

export async function testRemoteVaultConnection(url, token) {
  const cleanUrl = String(url || '').trim().replace(/\/+$/, '')
  const cleanToken = String(token || '').trim()
  const healthRes = await remoteFetch(cleanUrl, '', '/health')
  if (!healthRes.ok) {
    throw new Error(`Health check failed (HTTP ${healthRes.status})`)
  }
  const health = await healthRes.json()
  const listRes = await remoteFetch(cleanUrl, cleanToken, '/api/memories')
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

async function hydrateRemoteMemories(remoteList, localList, baseUrl, token) {
  const localById = new Map(localList.map((m) => [m.id, m]))
  const toSaveLocally = []

  for (const r of remoteList) {
    const local = localById.get(r.id)
    const needsBinary = !local || !local.url || (r.updatedAt && (!local.updatedAt || r.updatedAt > local.updatedAt))
    if (!needsBinary) {
      // Refresh metadata if remote changed
      if (r.updatedAt !== local.updatedAt) {
        toSaveLocally.push({ ...local, ...r, url: local.url, thumbUrl: local.thumbUrl || local.url })
      }
      continue
    }

    let fullUrl = local?.url || ''
    let thumbUrl = local?.thumbUrl || ''

    if (!fullUrl && r.imagePath) {
      fullUrl = await fetchMediaDataUrl(baseUrl, token, r.imagePath)
    }
    if (!thumbUrl && r.thumbPath) {
      thumbUrl =
        r.thumbPath === r.imagePath
          ? fullUrl
          : await fetchMediaDataUrl(baseUrl, token, r.thumbPath)
    }
    if (!fullUrl) continue

    toSaveLocally.push({
      ...r,
      url: fullUrl,
      thumbUrl: thumbUrl || fullUrl,
    })
  }

  if (toSaveLocally.length) {
    await writeItemsRaw(toSaveLocally)
  }

  // Remove stale local records that no longer exist on remote
  const remoteIds = new Set(remoteList.map((r) => r.id))
  for (const local of localList) {
    if (!remoteIds.has(local.id)) {
      await deleteItemRaw(local.id)
    }
  }
  localStorage.setItem(META_KEY_SEEDED, '1')
  return readAllRaw()
}

export async function syncWithRemoteVault() {
  const { url, token, configured } = getRemoteVaultConfig()
  if (!configured) return ensureLocalSeeded()

  const localList = await ensureLocalSeeded()
  const res = await remoteFetch(url, token, '/api/memories')
  if (!res.ok) throw new Error(`Remote sync failed (HTTP ${res.status})`)
  const data = await res.json()
  let remoteList = Array.isArray(data?.memories) ? data.memories : []

  // Push local items missing from remote (initial seed if remote is empty, or local user uploads)
  const remoteIds = new Set(remoteList.map((m) => m.id))
  const toPush =
    remoteList.length === 0
      ? localList
      : localList.filter((m) => !m.isSample && !remoteIds.has(m.id))

  if (toPush.length > 0) {
    const pushRes = await remoteFetch(url, token, '/api/memories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memories: toPush }),
    })
    if (pushRes.ok) {
      const pushedData = await pushRes.json()
      if (Array.isArray(pushedData?.memories)) {
        remoteList = pushedData.memories
      }
    }
  }

  return hydrateRemoteMemories(remoteList, localList, url, token)
}

// --- Public Repository API ---

export async function listMemories() {
  const localList = await ensureLocalSeeded()
  const { url, token, configured } = getRemoteVaultConfig()
  if (!configured) return localList

  try {
    const res = await remoteFetch(url, token, '/api/memories')
    if (!res.ok) return localList
    const data = await res.json()
    const remoteList = Array.isArray(data?.memories) ? data.memories : []
    if (remoteList.length === 0 && localList.length > 0) {
      return syncWithRemoteVault()
    }
    return await hydrateRemoteMemories(remoteList, localList, url, token)
  } catch (err) {
    console.warn('Remote vault unavailable, using local IndexedDB cache:', err)
    return localList
  }
}

export async function addMemories(newItems) {
  if (!newItems?.length) return listMemories()
  await writeItemsRaw(newItems)

  const { url, token, configured } = getRemoteVaultConfig()
  if (configured) {
    const res = await remoteFetch(url, token, '/api/memories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memories: newItems }),
    })
    if (!res.ok) {
      throw new Error(`Saved locally, but remote upload failed (HTTP ${res.status})`)
    }
  }
  return readAllRaw()
}

export async function updateMemory(id, patch) {
  const db = await openDb()
  const existing = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const req = tx.objectStore(STORE_NAME).get(id)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  if (!existing) return readAllRaw()
  const updatedItem = { ...existing, ...patch, updatedAt: Date.now() }
  await writeItemsRaw([updatedItem])

  const { url, token, configured } = getRemoteVaultConfig()
  if (configured) {
    await remoteFetch(url, token, `/api/memories/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }).catch((err) => console.warn('Remote update failed:', err))
  }
  return readAllRaw()
}

export async function deleteMemory(id) {
  await deleteItemRaw(id)

  const { url, token, configured } = getRemoteVaultConfig()
  if (configured) {
    await remoteFetch(url, token, `/api/memories/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }).catch((err) => console.warn('Remote delete failed:', err))
  }
  return readAllRaw()
}

export async function clearSampleMemories() {
  const all = await readAllRaw()
  const db = await openDb()
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)
    for (const item of all) {
      if (item.isSample) store.delete(item.id)
    }
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  localStorage.setItem(META_KEY_SEEDED, '1')

  const { url, token, configured } = getRemoteVaultConfig()
  if (configured) {
    await remoteFetch(url, token, '/api/samples', { method: 'DELETE' }).catch((err) =>
      console.warn('Remote clear samples failed:', err),
    )
  }
  return readAllRaw()
}

export async function restoreSampleMemories() {
  const seeds = buildSeedMemories()
  await writeItemsRaw(seeds)
  localStorage.setItem(META_KEY_SEEDED, '1')

  const { url, token, configured } = getRemoteVaultConfig()
  if (configured) {
    await remoteFetch(url, token, '/api/memories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memories: seeds }),
    }).catch((err) => console.warn('Remote restore samples failed:', err))
  }
  return readAllRaw()
}

export async function exportVaultBackup() {
  const memories = await readAllRaw()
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
  await writeItemsRaw(clean)
  localStorage.setItem(META_KEY_SEEDED, '1')

  const { url, token, configured } = getRemoteVaultConfig()
  if (configured && clean.length > 0) {
    await remoteFetch(url, token, '/api/memories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memories: clean }),
    }).catch((err) => console.warn('Remote backup sync failed:', err))
  }
  return readAllRaw()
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
