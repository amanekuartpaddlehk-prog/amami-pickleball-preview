// scripts/sports-cf-setup.mjs を「偽のCloudflare API」に対して実行して検証する（実アカウントには一切触れない）
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { execFile } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../scripts/sports-cf-setup.mjs')
const ACC = 'a'.repeat(32)
const clone = o => JSON.parse(JSON.stringify(o))

function startFake({ dropEnvOnPatch = false, existingDb = null, existingBinding = null, existingPw = false } = {}) {
  const state = {
    requests: [], writes: [], dbs: [], sql: new Map(), patches: [],
    project: {
      name: 'amami-pickleball-preview', production_branch: 'main', domains: ['amami-pickleball-preview.pages.dev', 'artpaddle.achieve8.jp'],
      deployment_configs: {
        production: { env_vars: { GITHUB_PAT: { type: 'secret_text' }, MICROCMS_X: { type: 'plain_text', value: 'x' }, ...(existingPw ? { SPORTS_ADMIN_PASSWORD: { type: 'secret_text' } } : {}) }, d1_databases: {} },
        preview: { env_vars: { MICROCMS_X: { type: 'plain_text', value: 'x' } }, d1_databases: {} },
      },
    },
  }
  if (existingDb) { state.dbs.push({ uuid: existingDb, name: 'amami-sports' }); state.sql.set(existingDb, new DatabaseSync(':memory:')) }
  if (existingBinding) { state.project.deployment_configs.production.d1_databases.DB = { id: existingBinding } }
  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', c => (body += c))
    req.on('end', () => {
      const url = new URL(req.url, 'http://x')
      state.requests.push(`${req.method} ${url.pathname}`)
      const send = (status, result, ok = true) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ success: ok, errors: ok ? [] : [{ code: 10000, message: 'Authentication error' }], result })) }
      if (req.headers.authorization !== 'Bearer test-token') return send(403, null, false)
      const j = body ? JSON.parse(body) : null
      const projectPath = `/accounts/${ACC}/pages/projects/amami-pickleball-preview`
      if (url.pathname === projectPath && req.method === 'GET') return send(200, clone(state.project))
      if (url.pathname === projectPath && req.method === 'PATCH') {
        state.writes.push('patch'); state.patches.push(j)
        for (const [env, v] of Object.entries(j.deployment_configs)) {
          const cur = state.project.deployment_configs[env]
          if (v.d1_databases) cur.d1_databases = { ...cur.d1_databases, ...v.d1_databases }
          if (v.env_vars) {
            if (dropEnvOnPatch) cur.env_vars = {} // 不具合のシミュレーション
            for (const [k, val] of Object.entries(v.env_vars)) cur.env_vars[k] = val.type === 'secret_text' ? { type: 'secret_text' } : val
          }
        }
        return send(200, clone(state.project))
      }
      if (url.pathname === `/accounts/${ACC}/d1/database` && req.method === 'GET') return send(200, state.dbs.filter(d => d.name === url.searchParams.get('name')))
      if (url.pathname === `/accounts/${ACC}/d1/database` && req.method === 'POST') {
        state.writes.push('create-db')
        const db = { uuid: crypto.randomUUID(), name: j.name }
        state.dbs.push(db); state.sql.set(db.uuid, new DatabaseSync(':memory:'))
        return send(200, db)
      }
      const m = url.pathname.match(new RegExp(`^/accounts/${ACC}/d1/database/([^/]+)/query$`))
      if (m && req.method === 'POST') {
        const db = state.sql.get(m[1])
        if (!db) return send(404, null, false)
        try {
          if (/^\s*select/i.test(j.sql)) return send(200, [{ results: db.prepare(j.sql).all(...j.params).map(r => ({ ...r })), success: true }])
          state.writes.push('sql')
          if (j.params.length) db.prepare(j.sql).run(...j.params); else db.exec(j.sql)
          return send(200, [{ results: [], success: true }])
        } catch (e) { return send(400, null, false) }
      }
      send(404, null, false)
    })
  })
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ server, state, base: `http://127.0.0.1:${server.address().port}` })))
}

function run(mode, base, env = {}) {
  return new Promise(resolve => {
    execFile('node', [SCRIPT, mode], {
      env: { PATH: process.env.PATH, CF_API_BASE: base, CLOUDFLARE_API_TOKEN: 'test-token', CLOUDFLARE_ACCOUNT_ID: ACC, EXPECTED_ACCOUNT_ID: ACC, EXPECTED_DOMAIN: 'artpaddle.achieve8.jp', SPORTS_ADMIN_INITIAL_PASSWORD: 'initial-from-secret', ...env },
    }, (err, stdout, stderr) => resolve({ code: err ? err.code : 0, out: stdout + stderr }))
  })
}

