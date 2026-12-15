#!/usr/bin/env node
// 定期スポーツ活動：Cloudflare側の初期設定（D1作成 → テーブル作成 → Pagesへ接続 → 初期パスワード登録）
//
// 使い方（GitHub Actions の sports-setup.yml から実行する。協会アカウントのSecretsを使うため、ローカルのwranglerログインは使わない）
//   node scripts/sports-cf-setup.mjs preflight   … 確認だけ（何も変更しない）
//   node scripts/sports-cf-setup.mjs provision   … 設定する（何度実行しても安全）
//
// 必要な環境変数: CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID
// 任意: EXPECTED_ACCOUNT_ID（一致しなければ中止）/ EXPECTED_DOMAIN / SPORTS_ADMIN_INITIAL_PASSWORD / PAGES_PROJECT / D1_NAME / CF_API_BASE
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const mode = process.argv[2]
const BASE = process.env.CF_API_BASE || 'https://api.cloudflare.com/client/v4'
const TOKEN = process.env.CLOUDFLARE_API_TOKEN
const ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID
const EXPECTED_ACCOUNT = process.env.EXPECTED_ACCOUNT_ID
const EXPECTED_DOMAIN = process.env.EXPECTED_DOMAIN
const PROJECT = process.env.PAGES_PROJECT || 'amami-pickleball-preview'
const DB_NAME = process.env.D1_NAME || 'amami-sports'
const BINDING = 'DB'
const PW_VAR = 'SPORTS_ADMIN_PASSWORD'
const MIGRATIONS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../migrations/sports')

const log = (...a) => console.log(...a)
function die(msg) {
  console.error(`::error::${msg}`)
  process.exit(1)
}

