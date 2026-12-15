import { wrap, json, getDb, jstParts } from '../../../_lib/sports/util.js'
import { loadEventRows, getOpeningBalance } from '../../../_lib/sports/queries.js'
import { isInitialPassword } from '../../../_lib/sports/auth.js'

export const onRequestGet = wrap(async (ctx) => {
  const db = getDb(ctx)
  const now = jstParts()
  const rows = await loadEventRows(db)
  const opening = await getOpeningBalance(db)
  const loose = (await db.prepare('SELECT COALESCE(SUM(amount), 0) AS t FROM sports_expenses WHERE event_id IS NULL').first()).t

  const upcoming = rows.filter(r => r.event.event_date >= now.date && !['finished', 'cancelled'].includes(r.event.status))
  const next = upcoming[0] || null
  const brief = r => ({
    id: r.event.id, title: r.event.title, event_date: r.event.event_date, start_time: r.event.start_time,
    end_time: r.event.end_time, status: r.event.status, capacity: r.event.capacity, fee: r.event.fee,
    active_people: r.summary.active_people,
  })

  // 累計（全期間）。未集金は「開催日を迎えた回」のみ数える
  const totals = { paid_total: 0, due_total: 0, unpaid_total: 0, overpaid_total: 0, expense_total: loose }
  for (const r of rows) {
    totals.paid_total += r.summary.paid_total
    totals.expense_total += r.summary.expense_total
    totals.overpaid_total += r.summary.overpaid_total
    if (r.event.event_date <= now.date) {
      totals.due_total += r.summary.due_total
      totals.unpaid_total += r.summary.unpaid_total
    }
  }
  totals.balance = totals.paid_total - totals.expense_total
  totals.cumulative_balance = opening.amount + totals.balance

  return json({
    ok: true,
    today: now.date,
    next_event: next ? { event: next.event, summary: next.summary } : null,
    upcoming: upcoming.slice(0, 8).map(brief),
    totals,
    opening_balance: opening.amount,
    initial_password: await isInitialPassword(db),
  })
})
