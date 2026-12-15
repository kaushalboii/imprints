import http from 'node:http'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'

const PORT = Number(process.env.PORT || 4545)
const HOST = process.env.HOST || '0.0.0.0'
const DATA_DIR = path.resolve(process.env.DATA_DIR || '/data/imprints-vault')
const IMAGES_DIR = path.join(DATA_DIR, 'images')
const DB_FILE = path.join(DATA_DIR, 'memories.json')
const TOKEN_FILE = path.join(DATA_DIR, '.vault-token')
const PASSWORD_FILE = path.join(DATA_DIR, '.vault-password')
const MAX_BODY_BYTES = Number(process.env.MAX_BODY_BYTES || 64 * 1024 * 1024)
const SESSION_TTL_MS = Number(process.env.SESSION_TTL_MS || 6 * 60 * 60 * 1000)

const DEFAULT_ORIGINS = [
  'https://kaushalboii.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5175',
]

const ALLOWED_ORIGINS = new Set(
  (process.env.ALLOWED_ORIGINS || DEFAULT_ORIGINS.join(','))
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
)

let vaultToken = (process.env.VAULT_TOKEN || '').trim()
let passwordRecord = null // { salt, hash }

// Simple per-IP brute-force protection for /api/unlock
const unlockAttempts = new Map()
const MAX_UNLOCK_FAILS = 8
const UNLOCK_WINDOW_MS = 60 * 1000

function hashPasswordScrypt(password, saltHex = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), saltHex, 64).toString('hex')
  return { salt: saltHex, hash }
}

function verifyPasswordScrypt(password, record) {
  if (!record?.salt || !record?.hash) return false
  const derived = crypto.scryptSync(String(password), record.salt, 64)
  const expected = Buffer.from(record.hash, 'hex')
  if (derived.length !== expected.length) return false
  return crypto.timingSafeEqual(derived, expected)
}

async function ensureStorage() {
  await fsp.mkdir(IMAGES_DIR, { recursive: true })
  if (!fs.existsSync(DB_FILE)) {
    await fsp.writeFile(DB_FILE, JSON.stringify({ memories: [] }, null, 2), 'utf8')
  }
  if (!vaultToken) {
    if (fs.existsSync(TOKEN_FILE)) {
      vaultToken = (await fsp.readFile(TOKEN_FILE, 'utf8')).trim()
    } else {
      vaultToken = `imp_${crypto.randomBytes(24).toString('hex')}`
      await fsp.writeFile(TOKEN_FILE, `${vaultToken}\n`, { mode: 0o600 })
    }
  }

  const envPassword = (process.env.VAULT_PASSWORD || '').trim()
  if (envPassword) {
    passwordRecord = hashPasswordScrypt(envPassword)
    await fsp.writeFile(PASSWORD_FILE, JSON.stringify(passwordRecord, null, 2), { mode: 0o600 })
  } else if (fs.existsSync(PASSWORD_FILE)) {
    try {
      const parsed = JSON.parse(await fsp.readFile(PASSWORD_FILE, 'utf8'))
      if (parsed?.salt && parsed?.hash) {
        passwordRecord = parsed
      }
    } catch {
      passwordRecord = null
    }
  }
}

async function readDb() {
  try {
    const raw = await fsp.readFile(DB_FILE, 'utf8')
    const parsed = JSON.parse(raw)
    const list = Array.isArray(parsed?.memories) ? parsed.memories : []
    list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    return list
  } catch {
    return []
  }
}

