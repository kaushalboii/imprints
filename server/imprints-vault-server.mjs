import http from 'node:http'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import tls from 'node:tls'
import zlib from 'node:zlib'

const PORT = Number(process.env.PORT || 4545)
const HOST = process.env.HOST || '0.0.0.0'
const DATA_DIR = path.resolve(process.env.DATA_DIR || '/data/imprints-vault')
const TOKEN_FILE = path.join(DATA_DIR, '.vault-token')
const PASSWORD_FILE = path.join(DATA_DIR, '.vault-password')
const USERS_FILE = path.join(DATA_DIR, 'users.json')
const ACCESS_REQUESTS_FILE = path.join(DATA_DIR, 'access-requests.json')
const MAX_BODY_BYTES = Number(process.env.MAX_BODY_BYTES || 64 * 1024 * 1024)
const SESSION_TTL_MS = Number(process.env.SESSION_TTL_MS || 6 * 60 * 60 * 1000)
const OWNER_USERNAMES = new Set(
  (process.env.OWNER_USERNAMES || 'kaushal,kaushalboii')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean),
)
const revokedJtis = new Set()
const sessionMediaKeys = new Map()
const GITHUB_REPO = process.env.GITHUB_NOTIFY_REPO || 'kaushalboii/imprints'
const GITHUB_NOTIFY_TOKEN = (process.env.GITHUB_NOTIFY_TOKEN || '').trim()
const NOTIFY_EMAIL = (process.env.NOTIFY_EMAIL || 'kaushal.work.0809@gmail.com').trim()
const SMTP_HOST = (process.env.SMTP_HOST || 'smtp.gmail.com').trim()
const SMTP_PORT = Number(process.env.SMTP_PORT || 465)
const SMTP_USER = (process.env.SMTP_USER || '').trim()
const SMTP_PASS = (process.env.SMTP_PASS || '').trim()
const RESEND_API_KEY = (process.env.RESEND_API_KEY || '').trim()

const DEFAULT_ORIGINS = ['https://kaushalboii.github.io']

const ALLOWED_ORIGINS = new Set(
  (process.env.ALLOWED_ORIGINS || DEFAULT_ORIGINS.join(','))
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
)

let vaultToken = (process.env.VAULT_TOKEN || '').trim()
let passwordRecord = null // { salt, hash }

const unlockAttempts = new Map()
const MAX_UNLOCK_FAILS = 8
const UNLOCK_WINDOW_MS = 60 * 1000

const reqRateMap = new Map()
const MAX_ACCESS_REQS = 5
const ACCESS_REQ_WINDOW_MS = 10 * 60 * 1000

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

function verifyPasswordScryptAsync(password, record) {
  if (!record?.salt || !record?.hash) return Promise.resolve(false)
  const expected = Buffer.from(record.hash, 'hex')
  return new Promise((resolve) => {
    crypto.scrypt(String(password), record.salt, 64, (err, derived) => {
      if (err || !derived || derived.length !== expected.length) {
        resolve(false)
        return
      }
      resolve(crypto.timingSafeEqual(derived, expected))
    })
  })
}

function safeUsername(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32)
}

function getSpacePaths(sub) {
  if (!sub || sub === 'owner') {
    return {
      root: DATA_DIR,
      imagesDir: path.join(DATA_DIR, 'images'),
      dbFile: path.join(DATA_DIR, 'memories.json'),
    }
  }
  const cleanUser = safeUsername(sub.replace(/^user:/, ''))
  if (!cleanUser) throw new Error('Invalid user scope')
  const root = path.join(DATA_DIR, 'users', cleanUser)
  return {
    root,
    imagesDir: path.join(root, 'images'),
    dbFile: path.join(root, 'memories.json'),
  }
}

const dbMemoryCache = new Map()
const spaceReadyCache = new Set()

