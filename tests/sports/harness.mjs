// テスト用ハーネス: Cloudflare Pages Functions のルーティング/ミドルウェア順序と、D1 互換の DB を再現する
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../functions')
const MIGRATIONS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../migrations/sports')

// ---------- D1 互換 ----------
export function createD1() {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON')
  const norm = row => (row ? { ...row } : null)
  const mk = (sql, params = []) => ({
    sql,
    params,
    bind: (...p) => mk(sql, p.map(v => (v === undefined ? null : v))),
    async first() { return norm(db.prepare(sql).get(...params)) },
    async all() { return { success: true, results: db.prepare(sql).all(...params).map(norm), meta: {} } },
    async run() {
      const r = db.prepare(sql).run(...params)
      return { success: true, results: [], meta: { changes: r.changes, last_row_id: Number(r.lastInsertRowid) } }
    },
  })
  return {
    raw: db,
    prepare: sql => mk(sql),
    exec: sql => db.exec(sql),
    // D1 の batch と同じく、全文を1トランザクションで実行（失敗したら全部ロールバック）
    async batch(stmts) {
      db.exec('BEGIN')
      try {
        const out = []
        for (const s of stmts) out.push(/^\s*select/i.test(s.sql) ? await s.all() : await s.run())
        db.exec('COMMIT')
        return out
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    },
  }
}

export function migratedD1() {
  const d1 = createD1()
  for (const f of fs.readdirSync(MIGRATIONS).filter(n => n.endsWith('.sql')).sort()) d1.exec(fs.readFileSync(path.join(MIGRATIONS, f), 'utf8'))
  return d1
}

// ---------- Pages Functions ルーター ----------
async function scan(dir, base = '') {
  const routes = []
  const middlewares = []
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name)
    if (ent.isDirectory()) {
      if (ent.name === '_lib') continue
      const sub = await scan(full, `${base}/${ent.name}`)
      routes.push(...sub.routes)
      middlewares.push(...sub.middlewares)
    } else if (ent.name.endsWith('.js')) {
      const mod = await import(pathToFileURL(full).href)
      const name = ent.name.slice(0, -3)
      if (name === '_middleware') {
        if (mod.onRequest) middlewares.push({ prefix: base || '/', handler: mod.onRequest })
      } else {
        const pattern = name === 'index' ? base || '/' : `${base}/${name}`
        const handlers = {}
        for (const [k, v] of Object.entries(mod)) {
          if (k === 'onRequest') handlers.ALL = v
          else if (k.startsWith('onRequest')) handlers[k.slice(9).toUpperCase()] = v
        }
        if (Object.keys(handlers).length) routes.push({ pattern, handlers })
      }
    }
  }
  return { routes, middlewares }
}

function match(pattern, pathname) {
  const a = pattern.split('/').filter(Boolean)
  const b = pathname.split('/').filter(Boolean)
  if (a.length !== b.length) return null
  const params = {}
  for (let i = 0; i < a.length; i++) {
    const m = /^\[(.+)\]$/.exec(a[i])
    if (m) params[m[1]] = decodeURIComponent(b[i])
    else if (a[i] !== b[i]) return null
  }
  return params
}

export async function createApp(env) {
  const { routes, middlewares } = await scan(ROOT)
  middlewares.sort((x, y) => x.prefix.length - y.prefix.length)
  return async function fetchApp(request) {
    const url = new URL(request.url)
    let found = null
    for (const r of routes) {
      const params = match(r.pattern, url.pathname)
      if (params) { found = { r, params }; break }
    }
    const chain = middlewares.filter(m => m.prefix === '/' || url.pathname === m.prefix || url.pathname.startsWith(m.prefix + '/'))
    const data = {}
    const run = async i => {
      if (i < chain.length) {
        return chain[i].handler({ request, env, params: found ? found.params : {}, data, waitUntil() {}, next: () => run(i + 1) })
      }
      if (!found) return new Response('STATIC_ASSET_OR_404', { status: 404 })
      const h = found.r.handlers[request.method] || found.r.handlers.ALL
      if (!h) return new Response('Method Not Allowed', { status: 405 })
      return h({ request, env, params: found.params, data, waitUntil() {}, next: async () => new Response('x') })
    }
    return run(0)
  }
}

// ---------- テストクライアント（Cookie保持） ----------
export function createClient(app, { host = 'artpaddle.achieve8.jp', ip = '203.0.113.10' } = {}) {
  const origin = `https://${host}`
  const jar = {}
  async function call(method, pathname, { body, headers = {}, admin = false, raw = false, origin: o = origin } = {}) {
    const h = { Origin: o, 'CF-Connecting-IP': ip, ...headers }
    if (body !== undefined && !raw) h['Content-Type'] = 'application/json'
    if (admin) h['X-Requested-With'] = 'sports-admin'
    const cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ')
    if (cookie) h.Cookie = cookie
    const res = await app(new Request(origin + pathname, { method, headers: h, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) }))
    const set = res.headers.get('Set-Cookie')
    if (set) {
      const [pair] = set.split(';')
      const i = pair.indexOf('=')
      const val = pair.slice(i + 1)
      if (/Max-Age=0/i.test(set) || val === '') delete jar[pair.slice(0, i)]
      else jar[pair.slice(0, i)] = val
    }
    const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(await res.arrayBuffer()) // BOMを落とさず検証できるように
    let json = null
    try { json = JSON.parse(text) } catch {}
    return { status: res.status, json, text, headers: res.headers }
  }
  return {
    jar,
    get: (p, o) => call('GET', p, o),
    post: (p, body, o) => call('POST', p, { body, ...o }),
    patch: (p, body, o) => call('PATCH', p, { body, ...o }),
    del: (p, o) => call('DELETE', p, o),
    clearCookies: () => { for (const k of Object.keys(jar)) delete jar[k] },
  }
}
