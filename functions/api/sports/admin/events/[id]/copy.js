// 前回の開催内容をコピーして、日付だけ変えて新規登録（複数日をまとめて登録できる）
import { wrap, json, fail, getDb, readJson, nowIso, isValidDate, auditStmt } from '../../../../../_lib/sports/util.js'
import { getEvent, parseStatus } from '../../../../../_lib/sports/queries.js'

export const onRequestPost = wrap(async (ctx) => {
  const db = getDb(ctx)
  const src = await getEvent(db, ctx.params.id)
  const body = await readJson(ctx.request, 5000)
  if (!Array.isArray(body.dates) || body.dates.length < 1 || body.dates.length > 12) {
    fail(400, '日付は1〜12件で指定してください。', 'invalid')
  }
  const dates = [...new Set(body.dates)]
  for (const d of dates) if (!isValidDate(d)) fail(400, '日付の形式が正しくありません。', 'invalid')
  const status = body.status === undefined ? 'draft' : parseStatus(body.status, { allowed: ['draft', 'open'] })
  const ts = nowIso()
  const created = []
  for (const date of dates) {
    // 締切は「開催日との差」を保って移す
    let deadline = null
    if (src.deadline_at) {
      const diff = (Date.parse(`${src.event_date}T00:00:00Z`) - Date.parse(`${src.deadline_at.slice(0, 10)}T00:00:00Z`)) / 86400000
      const d = new Date(`${date}T00:00:00Z`)
      d.setUTCDate(d.getUTCDate() - diff)
      deadline = `${d.toISOString().slice(0, 10)}T${src.deadline_at.slice(11, 16)}`
    }
    const res = await db
      .prepare(
        'INSERT INTO sports_events (title, event_date, start_time, end_time, location, fee, capacity, deadline_at, note, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .bind(src.title, date, src.start_time, src.end_time, src.location, src.fee, src.capacity, deadline, src.note, status, ts, ts).run()
    const id = res.meta.last_row_id
    created.push(id)
    await auditStmt(db, { action: 'event_create', entityType: 'event', entityId: id, eventId: id, summary: `開催「${src.title}」${date} を前回(${src.event_date})からコピーして登録`, after: { copied_from: src.id } }).run()
  }
  return json({ ok: true, created }, 201)
})