async function ensureSpace(sub) {
  if (spaceReadyCache.has(sub)) return
  const { imagesDir, dbFile } = getSpacePaths(sub)
  await fsp.mkdir(imagesDir, { recursive: true })
  if (!fs.existsSync(dbFile)) {
    await fsp.writeFile(dbFile, JSON.stringify({ memories: [] }, null, 2), 'utf8')
  }
  spaceReadyCache.add(sub)
}

async function readUsers() {
  try {
    if (!fs.existsSync(USERS_FILE)) return {}
    const parsed = JSON.parse(await fsp.readFile(USERS_FILE, 'utf8'))
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

async function writeUsers(users) {
  await fsp.mkdir(DATA_DIR, { recursive: true })
  await fsp.writeFile(USERS_FILE, JSON.stringify(users, null, 2), { mode: 0o600 })
}

async function readAccessRequests() {
  try {
    if (!fs.existsSync(ACCESS_REQUESTS_FILE)) return []
    const parsed = JSON.parse(await fsp.readFile(ACCESS_REQUESTS_FILE, 'utf8'))
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

async function ensureStorage() {
  await ensureSpace('owner')
  if (!fs.existsSync(USERS_FILE)) {
    await writeUsers({})
  }
  if (!fs.existsSync(ACCESS_REQUESTS_FILE)) {
    await fsp.writeFile(ACCESS_REQUESTS_FILE, '[]\n', { mode: 0o600 })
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

async function readDb(sub) {
  if (dbMemoryCache.has(sub)) {
    return [...dbMemoryCache.get(sub)]
  }
  try {
    const { dbFile } = getSpacePaths(sub)
    if (!fs.existsSync(dbFile)) {
      dbMemoryCache.set(sub, [])
      return []
    }
    const raw = await fsp.readFile(dbFile, 'utf8')
    const parsed = JSON.parse(raw)
    const list = Array.isArray(parsed?.memories) ? parsed.memories : []
    list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    dbMemoryCache.set(sub, list)
    return [...list]
  } catch {
    return []
  }
}

const spaceWriteLocks = new Map()
function writeDb(sub, memories) {
  const prev = spaceWriteLocks.get(sub) || Promise.resolve()
  const sorted = [...memories].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  const run = prev.then(async () => {
    await ensureSpace(sub)
    const { dbFile } = getSpacePaths(sub)
    const tmp = `${dbFile}.${process.pid}.${Date.now()}.tmp`
    await fsp.writeFile(tmp, JSON.stringify({ memories: sorted }, null, 2), 'utf8')
    await fsp.rename(tmp, dbFile)
    dbMemoryCache.set(sub, sorted)
    return [...sorted]
  })
  spaceWriteLocks.set(
    sub,
    run.catch(() => {}),
  )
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

async function saveDataUrlToDisk(sub, dataUrl, baseName) {
  const match = typeof dataUrl === 'string' && dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/)
  if (!match) return null
  await ensureSpace(sub)
  const { imagesDir } = getSpacePaths(sub)
  const mime = match[1].toLowerCase()
  const ext = extFromMime(mime)
  const fileName = `${baseName}.${ext}`
  const filePath = path.join(imagesDir, fileName)
  const buf = Buffer.from(match[2], 'base64')
  await fsp.writeFile(filePath, buf)
  return fileName
}

async function removeFilesForMemory(sub, item) {
  const { imagesDir } = getSpacePaths(sub)
  const candidates = [item?.imageFile, item?.thumbFile].filter(Boolean)
  for (const name of candidates) {
    const clean = path.basename(name)
    await fsp.unlink(path.join(imagesDir, clean)).catch(() => {})
  }
}

function constantTimeEquals(aStr, bStr) {
  if (!aStr || !bStr) return false
  const a = Buffer.from(aStr)
  const b = Buffer.from(bStr)
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

function createSession(sub = 'owner') {
  const jti = crypto.randomBytes(12).toString('hex')
  const payloadObj = {
    sub,
    jti,
    exp: Date.now() + SESSION_TTL_MS,
  }
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url')
  const sig = crypto.createHmac('sha256', vaultToken).update(payload).digest('hex')
  const mediaKey = crypto.randomBytes(32)
  sessionMediaKeys.set(jti, mediaKey)
  return {
    token: `sess_${payload}.${sig}`,
    mediaKey: mediaKey.toString('base64'),
  }
}

function parseSessionToken(token) {
  if (!token || !token.startsWith('sess_') || !vaultToken) return null
  const body = token.slice(5)
  const dotIdx = body.lastIndexOf('.')
  if (dotIdx <= 0) return null
  const payload = body.slice(0, dotIdx)
  const sig = body.slice(dotIdx + 1)
  const expectedSig = crypto.createHmac('sha256', vaultToken).update(payload).digest('hex')
  if (!constantTimeEquals(sig, expectedSig)) return null
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    if (!parsed?.exp || Date.now() > parsed.exp) {
      if (parsed?.jti) sessionMediaKeys.delete(parsed.jti)
      return null
    }
    if (!parsed?.jti || revokedJtis.has(parsed.jti)) return null
    if (!sessionMediaKeys.has(parsed.jti)) return null
    return parsed
  } catch {
    return null
  }
}

function getAuthSession(req) {
  const header = req.headers.authorization || ''
  if (!header.startsWith('Bearer ')) return null
  const supplied = header.slice(7).trim()
  const parsed = parseSessionToken(supplied)
  if (!parsed) return null
  return { sub: parsed.sub || 'owner', jti: parsed.jti }
}

function encryptSessionMedia(plainBuf, keyBuf) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', keyBuf, iv)
  const enc = Buffer.concat([cipher.update(plainBuf), cipher.final()])
  const tag = cipher.getAuthTag()
  return Buffer.concat([iv, enc, tag])
}

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for']
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim()
  return req.socket?.remoteAddress || 'unknown'
}

function checkRateLimit(map, ip, maxFails, windowMs) {
  const now = Date.now()
  const entry = map.get(ip)
  if (!entry || now - entry.windowStart > windowMs) {
    map.set(ip, { windowStart: now, count: 0 })
    return true
  }
  return entry.count < maxFails
}

function bumpRateLimit(map, ip, windowMs) {
  const now = Date.now()
  const entry = map.get(ip)
  if (!entry || now - entry.windowStart > windowMs) {
    map.set(ip, { windowStart: now, count: 1 })
  } else {
    entry.count += 1
  }
}

function isOriginAllowed(origin) {
  if (!origin) return true
  return ALLOWED_ORIGINS.has('*') || ALLOWED_ORIGINS.has(origin)
}

function applyCors(req, res) {
  const origin = req.headers.origin
  if (origin && isOriginAllowed(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Imprints-Enc')
  res.setHeader('Access-Control-Max-Age', '86400')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Frame-Options', 'DENY')
}

function sendJson(res, status, payload, req = null) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8')
  const acceptEnc = String(req?.headers?.['accept-encoding'] || '')
  if (body.length >= 1024 && /\bgzip\b/i.test(acceptEnc)) {
    zlib.gzip(body, (err, zipped) => {
      if (err) {
        res.writeHead(status, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        })
        res.end(body)
        return
      }
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Encoding': 'gzip',
        'Content-Length': zipped.length,
        'Cache-Control': 'no-store',
      })
      res.end(zipped)
    })
    return
  }
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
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

function sendSmtpEmail({ host, port, user, pass, to, subject, text, rejectUnauthorized = true }) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port, rejectUnauthorized }, () => {})
    socket.setTimeout(15000, () => {
      socket.destroy()
      reject(new Error('SMTP timeout'))
    })

    let buf = ''
    let step = 0
    const sendCmd = (line) => socket.write(`${line}\r\n`)

    const bodyLines = [
      `From: Imprints Vault <${user}>`,
      `To: <${to}>`,
      `Subject: ${subject}`,
      `MIME-Version: 1.0`,
      `Content-Type: text/plain; charset=UTF-8`,
      ``,
      text.replace(/^\./gm, '..'),
      `.`,
    ].join('\r\n')

    const onLine = (fullMsg) => {
      const code = Number(fullMsg.slice(0, 3))
      if (code >= 400) {
        socket.destroy()
        reject(new Error(`SMTP error ${code}: ${fullMsg.trim()}`))
        return
      }
      if (step === 0 && code === 220) {
        step = 1
        sendCmd('EHLO imprints.local')
      } else if (step === 1 && code === 250) {
        step = 2
        sendCmd('AUTH LOGIN')
      } else if (step === 2 && code === 334) {
        step = 3
        sendCmd(Buffer.from(user).toString('base64'))
      } else if (step === 3 && code === 334) {
        step = 4
        sendCmd(Buffer.from(pass).toString('base64'))
      } else if (step === 4 && code === 235) {
        step = 5
        sendCmd(`MAIL FROM:<${user}>`)
      } else if (step === 5 && code === 250) {
        step = 6
        sendCmd(`RCPT TO:<${to}>`)
      } else if (step === 6 && (code === 250 || code === 251)) {
        step = 7
        sendCmd('DATA')
      } else if (step === 7 && code === 354) {
        step = 8
        socket.write(`${bodyLines}\r\n`)
      } else if (step === 8 && code === 250) {
        step = 9
        sendCmd('QUIT')
        socket.end()
        resolve(true)
      }
    }

    let multiLine = ''
    socket.on('data', (chunk) => {
      buf += chunk.toString('utf8')
      let idx
      while ((idx = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, idx + 1)
        buf = buf.slice(idx + 1)
        multiLine += line
        if (line.length >= 4 && line[3] === ' ') {
          const completed = multiLine
          multiLine = ''
          onLine(completed)
        }
      }
    })
    socket.on('error', reject)
  })
}

