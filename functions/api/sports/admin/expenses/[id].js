import { wrap, json, fail, getDb, readJson, nowIso, auditStmtIfChanged } from '../../../../_lib/sports/util.js'
import { getEvent } from '../../../../_lib/sports/queries.js'
import { parseExpense } from './index.js'

async function load(db, id) {
  const n = Number(id)
  const row = Number.isInteger(n) && n > 0 ? await db.prepare('SELECT * FROM sports_expenses WHERE id = ?').bind(n).first() : null
  if (!row) fail(404, '支出が見つかりません。', 'not_found')
  return row
}

export const onRequestPatch = wrap(async (ctx) => {
  const db = getDb(ctx)
  const cur = await load(db, ctx.params.id)
  const body = await readJson(ctx.request, 3000)
  const f = parseExpense({ event_id: cur.event_id, expense_date: cur.expense_date, title: cur.title, amount: cur.amount, note: cur.note, ...body })
  if (f.event_id !== null) await getEvent(db, f.event_id)
  await db.batch([
    db.prepare('UPDATE sports_expenses SET event_id = ?, expense_date = ?, title = ?, amount = ?, note = ?, updated_at = ? WHERE id = ?')
      .bind(f.event_id, f.expense_date, f.title, f.amount, f.note, nowIso(), cur.id),
    auditStmtIfChanged(db, { action: 'expense_update', entityType: 'expense', entityId: cur.id, eventId: f.event_id, summary: `支出「${f.title}」を編集（${cur.amount.toLocaleString('ja-JP')}円→${f.amount.toLocaleString('ja-JP')}円）`, before: cur, after: f }),
  ])
  return json({ ok: true })
})

export const onRequestDelete = wrap(async (ctx) => {
  const db = getDb(ctx)
  const cur = await load(db, ctx.params.id)
  await db.batch([
    db.prepare('DELETE FROM sports_expenses WHERE id = ?').bind(cur.id),
    auditStmtIfChanged(db, { action: 'expense_delete', entityType: 'expense', entityId: cur.id, eventId: cur.event_id, summary: `支出「${cur.title}」${cur.amount.toLocaleString('ja-JP')}円を削除`, before: cur }),
  ])
  return json({ ok: true })
})
