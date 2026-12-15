// 参加者向け: 本人専用の変更URL（トークン）で 申込内容の確認・人数/名前の変更・キャンセル
// トークンは URL の # 以降に入るため、サーバーのログや Referer には残らない。
import {
  wrap, json, fail, getDb, readJson, cleanText, toInt, nameKey, jstParts, nowIso, sha256Hex,
  ipHash, rateLimit, auditStmt,
} from '../../_lib/sports/util.js'
import { acceptance, REASON_MESSAGE } from '../../_lib/sports/calc.js'
import { getEvent, publicEvent, registeredPeople } from '../../_lib/sports/queries.js'

async function load(ctx) {
  const db = getDb(ctx)
  const token = ctx.request.headers.get('X-Entry-Token') || ''
  await rateLimit(db, `entry:${await ipHash(db, ctx.request)}`, 120, 3600)
  if (!/^[0-9a-f]{64}$/.test(token)) fail(404, '申し込みが見つかりません。', 'not_found')
  const reg = await db
    .prepare('SELECT id, event_id, name, party_size, attended_count, paid_amount, status FROM sports_registrations WHERE edit_token_hash = ?')
    .bind(await sha256Hex(token)).first()
  if (!reg) fail(404, '申し込みが見つかりません。', 'not_found')
  return { db, reg, event: await getEvent(db, reg.event_id) }
}

// 本人が変更・キャンセルできない理由（できるなら null）
function lockReason(reg, event, now) {
  if (reg.status !== 'active') return 'この申し込みはキャンセル済みです。'
  if (event.status === 'cancelled') return 'この回は中止になりました。'
  if (event.status === 'finished' || event.event_date < now.date) return 'この回は終了しています。'
  if (reg.attended_count !== null || reg.paid_amount > 0) return '受付済みのため、ここからは変更できません。幹事にお声がけください。'
  return null
}

async function view(db, reg, event, now) {
  const lock = lockReason(reg, event, now)
  const people = await registeredPeople(db, event.id)
  const a = acceptance(event, people - (reg.status === 'active' ? reg.party_size : 0), now)
  const canCancel = lock === null
  const canModify = lock === null && event.status === 'open' && !(event.deadline_at && event.deadline_at < now.dateTime)
  return {
    ok: true,
    registration: { name: reg.name, party_size: reg.party_size, status: reg.status },
    event: publicEvent(event, people),
    total: event.fee * reg.party_size,
    can_modify: canModify,
    can_cancel: canCancel,
    message: lock || (canModify ? null : '受付期間を過ぎているため、人数の変更はできません。キャンセルは可能です。'),
    remaining_for_change: event.capacity === null ? null : Math.max(0, event.capacity - (people - reg.party_size)),
    reason: a.reason,
  }
}

export const onRequestGet = wrap(async (ctx) => {
  const { db, reg, event } = await load(ctx)
  return json(await view(db, reg, event, jstParts()))
})

export const onRequestPatch = wrap(async (ctx) => {
  const { db, reg, event } = await load(ctx)
  const body = await readJson(ctx.request, 3000)
  const now = jstParts()
  const name = 'name' in body ? cleanText(body.name, { field: 'お名前', max: 40 }) : reg.name
  const partySize = 'party_size' in body ? toInt(body.party_size, { field: '参加人数', min: 1, max: 20 }) : reg.party_size
  const key = nameKey(name)
  const ts = nowIso()

  const res = await db
    .prepare(
      'UPDATE sports_registrations SET name = ?, name_key = ?, party_size = ?, updated_at = ? ' +
        "WHERE id = ? AND status = 'active' AND attended_count IS NULL AND paid_amount = 0 " +
        'AND EXISTS (' +
        "  SELECT 1 FROM sports_events e WHERE e.id = ? AND e.status = 'open' AND e.event_date >= ? " +
        '  AND (e.deadline_at IS NULL OR e.deadline_at >= ?) ' +
        "  AND (e.capacity IS NULL OR (SELECT COALESCE(SUM(party_size), 0) FROM sports_registrations WHERE event_id = ? AND status = 'active' AND id <> ?) + ? <= e.capacity)" +
        ') ' +
        "AND NOT EXISTS (SELECT 1 FROM sports_registrations WHERE event_id = ? AND status = 'active' AND created_via = 'web' AND name_key = ? AND id <> ?)"
    )
    .bind(name, key, partySize, ts, reg.id, event.id, now.date, now.dateTime, event.id, reg.id, partySize, event.id, key, reg.id)
    .run()

  if (res.meta.changes === 0) {
    const fresh = await getEvent(db, event.id)
    const cur = await db
      .prepare('SELECT id, event_id, name, party_size, attended_count, paid_amount, status FROM sports_registrations WHERE id = ?')
      .bind(reg.id).first()
    const lock = lockReason(cur, fresh, now)
    if (lock) fail(409, lock, 'locked')
    if (fresh.status !== 'open' || (fresh.deadline_at && fresh.deadline_at < now.dateTime)) {
      fail(409, '受付期間を過ぎているため、変更できません。キャンセルのみ可能です。', 'closed')
    }
    const people = await registeredPeople(db, event.id)
    if (fresh.capacity !== null && people - cur.party_size + partySize > fresh.capacity) {
      fail(409, `残り${Math.max(0, fresh.capacity - (people - cur.party_size))}名分です。この人数には変更できません。`, 'over_capacity')
    }
    fail(409, '同じお名前での申し込みがすでにあります。お名前の後ろに目印（例: (2)）を付けてください。', 'duplicate')
  }
  await auditStmt(db, {
    actor: 'participant', action: 'update', entityType: 'registration', entityId: reg.id, eventId: event.id,
    summary: `「${name}」本人が変更（${reg.party_size}人→${partySize}人）`,
    before: { name: reg.name, party_size: reg.party_size }, after: { name, party_size: partySize },
  }).run()
  const fresh = await db
    .prepare('SELECT id, event_id, name, party_size, attended_count, paid_amount, status FROM sports_registrations WHERE id = ?')
    .bind(reg.id).first()
  return json(await view(db, fresh, event, now))
})

export const onRequestDelete = wrap(async (ctx) => {
  const { db, reg, event } = await load(ctx)
  const now = jstParts()
  const res = await db
    .prepare(
      "UPDATE sports_registrations SET status = 'cancelled', cancelled_by = 'participant', updated_at = ? " +
        "WHERE id = ? AND status = 'active' AND attended_count IS NULL AND paid_amount = 0 " +
        "AND EXISTS (SELECT 1 FROM sports_events e WHERE e.id = ? AND e.status IN ('open','closed','draft') AND e.event_date >= ?)"
    )
    .bind(nowIso(), reg.id, event.id, now.date).run()
  if (res.meta.changes === 0) {
    const lock = lockReason(reg, await getEvent(db, event.id), now)
    fail(409, lock || 'キャンセルできませんでした。幹事にお声がけください。', 'locked')
  }
  await auditStmt(db, {
    actor: 'participant', action: 'cancel', entityType: 'registration', entityId: reg.id, eventId: event.id,
    summary: `「${reg.name}」${reg.party_size}人が本人キャンセル`, before: { status: 'active' }, after: { status: 'cancelled' },
  }).run()
  const cur = { ...reg, status: 'cancelled' }
  return json(await view(db, cur, event, now))
})