async function notifyOwnerByEmail(entry) {
  const subject = `[Imprints] Vault Access Request from ${entry.name}`
  const text = [
    `New Imprints Private Space Access Request`,
    ``,
    `Name: ${entry.name}`,
    `Preferred Username: ${entry.desiredUsername || '(not specified)'}`,
    `Contact: ${entry.contact}`,
    `Submitted: ${entry.createdAt}`,
    ``,
    `Message:`,
    entry.reason || '(no message provided)',
    ``,
    `---`,
    `To approve on kaushals-mini-server:`,
    `DATA_DIR=${DATA_DIR} node ${DATA_DIR}/imprints-vault-server.mjs --add-user "${entry.desiredUsername || 'friend'}" "TEMP_PASSWORD"`,
  ].join('\n')

  if (RESEND_API_KEY && NOTIFY_EMAIL) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.RESEND_FROM || 'Imprints Vault <onboarding@resend.dev>',
          to: [NOTIFY_EMAIL],
          subject,
          text,
        }),
      })
      if (res.ok) return true
    } catch {
      // fall through
    }
  }

  if (SMTP_USER && SMTP_PASS && NOTIFY_EMAIL) {
    try {
      await sendSmtpEmail({
        host: SMTP_HOST,
        port: SMTP_PORT,
        user: SMTP_USER,
        pass: SMTP_PASS,
        to: NOTIFY_EMAIL,
        subject,
        text,
      })
      return true
    } catch (err) {
      console.warn('[imprints-vault] SMTP email failed:', err?.message)
    }
  }
  return false
}

