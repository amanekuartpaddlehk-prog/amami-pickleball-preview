#!/usr/bin/env node
// Cloudflare Pages の「シークレット（環境変数）」を1つだけ設定する安全なツール。
// いまは WEBHOOK_SECRET（microCMS 更新通知の合言葉）専用。GitHub Actions（webhook-secret.yml）から実行する。
//
//   node scripts/set-pages-secret.mjs check    … 設定されているかだけ確認（何も変更しない）
//   node scripts/set-pages-secret.mjs enable   … 設定する（既存の他の環境変数は、そのまま残す）
//
// 必要な環境変数: CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID / WEBHOOK_SECRET（enable のときだけ）
// 任意: EXPECTED_ACCOUNT_ID（一致しなければ中止）/ PAGES_PROJECT / CF_API_BASE
// 値はログに出さない。
const mode = process.argv[2]
const BASE = process.env.CF_API_BASE || 'https://api.cloudflare.com/client/v4'
const TOKEN = process.env.CLOUDFLARE_API_TOKEN
const ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID
const PROJECT = process.env.PAGES_PROJECT || 'amami-pickleball-preview'
const NAME = 'WEBHOOK_SECRET'

const die = msg => { console.error(`::error::${msg}`); process.exit(1) }

async function cf(method, p, body) {
  const res = await fetch(`${BASE}${p}`, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  let json = null
  try { json = await res.json() } catch { /* noop */ }
  if (!res.ok || !json || json.success === false) die(`Cloudflare API ${method} ${p} が失敗しました (HTTP ${res.status})`)
  return json.result
}

if (!['check', 'enable'].includes(mode)) die('使い方: set-pages-secret.mjs check|enable')
if (!TOKEN || !ACCOUNT) die('CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID がありません')
if (process.env.EXPECTED_ACCOUNT_ID && process.env.EXPECTED_ACCOUNT_ID !== ACCOUNT) die('アカウントIDが想定と違うため、何も変更せず中止しました')

const projectPath = `/accounts/${ACCOUNT}/pages/projects/${PROJECT}`
const before = (await cf('GET', projectPath)).deployment_configs ?? {}
const has = env => Boolean(before[env]?.env_vars?.[NAME])
console.log(`${PROJECT}: ${NAME} 本番=${has('production') ? '設定済み' : '未設定'} / プレビュー=${has('preview') ? '設定済み' : '未設定'}`)
if (mode === 'check') process.exit(0)

const value = process.env[NAME]
if (!value || value.length < 24) die(`${NAME} がない、または短すぎます（24文字以上）`)

await cf('PATCH', projectPath, { deployment_configs: { production: { env_vars: { [NAME]: { type: 'secret_text', value } } } } })

// 既存の環境変数が1つも消えていないことを確認する
const after = (await cf('GET', projectPath)).deployment_configs ?? {}
for (const env of ['production', 'preview']) {
  for (const k of Object.keys(before[env]?.env_vars ?? {})) {
    if (!after[env]?.env_vars?.[k]) die(`環境変数 ${k}(${env}) が消えています。すぐに Cloudflare の設定を確認してください。`)
  }
}
if (after.production?.env_vars?.[NAME]?.type !== 'secret_text') die(`${NAME} がシークレットとして確認できませんでした`)
console.log(`✓ ${NAME} を本番に設定しました（既存の環境変数は、そのまま残っています）。反映には、再デプロイが必要です。`)
