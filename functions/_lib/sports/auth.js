// 管理者認証：パスワード照合・セッション・ログイン試行制限・CSRF
import {
  fail, getDb, ipHash, sha256Hex, randomHex, constEq, verifyPasswordHash, hashPassword, nowIso,
} from './util.js'

export const COOKIE_NAME = 'sports_admin'
const IDLE_MS = 12 * 60 * 60 * 1000 // 最終操作から12時間
const ABSOLUTE_MS = 3 * 24 * 60 * 60 * 1000 // ログインから最大3日
const IP_FAIL_LIMIT = 5 // 同一IP: 15分に5回失敗でロック
const IP_FAIL_WINDOW = 15 * 60
const GLOBAL_FAIL_LIMIT = 40 // 全体: 1時間に40回失敗で一時ロック
const GLOBAL_FAIL_WINDOW = 60 * 60

export function parseCookies(header) {
  const out = {}
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim()
  }
  return out
}

export function sessionCookie(token, maxAgeSec, secure) {
  return `${COOKIE_NAME}=${token}; Path=/api/sports; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSec}${secure ? '; Secure' : ''}`
}

// パスワードの正: ①画面から変更して保存したハッシュ(D1) → ②環境変数 SPORTS_ADMIN_PASSWORD（初期値） → ③どちらも無ければログイン不可
async function checkPassword(env, db, input) {
  const row = await db.prepare("SELECT value FROM sports_settings WHERE key = 'admin_password_hash'").first()
  if (row) return { ok: await verifyPasswordHash(input, row.value), initial: false }
  if (env.SPORTS_ADMIN_PASSWORD) {
    const a = await sha256Hex(`sports-pw:${input}`)
    const b = await sha256Hex(`sports-pw:${env.SPORTS_ADMIN_PASSWORD}`)
    return { ok: constEq(a, b), initial: true }
  }
  return { ok: false, initial: true }
}

export async function isInitialPassword(db) {
  const row = await db.prepare("SELECT 1 AS x FROM sports_settings WHERE key = 'admin_password_hash'").first()
  return !row
}

export async function login(ctx, password) {
  const { request, env } = ctx
  const db = getDb(ctx)
  if (typeof password !== 'string' || password.length < 1 || password.length > 200) {
    fail(400, 'パスワードを入力してください。', 'invalid')
  }
  const ip = await ipHash(db, request)
  const nowSec = Math.floor(Date.now() / 1000)

  const ipFails = await db
    .prepare('SELECT COUNT(*) AS n FROM sports_login_attempts WHERE ip_hash = ? AND at > ?')
    .bind(ip, nowSec - IP_FAIL_WINDOW).first()
  if (ipFails.n >= IP_FAIL_LIMIT) {
    fail(429, 'ログインの失敗が続いたため、一時的にロックしました。15分ほど待ってからお試しください。', 'locked', { retryAfter: IP_FAIL_WINDOW })
  }
  const allFails = await db
    .prepare('SELECT COUNT(*) AS n FROM sports_login_attempts WHERE at > ?')
    .bind(nowSec - GLOBAL_FAIL_WINDOW).first()
  if (allFails.n >= GLOBAL_FAIL_LIMIT) {
    fail(429, 'ログインの失敗が多発したため、一時的にロックしています。しばらく待ってからお試しください。', 'locked', { retryAfter: GLOBAL_FAIL_WINDOW })
  }

  const result = await checkPassword(env, db, password)
  if (!result.ok) {
    await db.prepare('INSERT INTO sports_login_attempts (ip_hash, at) VALUES (?, ?)').bind(ip, nowSec).run()
    if (Math.random() < 0.05) await db.prepare('DELETE FROM sports_login_attempts WHERE at < ?').bind(nowSec - 2 * GLOBAL_FAIL_WINDOW).run()
    fail(401, 'パスワードが違います。', 'bad_password')
  }
  await db.prepare('DELETE FROM sports_login_attempts WHERE ip_hash = ?').bind(ip).run()

  const token = randomHex(32)
  const now = Date.now()
  await db
    .prepare('INSERT INTO sports_admin_sessions (token_hash, created_at, last_seen_at) VALUES (?, ?, ?)')
    .bind(await sha256Hex(token), now, now).run()
  await db.prepare('DELETE FROM sports_admin_sessions WHERE created_at < ? OR last_seen_at < ?').bind(now - ABSOLUTE_MS, now - IDLE_MS).run()
  return { token, initial: result.initial, maxAgeSec: Math.floor(IDLE_MS / 1000) }
}

export async function getSession(db, request) {
  const token = parseCookies(request.headers.get('Cookie'))[COOKIE_NAME]
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null
  const tokenHash = await sha256Hex(token)
  const row = await db.prepare('SELECT token_hash, created_at, last_seen_at FROM sports_admin_sessions WHERE token_hash = ?').bind(tokenHash).first()
  if (!row) return null
  const now = Date.now()
  if (now - row.last_seen_at > IDLE_MS || now - row.created_at > ABSOLUTE_MS) {
    await db.prepare('DELETE FROM sports_admin_sessions WHERE token_hash = ?').bind(tokenHash).run()
    return null
  }
  if (now - row.last_seen_at > 5 * 60 * 1000) {
    await db.prepare('UPDATE sports_admin_sessions SET last_seen_at = ? WHERE token_hash = ?').bind(now, tokenHash).run()
  }
  return { tokenHash }
}

export async function destroySession(db, request) {
  const token = parseCookies(request.headers.get('Cookie'))[COOKIE_NAME]
  if (token) await db.prepare('DELETE FROM sports_admin_sessions WHERE token_hash = ?').bind(await sha256Hex(token)).run()
}

export async function saveNewPassword(db, session, next) {
  const hash = await hashPassword(next)
  const now = nowIso()
  await db
    .prepare(
      "INSERT INTO sports_settings (key, value, updated_at) VALUES ('admin_password_hash', ?, ?) " +
        'ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
    )
    .bind(hash, now).run()
  // 他の端末のログインを無効化（今の端末だけ残す）
  await db.prepare('DELETE FROM sports_admin_sessions WHERE token_hash <> ?').bind(session.tokenHash).run()
}

export { checkPassword }

// CSRF対策: ブラウザが付ける Origin が自サイトと違う書き込みは拒否
export function assertSameOrigin(request) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return
  const origin = request.headers.get('Origin')
  if (origin && origin !== new URL(request.url).origin) fail(403, '不正なリクエストです。', 'forbidden')
  const site = request.headers.get('Sec-Fetch-Site')
  if (site && !['same-origin', 'none'].includes(site)) fail(403, '不正なリクエストです。', 'forbidden')
}
