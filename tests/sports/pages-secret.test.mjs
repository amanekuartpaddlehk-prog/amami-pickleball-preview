// 実行: node --test tests/sports/   （Cloudflare API は、テスト用の偽サーバーで再現）
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../scripts/set-pages-secret.mjs')

function fakeCloudflare(initial) {
  const state = { configs: structuredClone(initial), patches: [] }
  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', c => (body += c))
    req.on('end', () => {
      const send = result => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ success: true, result })) }
      if (req.method === 'GET') return send({ deployment_configs: state.configs })
      if (req.method === 'PATCH') {
        const b = JSON.parse(body)
        state.patches.push(b)
        for (const env of Object.keys(b.deployment_configs)) {
          const cur = (state.configs[env] ??= {})
          cur.env_vars = { ...(cur.env_vars ?? {}), ...(b.deployment_configs[env].env_vars ?? {}) }
        }
        return send({})
      }
      res.statusCode = 404; res.end('{}')
    })
  })
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, state, base: `http://127.0.0.1:${server.address().port}` })))
}

// 非同期で実行する（同期だと、同じプロセス内の偽サーバーが応答できず止まってしまう）
const run = (base, mode, extra = {}) => new Promise(resolve => {
  const child = spawn('node', [SCRIPT, mode], {
    env: { PATH: process.env.PATH, CF_API_BASE: base, CLOUDFLARE_API_TOKEN: 'tok', CLOUDFLARE_ACCOUNT_ID: 'acc', ...extra },
  })
  let stdout = '', stderr = ''
  child.stdout.on('data', d => (stdout += d))
  child.stderr.on('data', d => (stderr += d))
  child.on('close', status => resolve({ status, stdout, stderr }))
})

test('check: 何も変更しない／値を表示しない', async () => {
  const { server, state, base } = await fakeCloudflare({ production: { env_vars: { SPORTS_ADMIN_PASSWORD: { type: 'secret_text' } } } })
  try {
    const r = await run(base, 'check')
    assert.equal(r.status, 0)
    assert.match(r.stdout, /本番=未設定/)
    assert.equal(state.patches.length, 0)
  } finally { server.close() }
})

test('enable: 他の環境変数を残したまま設定し、値はログに出さない', async () => {
  const { server, state, base } = await fakeCloudflare({
    production: { env_vars: { SPORTS_ADMIN_PASSWORD: { type: 'secret_text' }, GITHUB_PAT: { type: 'secret_text' } } },
    preview: { env_vars: { X: { type: 'plain_text', value: '1' } } },
  })
  try {
    const SECRET = 'a'.repeat(48)
    const r = await run(base, 'enable', { WEBHOOK_SECRET: SECRET })
    assert.equal(r.status, 0, r.stderr)
    assert.ok(!r.stdout.includes(SECRET) && !r.stderr.includes(SECRET), '値をログに出さない')
    assert.equal(state.configs.production.env_vars.WEBHOOK_SECRET.type, 'secret_text')
    assert.ok(state.configs.production.env_vars.SPORTS_ADMIN_PASSWORD && state.configs.production.env_vars.GITHUB_PAT, '既存は残る')
    assert.ok(state.configs.preview.env_vars.X, 'プレビューの設定も残る')
    assert.equal(state.patches.length, 1)
    assert.deepEqual(Object.keys(state.patches[0].deployment_configs.production.env_vars), ['WEBHOOK_SECRET'], '送るのは1項目だけ')
  } finally { server.close() }
})

test('enable: 短すぎる値・別アカウントは、何も変更せず中止', async () => {
  const { server, state, base } = await fakeCloudflare({ production: { env_vars: {} } })
  try {
    assert.notEqual((await run(base, 'enable', { WEBHOOK_SECRET: 'short' })).status, 0)
    assert.notEqual((await run(base, 'enable', { WEBHOOK_SECRET: 'b'.repeat(40), EXPECTED_ACCOUNT_ID: 'other' })).status, 0)
    assert.equal(state.patches.length, 0)
  } finally { server.close() }
})
