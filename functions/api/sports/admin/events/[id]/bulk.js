// 一括操作（現状: 出欠が未確認の事前申込を、全員出席として登録）
import { wrap, json, fail, getDb, readJson, nowIso, auditStmtIfChanged } from '../../../../../_lib/sports/util.js'
import { getEvent, eventDetail } from '../../../../../_lib/sports/queries.js'

export const onRequestPost = wrap(async (ctx) => {
  const db = getDb(ctx)
  const event = await getEvent(db, ctx.params.id)
  const body = await readJson(ctx.request, 1000)
  if (body.action !== 'attend_all') fail(400, '操作の指定が正しくありません。', 'invalid')
  const target = await db
    .prepare("SELECT COUNT(*) AS n FROM sports_registrations WHERE event_id = ? AND status = 'active' AND source = 'prereg' AND attended_count IS NULL")
    .bind(event.id).first()
  if (target.n > 0) {
    await db.batch([
      db
        .prepare("UPDATE sports_registrations SET attended_count = party_size, updated_at = ? WHERE event_id = ? AND status = 'active' AND source = 'prereg' AND attended_count IS NULL")
        .bind(nowIso(), event.id),
      auditStmtIfChanged(db, {
        action: 'attend_all', entityType: 'event', entityId: event.id, eventId: event.id,
        summary: `「${event.title}」出欠未確認の${target.n}件を全員出席として一括登録`,
      }),
    ])
  }
  const detail = await eventDetail(db, event)
  return json({ ok: true, updated: target.n, registrations: detail.registrations, summary: detail.summary })
})