async function cf(method, apiPath, body) {
  const res = await fetch(`${BASE}${apiPath}`, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  let json = null
  try { json = await res.json() } catch { /* noop */ }
  if (!res.ok || !json || json.success === false) {
    const errs = (json?.errors ?? []).map(e => `${e.code}: ${e.message}`).join(' / ')
    throw new Error(`Cloudflare API ${method} ${apiPath.replace(ACCOUNT, '<account>')} が失敗しました (HTTP ${res.status}) ${errs}`)
  }
  return json.result
}

const projectPath = `/accounts/${ACCOUNT}/pages/projects/${PROJECT}`

function describeEnv(cfg, env) {
  const vars = cfg?.[env]?.env_vars ?? {}
  return Object.entries(vars).map(([k, v]) => `${k}(${v?.type ?? '?'})`).sort().join(', ') || '(なし)'
}

async function main() {
  if (!['preflight', 'provision'].includes(mode)) die('使い方: sports-cf-setup.mjs preflight|provision')
  if (!TOKEN || !ACCOUNT) die('CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID が設定されていません。')
  if (EXPECTED_ACCOUNT && ACCOUNT !== EXPECTED_ACCOUNT) die('Cloudflare のアカウントIDが想定（協会アカウント）と違うため、何もせず中止しました。')
  log(`モード: ${mode} ／ アカウントID一致: ${EXPECTED_ACCOUNT ? 'OK' : '(未検査)'}`)

  // 1) 対象のPagesプロジェクトが、このアカウントにあることを確認
  let project = await cf('GET', projectPath)
  const domains = project.domains ?? []
  log(`Pagesプロジェクト: ${project.name} ／ 本番ブランチ: ${project.production_branch} ／ ドメイン: ${domains.join(', ')}`)
  if (EXPECTED_DOMAIN && !domains.includes(EXPECTED_DOMAIN)) die(`このプロジェクトに ${EXPECTED_DOMAIN} が見つかりません。別のアカウント/プロジェクトの可能性があるため中止しました。`)
  const cfg0 = project.deployment_configs ?? {}
  log(`既存のD1接続(本番): ${Object.keys(cfg0.production?.d1_databases ?? {}).join(', ') || '(なし)'}`)
  log(`既存の環境変数(本番): ${describeEnv(cfg0, 'production')}`)
  log(`既存の環境変数(プレビュー): ${describeEnv(cfg0, 'preview')}`)

  // 2) D1の権限確認＆既存確認
  const found = (await cf('GET', `/accounts/${ACCOUNT}/d1/database?name=${encodeURIComponent(DB_NAME)}`)).find(d => d.name === DB_NAME)
  log(`D1データベース ${DB_NAME}: ${found ? `あり (${found.uuid.slice(0, 8)}…)` : 'まだありません'}`)
  if (mode === 'preflight') {
    log('確認のみ完了（変更はしていません）。D1のAPI権限もOKです。')
    return
  }

  // 何かを変更する前に、必要なものが揃っているか確認（途中で止まって中途半端にならないように）
  if (!cfg0.production?.env_vars?.[PW_VAR] && !process.env.SPORTS_ADMIN_INITIAL_PASSWORD) {
    die(`${PW_VAR} が未登録で、初期パスワード(SPORTS_ADMIN_INITIAL_PASSWORD)も渡されていません。何も変更せず中止しました。`)
  }
  for (const env of ['production', 'preview']) {
    const ex = cfg0[env]?.d1_databases?.[BINDING]
    if (ex && found && ex.id !== found.uuid) die(`${env} に別のD1が「${BINDING}」として既に接続されています。何も変更せず中止しました。`)
    if (ex && !found) die(`${env} に「${BINDING}」が既に接続されていますが、${DB_NAME} は存在しません。何も変更せず中止しました。`)
  }

  // 3) D1を作成（無ければ）
  let db = found
  if (!db) {
    db = await cf('POST', `/accounts/${ACCOUNT}/d1/database`, { name: DB_NAME, primary_location_hint: 'apac' })
    log(`D1データベースを作成しました: ${db.name} (${db.uuid.slice(0, 8)}…)`)
  }
  const query = async (sql, params = []) => (await cf('POST', `/accounts/${ACCOUNT}/d1/database/${db.uuid}/query`, { sql, params }))

  // 4) マイグレーション（適用済みは飛ばす）
  await query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime(\'now\')))')
  const applied = new Set(((await query('SELECT name FROM schema_migrations'))[0]?.results ?? []).map(r => r.name))
  for (const file of fs.readdirSync(MIGRATIONS).filter(f => f.endsWith('.sql')).sort()) {
    if (applied.has(file)) { log(`マイグレーション ${file}: 適用済み`); continue }
    await query(fs.readFileSync(path.join(MIGRATIONS, file), 'utf8'))
    await query('INSERT OR IGNORE INTO schema_migrations (name) VALUES (?)', [file])
    log(`マイグレーション ${file}: 適用しました`)
  }
  const tables = ((await query("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'sports_%' ORDER BY name"))[0]?.results ?? []).map(r => r.name)
  if (tables.length < 8) die(`テーブルが揃っていません: ${tables.join(', ')}`)
  log(`テーブル(${tables.length}): ${tables.join(', ')}`)

  // 5) Pagesプロジェクトへ D1 を「DB」として接続（他の設定は触らない）
  project = await cf('GET', projectPath)
  const before = project.deployment_configs ?? {}
  const patch = { deployment_configs: {} }
  for (const env of ['production', 'preview']) {
    const existing = before[env]?.d1_databases ?? {}
    if (existing[BINDING] && existing[BINDING].id !== db.uuid) die(`${env} に別のD1が「${BINDING}」として既に接続されています。上書きしないよう中止しました。`)
    patch.deployment_configs[env] = { d1_databases: { ...existing, [BINDING]: { id: db.uuid } } }
  }
  await cf('PATCH', projectPath, patch)

  // 6) 初期パスワード（サーバー側の環境変数＝シークレット。無ければ登録。既にあれば触らない）
  if (before.production?.env_vars?.[PW_VAR]) {
    log(`${PW_VAR}: 既に登録済み（変更しません）`)
  } else {
    const pw = process.env.SPORTS_ADMIN_INITIAL_PASSWORD
    if (!pw) die(`${PW_VAR} が未登録で、初期パスワード(SPORTS_ADMIN_INITIAL_PASSWORD)も渡されていません。`)
    await cf('PATCH', projectPath, { deployment_configs: { production: { env_vars: { [PW_VAR]: { type: 'secret_text', value: pw } } } } })
    log(`${PW_VAR}: シークレットとして登録しました`)
  }

  // 7) 事後検証: 接続できている／既存の環境変数が1つも消えていない
  const after = (await cf('GET', projectPath)).deployment_configs ?? {}
  for (const env of ['production', 'preview']) {
    if (after[env]?.d1_databases?.[BINDING]?.id !== db.uuid) die(`${env} へのD1接続を確認できませんでした。`)
    for (const k of Object.keys(before[env]?.env_vars ?? {})) {
      if (!after[env]?.env_vars?.[k]) die(`環境変数 ${k}(${env}) が消えています。すぐにCloudflareの設定を確認してください。`)
    }
  }
  if (after.production?.env_vars?.[PW_VAR]?.type !== 'secret_text') die(`${PW_VAR} がシークレットとして確認できませんでした。`)
  log(`完了。D1接続(本番/プレビュー): OK ／ 環境変数(本番): ${describeEnv(after, 'production')}`)
  log('※ 接続・シークレットは「次のデプロイ」から有効になります。')
}

main().catch(e => die(e.message))
