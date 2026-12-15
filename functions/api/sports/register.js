// 参加者向け: 参加申し込み（ログイン不要）
// 定員・締切・状態・同名の重複チェックと登録を「1本のSQL」で行い、同時申し込みでも定員超過しない。
import {
  wrap, json, fail, getDb, readJson, cleanText, toInt, nameKey, jstParts, nowIso, ipHash,
  rateLimit, getPepper, hmacTokenHex, sha256Hex, auditStmt,
} from '../../_lib/sports/util.js'
import { acceptance, REASON_MESSAGE } from '../../_lib/sports/calc.js'
import { getEvent, publicEvent, registeredPeople } from '../../_lib/sports/queries.js'

const FIND = 'SELECT id, event_id, name, party_size FROM sports_registrations WHERE event_id = ? AND request_id = ?'

function respond(reg, event, token, duplicateSubmit) {
  return json({
    ok: true,
    duplicate_submit: duplicateSubmit,
    registration: {
      id: reg.id, event_id: reg.event_id, name: reg.name, party_size: reg.party_size,
      fee: event.fee, total: event.fee * reg.party_size,
    },
    event: publicEvent(event, 0),
    token,
    entry_path: `/sports/entry/#${token}`,
  })
}

export const onRequestPost = wrap(async (ctx) => {
  const db = getDb(ctx)
  const body = await readJson(ctx.request, 5000)
  await rateLimit(db, `reg:${await ipHash(db, ctx.request)}`, 20, 3600)

  const eventId = toInt(body.event_id, { field: '開催', min: 1, max: 1000000000 })
  const name = cleanText(body.name, { field: 'お名前', max: 40 })
  const partySize = toInt(body.party_size, { field: '参加人数', min: 1, max: 20 })
  if (typeof body.request_id !== 'string' || !/^[A-Za-z0-9-]{16,64}$/.test(body.request_id)) {
    fail(400, '送信内容が正しくありません。ページを読み込み直してください。', 'invalid')
  }
  const requestId = body.request_id

  const event = await getEvent(db, eventId)
  if (event.status === 'draft' || event.status === 'finished') fail(404, '開催予定が見つかりません。', 'not_found')

  // 二重送信（同じ request_id）は最初の結果をそのまま返す。変更URLは request_id から再生成できる
  const token = await hmacTokenHex(await getPepper(db), `entry:${requestId}`)
  const tokenHash = await sha256Hex(token)
  const before = await db.prepare(FIND).bind(eventId, requestId).first()
  if (before) return respond(before, event, token, true)

  const now = jstParts()
  const ts = nowIso()
  const key = nameKey(name)
  let res
  try {
    res = await db
      .prepare(
        'INSERT INTO sports_registrations (event_id, name, name_key, party_size, source, created_via, status, edit_token_hash, request_id, created_at, updated_at) ' +
          "SELECT ?, ?, ?, ?, 'prereg', 'web', 'active', ?, ?, ?, ? " +
          'WHERE EXISTS (' +
          "  SELECT 1 FROM sports_events e WHERE e.id = ? AND e.status = 'open' AND e.event_date >= ? " +
          '  AND (e.deadline_at IS NULL OR e.deadline_at >= ?) ' +
          "  AND (e.capacity IS NULL OR (SELECT COALESCE(SUM(party_size), 0) FROM sports_registrations WHERE event_id = ? AND status = 'active') + ? <= e.capacity)" +
          ') ' +
          "AND NOT EXISTS (SELECT 1 FROM sports_registrations WHERE event_id = ? AND status = 'active' AND created_via = 'web' AND name_key = ?)"
      )
      .bind(eventId, name, key, partySize, tokenHash, requestId, ts, ts, eventId, now.date, now.dateTime, eventId, partySize, eventId, key)
      .run()
  } catch (e) {
    // 同時に同じ request_id が2回届いた場合（一意制約）
    const dup = await db.prepare(FIND).bind(eventId, requestId).first()
    if (dup) return respond(dup, event, token, true)
    throw e
  }

  if (res.meta.changes === 0) {
    const fresh = await getEvent(db, eventId)
    const people = await registeredPeople(db, eventId)
    const a = acceptance(fresh, people, now)
    if (!a.accepting) fail(409, REASON_MESSAGE[a.reason], a.reason)
    if (fresh.capacity !== null && people + partySize > fresh.capacity) {
      fail(409, `残り${Math.max(0, fresh.capacity - people)}名分です。人数を減らしてお申し込みください。`, 'over_capacity')
    }
    fail(409, '同じお名前での申し込みがすでにあります。変更・キャンセルは、申し込み完了時にお知らせした変更用URLからお願いします。別の方の場合は、お名前の後ろに目印（例: 田中 太郎(2)）を付けてください。', 'duplicate')
  }

  const reg = await db.prepare(FIND).bind(eventId, requestId).first()
  await auditStmt(db, {
    actor: 'participant', action: 'register', entityType: 'registration', entityId: reg.id, eventId,
    summary: `「${name}」${partySize}人が申し込み`, after: { name, party_size: partySize },
  }).run()
  return respond(reg, event, token, false)
})
