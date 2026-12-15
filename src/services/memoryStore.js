import { buildSeedMemories } from '../utils/photoTools'

/**
 * Local-first IndexedDB storage engine for Kaushal's Private Memories.
 * Uses a clean repository shape so linking to a remote backend / S3 / Supabase
 * later requires only swapping out the storage adapter methods below.
 */

const DB_NAME = 'imprints_private_vault'
const DB_VERSION = 1
const STORE_NAME = 'memories'
const META_KEY_SEEDED = 'imprints_seeded_v1'
const META_KEY_PIN_HASH = 'imprints_pin_hash_v1'
const META_KEY_LOCKED = 'imprints_vault_locked_v1'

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

export async function listMemories() {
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

export async function addMemories(newItems) {
  if (!newItems?.length) return listMemories()
  await writeItemsRaw(newItems)
  return listMemories()
}

export async function updateMemory(id, patch) {
  const db = await openDb()
  const existing = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const req = tx.objectStore(STORE_NAME).get(id)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  if (!existing) return listMemories()
  await writeItemsRaw([{ ...existing, ...patch, updatedAt: Date.now() }])
  return listMemories()
}

export async function deleteMemory(id) {
  const db = await openDb()
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  return listMemories()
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
  return listMemories()
}

export async function restoreSampleMemories() {
  const seeds = buildSeedMemories()
  await writeItemsRaw(seeds)
  localStorage.setItem(META_KEY_SEEDED, '1')
  return listMemories()
}

export async function exportVaultBackup() {
  const memories = await listMemories()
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
  return listMemories()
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