let writeLock = Promise.resolve()
function writeDb(memories) {
  const sorted = [...memories].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  const run = writeLock.then(async () => {
    const tmp = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`
    await fsp.writeFile(tmp, JSON.stringify({ memories: sorted }, null, 2), 'utf8')
    await fsp.rename(tmp, DB_FILE)
    return sorted
  })
  writeLock = run.catch(() => {})
  return run
}

function safeId(raw) {
  return String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64)
}

function extFromMime(mime) {
  if (mime === 'image/webp') return 'webp'
  if (mime === 'image/png') return 'png'
  if (mime === 'image/gif') return 'gif'
  return 'jpg'
}

function mimeFromFilename(name) {
  const ext = path.extname(name).toLowerCase()
  if (ext === '.webp') return 'image/webp'
  if (ext === '.png') return 'image/png'
  if (ext === '.gif') return 'image/gif'
  return 'image/jpeg'
}

async function saveDataUrlToDisk(dataUrl, baseName) {
  const match = typeof dataUrl === 'string' && dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/)
  if (!match) return null
  const mime = match[1].toLowerCase()
  const ext = extFromMime(mime)
  const fileName = `${baseName}.${ext}`
  const filePath = path.join(IMAGES_DIR, fileName)
  const buf = Buffer.from(match[2], 'base64')
  await fsp.writeFile(filePath, buf)
  return fileName
}

async function removeFilesForMemory(item) {
  const candidates = [item?.imageFile, item?.thumbFile].filter(Boolean)
  for (const name of candidates) {
    const clean = path.basename(name)
    await fsp.unlink(path.join(IMAGES_DIR, clean)).catch(() => {})
  }
}

function constantTimeEquals(aStr, bStr) {
  if (!aStr || !bStr) return false
  const a = Buffer.from(aStr)
  const b = Buffer.from(bStr)
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

function createSessionToken() {
  const exp = (Date.now() + SESSION_TTL_MS).toString(36)
  const nonce = crypto.randomBytes(8).toString('hex')
  const payload = `${exp}.${nonce}`
  const sig = crypto.createHmac('sha256', vaultToken).update(payload).digest('hex')
  return `sess_${payload}.${sig}`
}

function verifySessionToken(token) {
  if (!token || !token.startsWith('sess_') || !vaultToken) return false
  const parts = token.slice(5).split('.')
  if (parts.length !== 3) return false
  const [expStr, nonce, sig] = parts
  const exp = parseInt(expStr, 36)
  if (!Number.isFinite(exp) || Date.now() > exp) return false
  const expectedSig = crypto
    .createHmac('sha256', vaultToken)
    .update(`${expStr}.${nonce}`)
    .digest('hex')
  return constantTimeEquals(sig, expectedSig)
}

function isAuthorized(req) {
  const header = req.headers.authorization || ''
  if (!header.startsWith('Bearer ')) return false
  const supplied = header.slice(7).trim()
  return verifySessionToken(supplied) || constantTimeEquals(supplied, vaultToken)
}

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for']
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim()
  return req.socket?.remoteAddress || 'unknown'
}

function checkRateLimit(ip) {
  const now = Date.now()
  const entry = unlockAttempts.get(ip)
  if (!entry || now - entry.windowStart > UNLOCK_WINDOW_MS) {
    unlockAttempts.set(ip, { windowStart: now, fails: 0 })
    return true
  }
  return entry.fails < MAX_UNLOCK_FAILS
}

function recordUnlockFail(ip) {
  const now = Date.now()
  const entry = unlockAttempts.get(ip)
  if (!entry || now - entry.windowStart > UNLOCK_WINDOW_MS) {
    unlockAttempts.set(ip, { windowStart: now, fails: 1 })
  } else {
    entry.fails += 1
  }
}

function clearUnlockFails(ip) {
  unlockAttempts.delete(ip)
}

function applyCors(req, res) {
  const origin = req.headers.origin
  if (origin && (ALLOWED_ORIGINS.has('*') || ALLOWED_ORIGINS.has(origin))) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  res.setHeader('Access-Control-Max-Age', '86400')
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  res.end(body)
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0
    const chunks = []
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Payload exceeds limit'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8')
        resolve(text ? JSON.parse(text) : {})
      } catch {
        reject(new Error('Invalid JSON body'))
      }
    })
    req.on('error', reject)
  })
}

// CLI utility: `node imprints-vault-server.mjs --set-password <password>`
if (process.argv.includes('--set-password')) {
  const idx = process.argv.indexOf('--set-password')
  const pw = (process.argv[idx + 1] || '').trim()
  if (pw.length < 4) {
    console.error('Usage: node imprints-vault-server.mjs --set-password "<4+ char password>"')
    process.exit(1)
  }
  await fsp.mkdir(IMAGES_DIR, { recursive: true })
  const rec = hashPasswordScrypt(pw)
  await fsp.writeFile(PASSWORD_FILE, JSON.stringify(rec, null, 2), { mode: 0o600 })
  console.log(`Password updated securely in ${PASSWORD_FILE}`)
  process.exit(0)
}

const server = http.createServer(async (req, res) => {
  applyCors(req, res)

  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
  const pathname = parsedUrl.pathname

  try {
    if (req.method === 'GET' && pathname === '/health') {
      sendJson(res, 200, { ok: true })
      return
    }

    if (req.method === 'POST' && pathname === '/api/unlock') {
      const ip = getClientIp(req)
      if (!checkRateLimit(ip)) {
        sendJson(res, 429, { error: 'Too many failed attempts. Try again in a minute.' })
        return
      }
      const body = await readJsonBody(req)
      const supplied = String(body?.password || '').trim()
      if (!supplied) {
        sendJson(res, 400, { error: 'Password is required' })
        return
      }

      const matchesPassword = passwordRecord && verifyPasswordScrypt(supplied, passwordRecord)
      const matchesToken = constantTimeEquals(supplied, vaultToken)

      if (!matchesPassword && !matchesToken) {
        recordUnlockFail(ip)
        sendJson(res, 401, {
          error: passwordRecord
            ? 'Incorrect vault password'
            : 'Vault password not set on server yet (enter your imp_... token or set VAULT_PASSWORD on server)',
        })
        return
      }

      clearUnlockFails(ip)
      sendJson(res, 200, { ok: true, token: createSessionToken() })
      return
    }

    if (!isAuthorized(req)) {
      sendJson(res, 401, { error: 'Unauthorized: invalid or missing Bearer token' })
      return
    }

    if (req.method === 'GET' && pathname === '/api/memories') {
      const memories = await readDb()
      sendJson(res, 200, { memories })
      return
    }

    if (req.method === 'GET' && pathname.startsWith('/api/media/')) {
      const rawName = decodeURIComponent(pathname.slice('/api/media/'.length))
      const fileName = path.basename(rawName)
      if (!/^[a-zA-Z0-9._-]+$/.test(fileName)) {
        sendJson(res, 400, { error: 'Invalid media filename' })
        return
      }
      const fullPath = path.join(IMAGES_DIR, fileName)
      if (!fs.existsSync(fullPath)) {
        sendJson(res, 404, { error: 'Media not found' })
        return
      }
      const stat = await fsp.stat(fullPath)
      res.writeHead(200, {
        'Content-Type': mimeFromFilename(fileName),
        'Content-Length': stat.size,
        'Cache-Control': 'private, max-age=31536000, immutable',
      })
      fs.createReadStream(fullPath).pipe(res)
      return
    }

    if (req.method === 'POST' && pathname === '/api/memories') {
      const body = await readJsonBody(req)
      const incoming = Array.isArray(body?.memories) ? body.memories : []
      if (!incoming.length) {
        sendJson(res, 400, { error: 'Missing memories array' })
        return
      }

      const existing = await readDb()
      const byId = new Map(existing.map((m) => [m.id, m]))

      for (const raw of incoming) {
        const id = safeId(raw?.id)
        if (!id) continue
        const prev = byId.get(id)

        let imageFile = prev?.imageFile || null
        let thumbFile = prev?.thumbFile || null

        if (typeof raw.url === 'string' && raw.url.startsWith('data:image/')) {
          imageFile = await saveDataUrlToDisk(raw.url, id)
        }
        if (typeof raw.thumbUrl === 'string' && raw.thumbUrl.startsWith('data:image/')) {
          if (raw.thumbUrl === raw.url && imageFile) {
            thumbFile = imageFile
          } else {
            thumbFile = await saveDataUrlToDisk(raw.thumbUrl, `${id}_thumb`)
          }
        }
        if (!imageFile) continue

        const record = {
          ...prev,
          ...raw,
          id,
          imageFile,
          thumbFile: thumbFile || imageFile,
          imagePath: `/api/media/${imageFile}`,
          thumbPath: `/api/media/${thumbFile || imageFile}`,
          url: undefined,
          thumbUrl: undefined,
          createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : prev?.createdAt || Date.now(),
          updatedAt: Date.now(),
        }
        delete record.url
        delete record.thumbUrl
        byId.set(id, record)
      }

      const updated = await writeDb(Array.from(byId.values()))
      sendJson(res, 200, { memories: updated })
      return
    }

    if (req.method === 'PATCH' && pathname.startsWith('/api/memories/')) {
      const id = safeId(decodeURIComponent(pathname.slice('/api/memories/'.length)))
      const patch = await readJsonBody(req)
      const existing = await readDb()
      const idx = existing.findIndex((m) => m.id === id)
      if (idx === -1) {
        sendJson(res, 404, { error: 'Memory not found' })
        return
      }
      const next = {
        ...existing[idx],
        ...patch,
        id,
        imageFile: existing[idx].imageFile,
        thumbFile: existing[idx].thumbFile,
        imagePath: existing[idx].imagePath,
        thumbPath: existing[idx].thumbPath,
        updatedAt: Date.now(),
      }
      delete next.url
      delete next.thumbUrl
      existing[idx] = next
      const updated = await writeDb(existing)
      sendJson(res, 200, { memories: updated })
      return
    }

    if (req.method === 'DELETE' && pathname === '/api/samples') {
      const existing = await readDb()
      const kept = []
      for (const item of existing) {
        if (item.isSample) {
          await removeFilesForMemory(item)
        } else {
          kept.push(item)
        }
      }
      const updated = await writeDb(kept)
      sendJson(res, 200, { memories: updated })
      return
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/memories/')) {
      const id = safeId(decodeURIComponent(pathname.slice('/api/memories/'.length)))
      const existing = await readDb()
      const target = existing.find((m) => m.id === id)
      if (!target) {
        sendJson(res, 404, { error: 'Memory not found' })
        return
      }
      await removeFilesForMemory(target)
      const updated = await writeDb(existing.filter((m) => m.id !== id))
      sendJson(res, 200, { memories: updated })
      return
    }

    sendJson(res, 404, { error: 'Not found' })
  } catch (err) {
    console.error('[imprints-vault] error:', err)
    sendJson(res, 500, { error: err?.message || 'Internal server error' })
  }
})

ensureStorage()
  .then(() => {
    server.listen(PORT, HOST, () => {
      console.log(`Imprints Vault Server listening on http://${HOST}:${PORT}`)
      console.log(`Persistent storage dir: ${DATA_DIR}`)
      console.log(`Password auth configured: ${passwordRecord ? 'yes' : 'no (set VAULT_PASSWORD or run --set-password)'}`)
      console.log(`Vault Bearer Token: ${vaultToken}`)
    })
  })
  .catch((err) => {
    console.error('Failed to initialize storage:', err)
    process.exit(1)
  })
