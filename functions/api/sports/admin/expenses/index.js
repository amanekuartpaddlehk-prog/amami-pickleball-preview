import { wrap, json, fail, getDb, readJson, cleanText, toInt, isValidDate, nowIso, auditStmt } from '../../../../_lib/sports/util.js'
import { getEvent } from '../../../../_lib/sports/queries.js'

export function parseExpense(body) {
  const eventId = body.event_id === null || body.event_id === undefined || body.event_id === '' ? null : toInt(body.event_id, { field: '開催', min: 1, max: 1000000000 })
  if (!isValidDate(body.expense_date)) fail(400, '日付を正しく入力してください。', 'invalid')
  return {
    event_id: eventId,
    expense_date: body.expense_date,
    title: cleanText(body.title, { field: '支出内容', max: 60 }),
    amount: toInt(body.amount, { field: '金額', min: 1, max: 10000000 }),
    note: cleanText(body.note, { field: '備考', max: 200, required: false }),
  }
}

export const onRequestGet = wrap(async (ctx) => {
  const db = getDb(ctx)
  const q = new URL(ctx.request.url).searchParams
  const where = []
  const params = []
  if (q.get('event_id')) { where.push('x.event_id = ?'); params.push(Number(q.get('event_id'))) }
  if (q.get('from')) { if (!isValidDate(q.get('from'))) fail(400, '期間の指定が正しくありません。', 'invalid'); where.push('x.expense_date >= ?'); params.push(q.get('from')) }
  if (q.get('to')) { if (!isValidDate(q.get('to'))) fail(400, '期間の指定が正しくありません。', 'invalid'); where.push('x.expense_date <= ?'); params.push(q.get('to')) }
  const sql =
    'SELECT x.*, e.title AS event_title, e.event_date AS event_date FROM sports_expenses x LEFT JOIN sports_events e ON e.id = x.event_id' +
    (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY x.expense_date DESC, x.id DESC LIMIT 500'
  const { results } = await db.prepare(sql).bind(...params).all()
  return json({ ok: true, expenses: results, total: results.reduce((t, x) => t + x.amount, 0) })
})

export const onRequestPost = wrap(async (ctx) => {
  const db = getDb(ctx)
  const f = parseExpense(await readJson(ctx.request, 3000))
  if (f.event_id !== null) await getEvent(db, f.event_id)
  const ts = nowIso()
  const res = await db
    .prepare('INSERT INTO sports_expenses (event_id, expense_date, title, amount, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(f.event_id, f.expense_date, f.title, f.amount, f.note, ts, ts).run()
  const id = res.meta.last_row_id
  await auditStmt(db, { action: 'expense_create', entityType: 'expense', entityId: id, eventId: f.event_id, summary: `支出「${f.title}」${f.amount.toLocaleString('ja-JP')}円を登録`, after: f }).run()
  return json({ ok: true, id }, 201)
})
