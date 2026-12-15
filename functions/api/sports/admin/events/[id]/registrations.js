// 管理者による参加者の追加（当日追加 / 電話などの代理申込）
import { wrap, json, fail, getDb, readJson, cleanText, toInt, nameKey, nowIso, auditStmt } from '../../../../../_lib/sports/util.js'
import { getEvent, eventDetail } from '../../../../../_lib/sports/queries.js'

export const onRequestPost = wrap(async (ctx) => {
  const db = getDb(ctx)
  const event = await getEvent(db, ctx.params.id)
  if (event.status === 'cancelled') fail(409, '中止になった開催には追加できません。', 'locked')
  const body = await readJson(ctx.request, 3000)
  const name = cleanText(body.name, { field: 'お名前', max: 40 })
  const people = toInt(body.party_size, { field: '参加人数', min: 1, max: 50 })
  const source = body.source === 'prereg' ? 'prereg' : 'walkin'
  const ts = nowIso()
  // 当日追加は「出席済み」で登録（申込人数=参加人数）。代理申込は出欠未確認で登録
  const attended = source === 'walkin' ? people : null
  const res = await db
    .prepare(
      "INSERT INTO sports_registrations (event_id, name, name_key, party_size, attended_count, source, created_via, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'admin', 'active', ?, ?)"
    )
    .bind(event.id, name, nameKey(name), people, attended, source, ts, ts).run()
  const id = res.meta.last_row_id
  await auditStmt(db, {
    action: source === 'walkin' ? 'walkin_add' : 'prereg_add', entityType: 'registration', entityId: id, eventId: event.id,
    summary: `「${name}」${people}人を${source === 'walkin' ? '当日追加' : '代理で申込登録'}`, after: { name, party_size: people, source },
  }).run()
  const detail = await eventDetail(db, event)
  return json({ ok: true, registration: detail.registrations.find(r => r.id === id), summary: detail.summary }, 201)
})