test('preflight: 何も変更しない（DB作成・PATCH・SQLなし）', async () => {
  const { server, state, base } = await startFake()
  const r = await run('preflight', base)
  server.close()
  assert.equal(r.code, 0, r.out)
  assert.deepEqual(state.writes, [])
  assert.match(r.out, /確認のみ完了/)
  assert.ok(!r.out.includes('test-token') && !r.out.includes('initial-from-secret'), 'ログに秘密値を出さない')
})

test('provision: DB作成→全テーブル作成→本番/プレビューへ接続→パスワードをシークレット登録。既存の環境変数は保たれる', async () => {
  const { server, state, base } = await startFake()
  const r = await run('provision', base)
  server.close()
  assert.equal(r.code, 0, r.out)
  assert.equal(state.dbs.length, 1)
  const db = state.sql.get(state.dbs[0].uuid)
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'sports_%'").all().map(x => x.name)
  assert.ok(tables.length >= 8, tables.join(','))
  assert.equal(db.prepare('SELECT COUNT(*) n FROM schema_migrations').get().n, 1)
  const cfg = state.project.deployment_configs
  assert.equal(cfg.production.d1_databases.DB.id, state.dbs[0].uuid)
  assert.equal(cfg.preview.d1_databases.DB.id, state.dbs[0].uuid)
  assert.equal(cfg.production.env_vars.SPORTS_ADMIN_PASSWORD.type, 'secret_text')
  assert.ok(cfg.production.env_vars.GITHUB_PAT && cfg.production.env_vars.MICROCMS_X, '既存の環境変数が残っている')
  assert.ok(!JSON.stringify(state.patches).includes('GITHUB_PAT'), '既存の変数には触れていない')
  assert.ok(!r.out.includes('initial-from-secret') && !r.out.includes('test-token'), 'ログに秘密値を出さない')
})

test('provision を再実行しても安全（DBを増やさない・パスワードを上書きしない）', async () => {
  const { server, state, base } = await startFake()
  await run('provision', base)
  const patchesAfterFirst = state.patches.length
  const r = await run('provision', base, { SPORTS_ADMIN_INITIAL_PASSWORD: 'DIFFERENT-VALUE' })
  server.close()
  assert.equal(r.code, 0, r.out)
  assert.equal(state.dbs.length, 1)
  assert.equal(state.patches.slice(patchesAfterFirst).filter(p => p.deployment_configs.production.env_vars).length, 0, '2回目はパスワードを上書きしない')
  assert.match(r.out, /既に登録済み/)
  assert.match(r.out, /適用済み/)
})

test('アカウントIDが違うと、APIを1回も呼ばずに中止', async () => {
  const { server, state, base } = await startFake()
  const r = await run('provision', base, { EXPECTED_ACCOUNT_ID: 'b'.repeat(32) })
  server.close()
  assert.notEqual(r.code, 0)
  assert.equal(state.requests.length, 0)
  assert.match(r.out, /アカウントID/)
})

test('想定ドメインが無いプロジェクトなら、何も変更せず中止', async () => {
  const { server, state, base } = await startFake()
  const r = await run('provision', base, { EXPECTED_DOMAIN: 'other.example.com' })
  server.close()
  assert.notEqual(r.code, 0)
  assert.deepEqual(state.writes, [])
})

test('初期パスワードが渡されていない場合は、何も変更せず中止', async () => {
  const { server, state, base } = await startFake()
  const r = await run('provision', base, { SPORTS_ADMIN_INITIAL_PASSWORD: '' })
  server.close()
  assert.notEqual(r.code, 0)
  assert.deepEqual(state.writes, [], '途中まで作ってしまわない')
})

test('別のD1がすでに「DB」として接続されている場合は上書きせず中止', async () => {
  const { server, state, base } = await startFake({ existingDb: 'd'.repeat(32), existingBinding: 'e'.repeat(32) })
  const r = await run('provision', base)
  server.close()
  assert.notEqual(r.code, 0)
  assert.deepEqual(state.writes, [])
})

test('パスワードが登録済みなら、初期パスワードが無くても実行できる（触らない）', async () => {
  const { server, state, base } = await startFake({ existingPw: true })
  const r = await run('provision', base, { SPORTS_ADMIN_INITIAL_PASSWORD: '' })
  server.close()
  assert.equal(r.code, 0, r.out)
  assert.equal(state.patches.filter(p => p.deployment_configs.production.env_vars).length, 0)
})

test('更新で既存の環境変数が消える異常を検知したら、失敗として知らせる', async () => {
  const { server, base } = await startFake({ dropEnvOnPatch: true })
  const r = await run('provision', base)
  server.close()
  assert.notEqual(r.code, 0)
  assert.match(r.out, /消えています/)
})

test('APIトークンが無効なら、分かる形で失敗する', async () => {
  const { server, base } = await startFake()
  const r = await run('preflight', base, { CLOUDFLARE_API_TOKEN: 'bad-token' })
  server.close()
  assert.notEqual(r.code, 0)
  assert.match(r.out, /Cloudflare API/)
  assert.ok(!r.out.includes('bad-token'))
})