async function notifyGitHubIssue(entry) {
  if (!GITHUB_NOTIFY_TOKEN) return false
  try {
    const title = `[Access Request] ${entry.name}${entry.desiredUsername ? ` (@${entry.desiredUsername})` : ''}`
    const body = [
      `### New Imprints Vault Access Request`,
      ``,
      `- **Name**: ${entry.name}`,
      `- **Contact**: ${entry.contact}`,
      `- **Requested Space / Username**: \`${entry.desiredUsername || 'not specified'}\``,
      `- **Submitted**: ${entry.createdAt}`,
      ``,
      `#### Purpose / Note`,
      entry.reason || '_No message provided_',
      ``,
      `---`,
      `To approve on \`kaushals-mini-server\`:`,
      `\`\`\`bash`,
      `node /data/imprints-vault/imprints-vault-server.mjs --add-user "${entry.desiredUsername || 'friend'}" "TEMP_PASSWORD"`,
      `\`\`\``,
    ].join('\n')

    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/issues`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${GITHUB_NOTIFY_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'imprints-vault-server',
      },
      body: JSON.stringify({ title, body, labels: ['access-request'] }),
    })
    return res.ok
  } catch {
    return false
  }
}

// --- CLI Management Commands ---
if (process.argv.includes('--set-password')) {
  const idx = process.argv.indexOf('--set-password')
  const pw = (process.argv[idx + 1] || '').trim()
  if (pw.length < 4) {
    console.error('Usage: node imprints-vault-server.mjs --set-password "<4+ char password>"')
    process.exit(1)
  }
  await ensureSpace('owner')
  const rec = hashPasswordScrypt(pw)
  await fsp.writeFile(PASSWORD_FILE, JSON.stringify(rec, null, 2), { mode: 0o600 })
  console.log(`Owner password updated securely in ${PASSWORD_FILE}`)
  process.exit(0)
}

if (process.argv.includes('--add-user')) {
  const idx = process.argv.indexOf('--add-user')
  const uname = safeUsername(process.argv[idx + 1])
  const pw = (process.argv[idx + 2] || '').trim()
  if (!uname || pw.length < 4) {
    console.error('Usage: node imprints-vault-server.mjs --add-user "<username>" "<4+ char password>"')
    process.exit(1)
  }
  const users = await readUsers()
  const rec = hashPasswordScrypt(pw)
  users[uname] = { ...rec, createdAt: users[uname]?.createdAt || new Date().toISOString() }
  await writeUsers(users)
  await ensureSpace(`user:${uname}`)
  console.log(`Provisioned isolated vault space for user "${uname}"`)
  process.exit(0)
}

if (process.argv.includes('--remove-user')) {
  const idx = process.argv.indexOf('--remove-user')
  const uname = safeUsername(process.argv[idx + 1])
  const users = await readUsers()
  delete users[uname]
  await writeUsers(users)
  console.log(`Revoked access for user "${uname}" (stored files kept until manually removed)`)
  process.exit(0)
}

if (process.argv.includes('--list-requests')) {
  const reqs = await readAccessRequests()
  console.log(JSON.stringify(reqs, null, 2))
  process.exit(0)
}

// --- HTTP Server ---
const server = http.createServer(async (req, res) => {
  applyCors(req, res)

  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
  const pathname = parsedUrl.pathname

  if (pathname.startsWith('/api/') && req.headers.origin && !isOriginAllowed(req.headers.origin)) {
    sendJson(res, 403, { error: 'Forbidden: origin not allowed' })
    return
  }

  try {
    if (req.method === 'GET' && pathname === '/health') {
      sendJson(res, 200, { ok: true })
      return
    }

    if (req.method === 'POST' && pathname === '/api/access-requests') {
      const ip = getClientIp(req)
      if (!checkRateLimit(reqRateMap, ip, MAX_ACCESS_REQS, ACCESS_REQ_WINDOW_MS)) {
        sendJson(res, 429, { error: 'Too many access requests. Please wait a few minutes.' })
        return
      }
      const body = await readJsonBody(req)
      const name = String(body?.name || '').trim().slice(0, 80)
      const contact = String(body?.contact || '').trim().slice(0, 120)
      const desiredUsername = safeUsername(body?.desiredUsername || name)
      const reason = String(body?.reason || '').trim().slice(0, 500)
      if (!name || !contact) {
        sendJson(res, 400, { error: 'Name and email/contact handle are required.' })
        return
      }
      bumpRateLimit(reqRateMap, ip, ACCESS_REQ_WINDOW_MS)
      const entry = {
        id: `req_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
        name,
        contact,
        desiredUsername,
        reason,
        createdAt: new Date().toISOString(),
      }
      const list = await readAccessRequests()
      list.unshift(entry)
      await fsp.writeFile(ACCESS_REQUESTS_FILE, JSON.stringify(list.slice(0, 200), null, 2), { mode: 0o600 })
      const [emailedOwner, notifiedViaGitHub] = await Promise.all([
        notifyOwnerByEmail(entry),
        notifyGitHubIssue(entry),
      ])
      sendJson(res, 200, { ok: true, id: entry.id, emailedOwner, notifiedViaGitHub })
      return
    }

    if (req.method === 'POST' && pathname === '/api/unlock') {
      const ip = getClientIp(req)
      if (!checkRateLimit(unlockAttempts, ip, MAX_UNLOCK_FAILS, UNLOCK_WINDOW_MS)) {
        sendJson(res, 429, { error: 'Too many failed attempts. Try again in a minute.' })
        return
      }
      const body = await readJsonBody(req)
      const rawUser = String(body?.username || '').trim().toLowerCase()
      const supplied = String(body?.password || '').trim()
      if (!rawUser || !supplied) {
        sendJson(res, 400, { error: 'Username and password are required' })
        return
      }

      const includeMemories = Boolean(body?.includeMemories)

      // Owner login (kaushal or kaushalboii)
      if (OWNER_USERNAMES.has(rawUser)) {
        const matchesPassword = passwordRecord && (await verifyPasswordScryptAsync(supplied, passwordRecord))
        if (!matchesPassword) {
          bumpRateLimit(unlockAttempts, ip, UNLOCK_WINDOW_MS)
          sendJson(res, 401, {
            error: passwordRecord
              ? 'Invalid username or password'
              : 'Vault password not set on server yet',
          })
          return
        }
        unlockAttempts.delete(ip)
        const sess = createSession('owner')
        const memories = includeMemories ? await readDb('owner') : undefined
        sendJson(
          res,
          200,
          { ok: true, sub: rawUser, token: sess.token, mediaKey: sess.mediaKey, memories },
          req,
        )
        return
      }

      // Approved user space login
      const cleanUser = safeUsername(rawUser)
      const users = await readUsers()
      const userRec = users[cleanUser]
      if (!userRec || !(await verifyPasswordScryptAsync(supplied, userRec))) {
        bumpRateLimit(unlockAttempts, ip, UNLOCK_WINDOW_MS)
        sendJson(res, 401, { error: 'Invalid username or password' })
        return
      }
      unlockAttempts.delete(ip)
      const sub = `user:${cleanUser}`
      await ensureSpace(sub)
      const sess = createSession(sub)
      const memories = includeMemories ? await readDb(sub) : undefined
      sendJson(res, 200, { ok: true, sub, token: sess.token, mediaKey: sess.mediaKey, memories }, req)
      return
    }

    if (req.method === 'POST' && pathname === '/api/logout') {
      const header = req.headers.authorization || ''
      if (header.startsWith('Bearer ')) {
        const parsed = parseSessionToken(header.slice(7).trim())
        if (parsed?.jti) {
          revokedJtis.add(parsed.jti)
          sessionMediaKeys.delete(parsed.jti)
        }
      }
      sendJson(res, 200, { ok: true })
      return
    }

    const session = getAuthSession(req)
    if (!session) {
      sendJson(res, 401, { error: 'Unauthorized: invalid or expired session' })
      return
    }
    const sub = session.sub

    if (req.method === 'GET' && pathname === '/api/memories') {
      const memories = await readDb(sub)
      sendJson(res, 200, { memories, space: sub }, req)
      return
    }

    if (req.method === 'GET' && pathname.startsWith('/api/media/')) {
      const rawName = decodeURIComponent(pathname.slice('/api/media/'.length))
      const fileName = path.basename(rawName)
      if (!/^[a-zA-Z0-9._-]+$/.test(fileName)) {
        sendJson(res, 400, { error: 'Invalid media filename' })
        return
      }
      const { imagesDir } = getSpacePaths(sub)
      const fullPath = path.join(imagesDir, fileName)
      if (!fs.existsSync(fullPath)) {
        sendJson(res, 404, { error: 'Media not found' })
        return
      }
      const mediaKey = sessionMediaKeys.get(session.jti)
      if (!mediaKey) {
        sendJson(res, 401, { error: 'Unauthorized: missing session media key' })
        return
      }
      const plain = await fsp.readFile(fullPath)
      const encrypted = encryptSessionMedia(plain, mediaKey)
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': encrypted.length,
        'Cache-Control': 'no-store, no-cache, must-revalidate, private',
        Pragma: 'no-cache',
      })
      res.end(encrypted)
      return
    }

    if (req.method === 'POST' && pathname === '/api/memories') {
      const body = await readJsonBody(req)
      const incoming = Array.isArray(body?.memories) ? body.memories : []
      if (!incoming.length) {
        sendJson(res, 400, { error: 'Missing memories array' })
        return
      }

      const existing = await readDb(sub)
      const byId = new Map(existing.map((m) => [m.id, m]))

      for (const raw of incoming) {
        const id = safeId(raw?.id)
        if (!id) continue
        const prev = byId.get(id)

        let imageFile = prev?.imageFile || null
        let thumbFile = prev?.thumbFile || null

        if (typeof raw.url === 'string' && raw.url.startsWith('data:image/')) {
          imageFile = await saveDataUrlToDisk(sub, raw.url, id)
        }
        if (typeof raw.thumbUrl === 'string' && raw.thumbUrl.startsWith('data:image/')) {
          if (raw.thumbUrl === raw.url && imageFile) {
            thumbFile = imageFile
          } else {
            thumbFile = await saveDataUrlToDisk(sub, raw.thumbUrl, `${id}_thumb`)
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

      const updated = await writeDb(sub, Array.from(byId.values()))
      sendJson(res, 200, { memories: updated })
      return
    }

    if (req.method === 'PATCH' && pathname.startsWith('/api/memories/')) {
      const id = safeId(decodeURIComponent(pathname.slice('/api/memories/'.length)))
      const patch = await readJsonBody(req)
      const existing = await readDb(sub)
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
      const updated = await writeDb(sub, existing)
      sendJson(res, 200, { memories: updated })
      return
    }

    if (req.method === 'DELETE' && pathname === '/api/samples') {
      const existing = await readDb(sub)
      const kept = []
      for (const item of existing) {
        if (item.isSample) {
          await removeFilesForMemory(sub, item)
        } else {
          kept.push(item)
        }
      }
      const updated = await writeDb(sub, kept)
      sendJson(res, 200, { memories: updated })
      return
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/memories/')) {
      const id = safeId(decodeURIComponent(pathname.slice('/api/memories/'.length)))
      const existing = await readDb(sub)
      const target = existing.find((m) => m.id === id)
      if (!target) {
        sendJson(res, 404, { error: 'Memory not found' })
        return
      }
      await removeFilesForMemory(sub, target)
      const updated = await writeDb(sub, existing.filter((m) => m.id !== id))
      sendJson(res, 200, { memories: updated })
      return
    }

    sendJson(res, 404, { error: 'Not found' })
  } catch (err) {
    console.error('[imprints-vault] error:', err)
    sendJson(res, 500, { error: err?.message || 'Internal server error' })
  }
})

server.keepAliveTimeout = 65000
server.headersTimeout = 66000

ensureStorage()
  .then(() => {
    server.listen(PORT, HOST, () => {
      console.log(`Imprints Vault Server listening on http://${HOST}:${PORT}`)
      console.log(`Persistent storage dir: ${DATA_DIR}`)
      console.log(`Password auth configured: ${passwordRecord ? 'yes' : 'no'}`)
      console.log(`Email auto-notify configured: ${Boolean((SMTP_USER && SMTP_PASS) || RESEND_API_KEY) ? 'yes' : 'no'}`)
      console.log(`GitHub auto-notify configured: ${GITHUB_NOTIFY_TOKEN ? 'yes' : 'no'}`)
    })
  })
  .catch((err) => {
    console.error('Failed to initialize storage:', err)
    process.exit(1)
  })
