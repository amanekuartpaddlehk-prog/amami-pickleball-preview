import { wrap, json, fail, getDb, readJson, nowIso, auditStmtIfChanged } from '../../../../_lib/sports/util.js'
import { getEvent, eventDetail, parseEventFields, parseStatus, registeredPeople } from '../../../../_lib/sports/queries.js'

const FIELDS = ['title', 'event_date', 'start_time', 'end_time', 'location', 'fee', 'capacity', 'deadline_at', 'note']
const STATUS_LABEL = { draft: '準備中(非公開)', open: '募集中', closed: '募集終了', cancelled: '開催中止', finished: '開催終了' }

export const onRequestGet = wrap(async (ctx) => {
  const db = getDb(ctx)
  const event = await getEvent(db, ctx.params.id)
  return json({ ok: true, ...(await eventDetail(db, event)) })
})

export const onRequestPatch = wrap(async (ctx) => {
  const db = getDb(ctx)
  const current = await getEvent(db, ctx.params.id)
  const body = await readJson(ctx.request, 10000)
  const src = { ...current }
  for (const k of FIELDS) if (k in body) src[k] = body[k]
  const f = parseEventFields(src)
  const status = 'status' in body ? parseStatus(body.status) : current.status

  if (f.capacity !== null) {
    const people = await registeredPeople(db, current.id)
    if (people > f.capacity) fail(409, `現在の申込人数(${people}人)より少ない定員にはできません。`, 'invalid')
  }
  const ts = nowIso()
  const before = Object.fromEntries([...FIELDS, 'status'].map(k => [k, current[k]]))
  const after = { ...f, status }
  const changed = Object.keys(after).filter(k => after[k] !== before[k])
  if (changed.length === 0) return json({ ok: true, event: current, unchanged: true })

  const summary =
    changed.length === 1 && changed[0] === 'status'
      ? `開催「${current.title}」の状態を ${STATUS_LABEL[current.status]} → ${STATUS_LABEL[status]} に変更`
      : `開催「${current.title}」を編集（${changed.join('、')}）`
  await db.batch([
    db
      .prepare(
        'UPDATE sports_events SET title = ?, event_date = ?, start_time = ?, end_time = ?, location = ?, fee = ?, capacity = ?, deadline_at = ?, note = ?, status = ?, updated_at = ? WHERE id = ?'
      )
      .bind(f.title, f.event_date, f.start_time, f.end_time, f.location, f.fee, f.capacity, f.deadline_at, f.note, status, ts, current.id),
    auditStmtIfChanged(db, { action: 'event_update', entityType: 'event', entityId: current.id, eventId: current.id, summary, before, after }),
  ])
  const paid = await db.prepare('SELECT COUNT(*) AS n FROM sports_registrations WHERE event_id = ? AND paid_amount > 0').bind(current.id).first()
  return json({
    ok: true,
    event: await getEvent(db, current.id),
    warning: f.fee !== current.fee && paid.n > 0 ? '参加費を変更しました。受取済みの方の請求額が変わるため、過不足を確認してください。' : null,
  })
})

// 履歴を残すため、削除できるのは「申込も支出もない準備中の開催」だけ
export const onRequestDelete = wrap(async (ctx) => {
  const db = getDb(ctx)
  const event = await getEvent(db, ctx.params.id)
  const regs = await db.prepare('SELECT COUNT(*) AS n FROM sports_registrations WHERE event_id = ?').bind(event.id).first()
  const exps = await db.prepare('SELECT COUNT(*) AS n FROM sports_expenses WHERE event_id = ?').bind(event.id).first()
  if (event.status !== 'draft' || regs.n > 0 || exps.n > 0) {
    fail(409, '履歴を残すため、申込や支出がある開催・公開済みの開催は削除できません。「開催中止」または「開催終了」にしてください。', 'locked')
  }
  await db.batch([
    db.prepare('DELETE FROM sports_events WHERE id = ? AND status = ?').bind(event.id, 'draft'),
    auditStmtIfChanged(db, { action: 'event_delete', entityType: 'event', entityId: event.id, eventId: event.id, summary: `準備中の開催「${event.title}」(${event.event_date})を削除`, before: event }),
  ])
  return json({ ok: true })
})
