import { wrap, json, fail, getDb, readJson, jstParts, nowIso, auditStmt } from '../../../../_lib/sports/util.js'
import { loadEventRows, parseEventFields, parseStatus } from '../../../../_lib/sports/queries.js'

export const onRequestGet = wrap(async (ctx) => {
  const db = getDb(ctx)
  const now = jstParts()
  const scope = new URL(ctx.request.url).searchParams.get('scope') || 'upcoming'
  let rows = await loadEventRows(db)
  if (scope === 'upcoming') rows = rows.filter(r => r.event.event_date >= now.date)
  else if (scope === 'past') rows = rows.filter(r => r.event.event_date < now.date).reverse()
  else if (scope !== 'all') fail(400, '表示範囲の指定が正しくありません。', 'invalid')
  return json({ ok: true, today: now.date, events: rows.map(r => ({ event: r.event, summary: r.summary })) })
})

export const onRequestPost = wrap(async (ctx) => {
  const db = getDb(ctx)
  const body = await readJson(ctx.request, 10000)
  const f = parseEventFields(body)
  const status = body.status === undefined ? 'draft' : parseStatus(body.status, { allowed: ['draft', 'open'] })
  const ts = nowIso()
  const res = await db
    .prepare(
      'INSERT INTO sports_events (title, event_date, start_time, end_time, location, fee, capacity, deadline_at, note, status, created_at, updated_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .bind(f.title, f.event_date, f.start_time, f.end_time, f.location, f.fee, f.capacity, f.deadline_at, f.note, status, ts, ts).run()
  const id = res.meta.last_row_id
  await auditStmt(db, {
    action: 'event_create', entityType: 'event', entityId: id, eventId: id,
    summary: `開催「${f.title}」${f.event_date} を登録`, after: { ...f, status },
  }).run()
  const event = await db.prepare('SELECT * FROM sports_events WHERE id = ?').bind(id).first()
  return json({ ok: true, event }, 201)
})
