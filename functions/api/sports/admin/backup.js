// バックアップ（全データをJSONでダウンロード）。パスワードのハッシュ・セッション等は含めない。
// 復元は /api/sports/admin/restore。Cloudflare D1 自体にも30日間の自動復元(Time Travel)がある。
import { wrap, json, getDb, nowIso } from '../../../_lib/sports/util.js'
import { getOpeningBalance } from '../../../_lib/sports/queries.js'

export const BACKUP_COLUMNS = {
  events: ['id', 'title', 'event_date', 'start_time', 'end_time', 'location', 'fee', 'capacity', 'deadline_at', 'note', 'status', 'created_at', 'updated_at'],
  registrations: ['id', 'event_id', 'name', 'name_key', 'party_size', 'attended_count', 'source', 'created_via', 'status', 'cancelled_by', 'paid_amount', 'waived', 'edit_token_hash', 'request_id', 'note', 'created_at', 'updated_at'],
  expenses: ['id', 'event_id', 'expense_date', 'title', 'amount', 'note', 'created_at', 'updated_at'],
  audit: ['id', 'at', 'actor', 'action', 'entity_type', 'entity_id', 'event_id', 'summary', 'before_json', 'after_json'],
}
export const BACKUP_TABLE = { events: 'sports_events', registrations: 'sports_registrations', expenses: 'sports_expenses', audit: 'sports_audit_log' }

export const onRequestGet = wrap(async (ctx) => {
  const db = getDb(ctx)
  const tables = {}
  for (const key of Object.keys(BACKUP_COLUMNS)) {
    tables[key] = (await db.prepare(`SELECT ${BACKUP_COLUMNS[key].join(', ')} FROM ${BACKUP_TABLE[key]} ORDER BY id`).all()).results
  }
  const ob = await getOpeningBalance(db)
  tables.settings = { opening_balance: ob.amount, opening_balance_note: ob.note }
  const exportedAt = nowIso()
  const stamp = exportedAt.replace(/[-:]/g, '').slice(0, 13).replace('T', '-')
  return new Response(JSON.stringify({ format: 'amami-sports-backup', version: 1, exported_at: exportedAt, tables }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="sports-backup-${stamp}.json"`, 'Cache-Control': 'no-store' },
  })
})
