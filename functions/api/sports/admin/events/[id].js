import { wrap, json, fail, getDb, readJson, nowIso, auditStmtIfChanged } from '../../../../_lib/sports/util.js'
import { REG_COLUMNS } from '../../../../_lib/sports/calc.js'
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

// 開催の削除。申込・支出が1件もなければそのまま削除。
// 記録がある場合は ?force=1 が必要（申込・支出も一緒に削除）。削除した内容は変更履歴に残す。
export const onRequestDelete = wrap(async (ctx) => {
  const db = getDb(ctx)
  const event = await getEvent(db, ctx.params.id)
  const force = new URL(ctx.request.url).searchParams.get('force') === '1'
  const regs = (await db.prepare(`SELECT ${REG_COLUMNS} FROM sports_registrations WHERE event_id = ? ORDER BY id`).bind(event.id).all()).results
  const exps = (await db.prepare('SELECT * FROM sports_expenses WHERE event_id = ? ORDER BY id').bind(event.id).all()).results
  if ((regs.length > 0 || exps.length > 0) && !force) {
    fail(409, `この開催には申込${regs.length}件・支出${exps.length}件の記録があります。削除すると、これらも一緒に消えます。`, 'has_data')
  }
  const paid = regs.reduce((t, r) => t + r.paid_amount, 0)
  const spent = exps.reduce((t, x) => t + x.amount, 0)
  const detail = regs.length || exps.length ? `（申込${regs.length}件・受取${paid.toLocaleString('ja-JP')}円・支出${spent.toLocaleString('ja-JP')}円も削除）` : ''
  await db.batch([
    db.prepare('DELETE FROM sports_registrations WHERE event_id = ?').bind(event.id),
    db.prepare('DELETE FROM sports_expenses WHERE event_id = ?').bind(event.id),
    db.prepare('DELETE FROM sports_events WHERE id = ?').bind(event.id),
    // 直前の「開催の削除」が実際に行を消したときだけ記録（削除内容は before に丸ごと残す）
    auditStmtIfChanged(db, {
      action: 'event_delete', entityType: 'event', entityId: event.id, eventId: event.id,
      summary: `開催「${event.title}」(${event.event_date})を削除${detail}`,
      before: { event, registrations: regs, expenses: exps },
    }),
  ])
  return json({ ok: true, deleted: { registrations: regs.length, expenses: exps.length } })
})
