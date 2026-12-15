// 期間・単位（開催日別/月別/年別）の収支集計。未集金・累計収支も返す。
import { wrap, json, fail, getDb, isValidDate } from '../../../_lib/sports/util.js'
import { loadEventRows, getOpeningBalance } from '../../../_lib/sports/queries.js'
import { buildReport, sumReport } from '../../../_lib/sports/calc.js'

export function parseRange(q) {
  const from = q.get('from') || null
  const to = q.get('to') || null
  if ((from && !isValidDate(from)) || (to && !isValidDate(to))) fail(400, '期間の指定が正しくありません。', 'invalid')
  if (from && to && from > to) fail(400, '期間の開始日は終了日より前にしてください。', 'invalid')
  return { from, to }
}

export async function loadExpenses(db, { from, to }) {
  const where = []
  const params = []
  if (from) { where.push('expense_date >= ?'); params.push(from) }
  if (to) { where.push('expense_date <= ?'); params.push(to) }
  const sql = 'SELECT * FROM sports_expenses' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY expense_date, id'
  return (await db.prepare(sql).bind(...params).all()).results
}

export const onRequestGet = wrap(async (ctx) => {
  const db = getDb(ctx)
  const q = new URL(ctx.request.url).searchParams
  const range = parseRange(q)
  const group = q.get('group') || 'month'
  if (!['event', 'month', 'year'].includes(group)) fail(400, '集計単位の指定が正しくありません。', 'invalid')

  const eventRows = await loadEventRows(db, range)
  const expenses = await loadExpenses(db, range)
  const rows =
    group === 'event'
      ? buildReport({
          eventRows: eventRows.map(r => ({ ...r, expenses: r.expenses })),
          looseExpenses: expenses.filter(x => x.event_id === null),
          group,
        })
      : buildReport({ eventRows: eventRows.map(r => ({ ...r, expenses: [] })), looseExpenses: expenses, group })

  // 累計（全期間）
  const all = await loadEventRows(db)
  const allExpense = (await db.prepare('SELECT COALESCE(SUM(amount), 0) AS t FROM sports_expenses').first()).t
  const opening = await getOpeningBalance(db)
  const cum = { paid_total: 0, unpaid_total: 0, overpaid_total: 0, expense_total: allExpense }
  const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10)
  for (const r of all) {
    cum.paid_total += r.summary.paid_total
    cum.overpaid_total += r.summary.overpaid_total
    if (r.event.event_date <= today) cum.unpaid_total += r.summary.unpaid_total
  }
  cum.opening_balance = opening.amount
  cum.balance = cum.paid_total - cum.expense_total
  cum.cumulative_balance = opening.amount + cum.balance

  return json({ ok: true, group, range, rows, totals: sumReport(rows), cumulative: cum })
})
