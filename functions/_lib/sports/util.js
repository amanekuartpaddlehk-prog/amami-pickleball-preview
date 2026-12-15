// 定期スポーツ活動システム：共通ユーティリティ（サーバー側のみ）

export class HttpError extends Error {
  constructor(status, message, code, extra = {}) {
    super(message)
    this.status = status
    this.code = code
    this.extra = extra
  }
}

export function fail(status, message, code = 'error', extra = {}) {
  throw new HttpError(status, message, code, extra)
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...headers,
    },
  })
}

// すべてのハンドラをこれで包む（想定内エラーは日本語メッセージ、想定外は内容を隠して500）
export function wrap(fn) {
  return async (ctx) => {
    try {
      return await fn(ctx)
    } catch (e) {
      if (e instanceof HttpError) {
        const headers = {}
        if (e.extra.retryAfter) headers['Retry-After'] = String(e.extra.retryAfter)
        return json({ ok: false, error: e.message, code: e.code }, e.status, headers)
      }
      console.error('[sports] unexpected', e && e.stack ? e.stack : e)
      return json({ ok: false, error: 'サーバーでエラーが発生しました。しばらくしてからもう一度お試しください。', code: 'server_error' }, 500)
    }
  }
}

export function getDb(ctx) {
  const db = ctx.env && ctx.env.DB
  if (!db) fail(503, 'データベースが設定されていません。管理者にご連絡ください。', 'no_db')
  return db
}

export async function readJson(request, maxChars = 100000) {
  const text = await request.text()
  if (text.length > maxChars) fail(413, '送信内容が大きすぎます。', 'too_large')
  let value
  try {
    value = JSON.parse(text)
  } catch {
    fail(400, '入力内容を読み取れませんでした。', 'bad_json')
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(400, '入力内容を読み取れませんでした。', 'bad_json')
  }
  return value
}

// ---------- 日時（すべて日本時間で扱う） ----------
const JST_MS = 9 * 60 * 60 * 1000

export function nowIso() {
  return new Date().toISOString()
}

export function jstParts(now = Date.now()) {
  const iso = new Date(now + JST_MS).toISOString()
  return { date: iso.slice(0, 10), time: iso.slice(11, 16), dateTime: iso.slice(0, 16) }
}

export function isValidDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s && s >= '2000-01-01' && s <= '2100-12-31'
}

export function isValidTime(s) {
  return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s)
}

export function isValidDateTime(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(s) && isValidDate(s.slice(0, 10))
}

export function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

// ---------- 入力の検証 ----------
export function cleanText(v, { field, max, required = true, multiline = false }) {
  if (v === null || v === undefined || v === '') {
    if (required) fail(400, `${field}を入力してください。`, 'invalid')
    return ''
  }
  if (typeof v !== 'string') fail(400, `${field}の形式が正しくありません。`, 'invalid')
  let s = v.normalize('NFC')
  if (multiline) {
    s = s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
  } else {
    s = s.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ')
  }
  s = s.trim()
  if (required && !s) fail(400, `${field}を入力してください。`, 'invalid')
  if ([...s].length > max) fail(400, `${field}は${max}文字以内で入力してください。`, 'invalid')
  return s
}

export function toInt(v, { field, min, max, required = true }) {
  if (v === null || v === undefined || v === '') {
    if (required) fail(400, `${field}を入力してください。`, 'invalid')
    return null
  }
  let n = NaN
  if (typeof v === 'number') n = v
  else if (typeof v === 'string' && /^-?\d{1,12}$/.test(v.trim())) n = Number(v.trim())
  if (!Number.isInteger(n) || n < min || n > max) {
    fail(400, `${field}は${min.toLocaleString('ja-JP')}〜${max.toLocaleString('ja-JP')}の整数で入力してください。`, 'invalid')
  }
  return n
}

export function normalizeName(s) {
  return s.normalize('NFKC').replace(/\s+/g, ' ').trim()
}

export function nameKey(s) {
  return normalizeName(s).toLowerCase().replace(/\s/g, '')
}

// ---------- 暗号まわり ----------
const enc = new TextEncoder()

function toHex(buf) {
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
}

export async function sha256Hex(str) {
  return toHex(await crypto.subtle.digest('SHA-256', enc.encode(str)))
}

