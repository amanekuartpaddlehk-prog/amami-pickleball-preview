// 参加者向け: 今後の開催予定（氏名・支払い状況などは返さない。申込人数の合計のみ）
import { wrap, json, getDb, jstParts } from '../../_lib/sports/util.js'
import { acceptance, REASON_MESSAGE } from '../../_lib/sports/calc.js'
import { publicEvent } from '../../_lib/sports/queries.js'

export const onRequestGet = wrap(async (ctx) => {
  const db = getDb(ctx)
  const now = jstParts()
  const { results } = await db
    .prepare(
      "SELECT e.*, COALESCE(SUM(CASE WHEN r.status = 'active' THEN r.party_size END), 0) AS registered " +
        'FROM sports_events e LEFT JOIN sports_registrations r ON r.event_id = e.id ' +
        "WHERE e.status IN ('open', 'closed', 'cancelled') AND e.event_date >= ? " +
        'GROUP BY e.id ORDER BY e.event_date, e.start_time, e.id'
    )
    .bind(now.date).all()
  const events = results.map(row => {
    const a = acceptance(row, row.registered, now)
    return {
      ...publicEvent(row, row.registered),
      accepting: a.accepting,
      reason: a.reason,
      reason_message: a.reason ? REASON_MESSAGE[a.reason] : null,
      remaining: row.capacity === null ? null : Math.max(0, row.capacity - row.registered),
    }
  })
  return json({ ok: true, today: now.date, events })
})
