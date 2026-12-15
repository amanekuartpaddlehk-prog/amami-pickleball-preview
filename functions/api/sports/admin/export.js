// CSV出力（Excelで文字化けしないよう UTF-8 BOM 付き）
import { wrap, fail, getDb, jstParts } from '../../../_lib/sports/util.js'
import { loadEventRows } from '../../../_lib/sports/queries.js'
import { toCsv } from '../../../_lib/sports/calc.js'
import { parseRange } from './reports.js'

const ATT = { pending: '未確認', present: '出席', partial: '一部欠席', absent: '欠席', cancelled: 'キャンセル' }
const PAY = { unpaid: '未払い', partial: '一部支払済み', paid: '支払済み', not_required: '支払い不要', overpaid: '過払い(要返金)' }
const STATUS = { draft: '準備中', open: '募集中', closed: '募集終了', cancelled: '開催中止', finished: '開催終了' }

export const onRequestGet = wrap(async (ctx) => {
  const db = getDb(ctx)
  const q = new URL(ctx.request.url).searchParams
  const type = q.get('type')
  const range = parseRange(q)
  let columns
  let rows
  if (type === 'events') {
    columns = [
      { label: '開催日', get: r => r.event.event_date }, { label: 'イベント名', get: r => r.event.title },
      { label: '開始', get: r => r.event.start_time }, { label: '終了', get: r => r.event.end_time },
      { label: '場所', get: r => r.event.location }, { label: '参加費', get: r => r.event.fee },
      { label: '状態', get: r => STATUS[r.event.status] }, { label: '申込件数', get: r => r.summary.registrations },
      { label: '事前申込人数', get: r => r.summary.prereg_people }, { label: '実際の参加人数', get: r => r.summary.attended_people },
      { label: '当日追加人数', get: r => r.summary.walkin_people }, { label: '欠席人数', get: r => r.summary.absent_people },
      { label: '集金予定額', get: r => r.summary.due_total }, { label: '集金済み金額', get: r => r.summary.paid_total },
      { label: '未集金金額', get: r => r.summary.unpaid_total }, { label: '支出金額', get: r => r.summary.expense_total },
      { label: '収支', get: r => r.summary.balance },
    ]
    rows = await loadEventRows(db, range)
  } else if (type === 'registrations') {
    columns = [
      { label: '開催日', get: r => r.date }, { label: 'イベント名', get: r => r.title }, { label: '代表者名', get: r => r.name },
      { label: '区分', get: r => (r.source === 'walkin' ? '当日追加' : '事前申込') }, { label: '状態', get: r => (r.status === 'active' ? '有効' : 'キャンセル') },
      { label: '申込人数', get: r => r.party_size }, { label: '参加人数', get: r => r.attended_count ?? '' }, { label: '欠席人数', get: r => r.absent },
      { label: '出欠', get: r => ATT[r.attendance] }, { label: '請求額', get: r => r.due }, { label: '受取額', get: r => r.paid_amount },
      { label: '過不足(受取-請求)', get: r => r.diff }, { label: '支払い状況', get: r => PAY[r.pay_status] }, { label: 'メモ', get: r => r.note },
      { label: '申込日時(UTC)', get: r => r.created_at },
    ]
    rows = (await loadEventRows(db, range)).flatMap(r => r.regs.map(x => ({ ...x, date: r.event.event_date, title: r.event.title })))
  } else if (type === 'expenses') {
    columns = [
      { label: '日付', get: r => r.expense_date }, { label: '開催日', get: r => r.event_date ?? '' }, { label: 'イベント名', get: r => r.event_title ?? '' },
      { label: '支出内容', get: r => r.title }, { label: '金額', get: r => r.amount }, { label: '備考', get: r => r.note },
    ]
    const where = []
    const params = []
    if (range.from) { where.push('x.expense_date >= ?'); params.push(range.from) }
    if (range.to) { where.push('x.expense_date <= ?'); params.push(range.to) }
    rows = (
      await db
        .prepare('SELECT x.*, e.title AS event_title, e.event_date AS event_date FROM sports_expenses x LEFT JOIN sports_events e ON e.id = x.event_id' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY x.expense_date, x.id')
        .bind(...params).all()
    ).results
  } else {
    fail(400, '出力の種類が正しくありません。', 'invalid')
  }
  const name = `sports-${type}-${range.from || 'all'}_${range.to || jstParts().date}.csv`
  return new Response(toCsv(columns, rows), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' },
  })
})