export function randomHex(bytes = 32) {
  const a = new Uint8Array(bytes)
  crypto.getRandomValues(a)
  return toHex(a)
}

export function constEq(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false
  let r = 0
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return r === 0
}

export async function hmacTokenHex(secret, message) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return toHex(await crypto.subtle.sign('HMAC', key, enc.encode(message)))
}

const PBKDF2_ITER = 10000 // 無料枠のCPU時間(10ms)に収める値。ハッシュ文字列に回数を保存するので後から上げられる

export async function hashPassword(password) {
  const salt = new Uint8Array(16)
  crypto.getRandomValues(salt)
  const bits = await pbkdf2(password, salt, PBKDF2_ITER)
  return `pbkdf2-sha256$${PBKDF2_ITER}$${toHex(salt)}$${toHex(bits)}`
}

export async function verifyPasswordHash(password, stored) {
  const parts = String(stored).split('$')
  if (parts.length !== 4 || parts[0] !== 'pbkdf2-sha256') return false
  const iter = Number(parts[1])
  if (!Number.isInteger(iter) || iter < 1000 || iter > PBKDF2_ITER) return false
  const salt = Uint8Array.from(parts[2].match(/../g) || [], h => parseInt(h, 16))
  return constEq(toHex(await pbkdf2(password, salt, iter)), parts[3])
}

async function pbkdf2(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits'])
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256)
}

export function getIp(request) {
  return request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'local'
}

// ---------- 設定・レート制限・監査ログ ----------
export async function getPepper(db) {
  let row = await db.prepare("SELECT value FROM sports_settings WHERE key = 'pepper'").first()
  if (!row) {
    await db
      .prepare("INSERT OR IGNORE INTO sports_settings (key, value, updated_at) VALUES ('pepper', ?, ?)")
      .bind(randomHex(32), nowIso())
      .run()
    row = await db.prepare("SELECT value FROM sports_settings WHERE key = 'pepper'").first()
  }
  return row.value
}

export async function ipHash(db, request) {
  return (await sha256Hex(`${await getPepper(db)}|${getIp(request)}`)).slice(0, 32)
}

export async function rateLimit(db, key, limit, windowSec) {
  const nowSec = Math.floor(Date.now() / 1000)
  const bucket = Math.floor(nowSec / windowSec)
  await db
    .prepare(
      'INSERT INTO sports_rate_limits (key, bucket, count, expires_at) VALUES (?, ?, 1, ?) ' +
        'ON CONFLICT(key, bucket) DO UPDATE SET count = count + 1'
    )
    .bind(key, bucket, nowSec + windowSec * 2)
    .run()
  const row = await db.prepare('SELECT count FROM sports_rate_limits WHERE key = ? AND bucket = ?').bind(key, bucket).first()
  if (row && row.count > limit) {
    fail(429, '操作が多すぎます。しばらく時間をおいてからお試しください。', 'rate_limited', { retryAfter: windowSec })
  }
  if (Math.random() < 0.02) {
    await db.prepare('DELETE FROM sports_rate_limits WHERE expires_at < ?').bind(nowSec).run()
  }
}

// 直前の UPDATE/INSERT が実際に行を変更したときだけ記録する監査ログ文（batch で使う）
export function auditStmtIfChanged(db, { actor = 'admin', action, entityType, entityId = null, eventId = null, summary, before = null, after = null }) {
  return db
    .prepare(
      'INSERT INTO sports_audit_log (at, actor, action, entity_type, entity_id, event_id, summary, before_json, after_json) ' +
        'SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE changes() > 0'
    )
    .bind(
      nowIso(), actor, action, entityType, entityId, eventId, summary,
      before === null ? null : JSON.stringify(before),
      after === null ? null : JSON.stringify(after)
    )
}

export function auditStmt(db, { actor = 'admin', action, entityType, entityId = null, eventId = null, summary, before = null, after = null }) {
  return db
    .prepare(
      'INSERT INTO sports_audit_log (at, actor, action, entity_type, entity_id, event_id, summary, before_json, after_json) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .bind(
      nowIso(), actor, action, entityType, entityId, eventId, summary,
      before === null ? null : JSON.stringify(before),
      after === null ? null : JSON.stringify(after)
    )
}
