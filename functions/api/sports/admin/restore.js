// バックアップから復元（現在のデータを全て置き換える）。1回の batch(=トランザクション) で行うため、途中で失敗したら何も変わらない。
import { wrap, json, fail, getDb, readJson, nowIso, auditStmt } from '../../../_lib/sports/util.js'
import { BACKUP_COLUMNS, BACKUP_TABLE } from './backup.js'

export const onRequestPost = wrap(async (ctx) => {
  const db = getDb(ctx)
  const body = await readJson(ctx.request, 8000000)
  if (body.confirm !== 'RESTORE') fail(400, '確認の入力（RESTORE）が必要です。', 'invalid')
  const b = body.backup
  if (!b || b.format !== 'amami-sports-backup' || b.version !== 1 || !b.tables) fail(400, 'バックアップファイルの形式が正しくありません。', 'invalid')
  let total = 0
  for (const key of Object.keys(BACKUP_COLUMNS)) {
    const rows = b.tables[key]
    if (!Array.isArray(rows) || rows.some(r => r === null || typeof r !== 'object' || Array.isArray(r))) fail(400, 'バックアップファイルの内容が正しくありません。', 'invalid')
    total += rows.length
  }
  if (total > 100000) fail(400, 'データ件数が多すぎます。', 'invalid')

  const insert = key => {
    const cols = BACKUP_COLUMNS[key]
    return db
      .prepare(`INSERT INTO ${BACKUP_TABLE[key]} (${cols.join(', ')}) SELECT ${cols.map(c => `json_extract(value, '$.${c}')`).join(', ')} FROM json_each(?)`)
      .bind(JSON.stringify(b.tables[key]))
  }
  const ts = nowIso()
  const ob = b.tables.settings || {}
  const obAmount = Number.isInteger(ob.opening_balance) ? ob.opening_balance : 0
  const obNote = typeof ob.opening_balance_note === 'string' ? ob.opening_balance_note.slice(0, 100) : ''
  const upsert = (k, v) =>
    db.prepare('INSERT INTO sports_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').bind(k, String(v), ts)
  try {
    await db.batch([
      db.prepare('DELETE FROM sports_expenses'),
      db.prepare('DELETE FROM sports_registrations'),
      db.prepare('DELETE FROM sports_events'),
      db.prepare('DELETE FROM sports_audit_log'),
      insert('events'), insert('registrations'), insert('expenses'), insert('audit'),
      upsert('opening_balance', obAmount), upsert('opening_balance_note', obNote),
      auditStmt(db, { action: 'restore', entityType: 'system', summary: `バックアップ(${String(b.exported_at || '').slice(0, 19)})から復元（${total}件）` }),
    ])
  } catch (e) {
    console.error('[sports] restore failed', e && e.message)
    fail(400, 'バックアップの内容に問題があり、復元できませんでした。（現在のデータは変更されていません）', 'invalid')
  }
  return json({ ok: true, restored: total })
})
