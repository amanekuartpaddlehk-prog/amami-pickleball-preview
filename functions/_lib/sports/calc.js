// 定期スポーツ活動：出欠・請求・集計の計算（DBに依存しない純粋関数）
// 方針:
//  - 請求額 = 参加費 × 実際の参加人数（出欠未確認の間は申込人数で「予定」計算）
//  - 受取済み金額(paid_amount)は管理者の操作でのみ変わる。出欠や人数を変えても自動では動かない
//  - 請求額と受取済み金額の差は diff（プラス=過払い/要返金、マイナス=不足）として明示する

export const REG_COLUMNS =
  'id, event_id, name, party_size, attended_count, source, created_via, status, cancelled_by, paid_amount, waived, note, created_at, updated_at'

export function computeReg(reg, event) {
  const active = reg.status === 'active'
  const known = reg.attended_count !== null && reg.attended_count !== undefined
  const eventCancelled = event.status === 'cancelled'

  let attendance
  if (!active) attendance = 'cancelled'
  else if (!known) attendance = 'pending'
  else if (reg.attended_count === 0) attendance = 'absent'
  else if (reg.source === 'prereg' && reg.attended_count < reg.party_size) attendance = 'partial'
  else attendance = 'present'

  const billable = !active || eventCancelled ? 0 : known ? reg.attended_count : reg.party_size
  const due = reg.waived ? 0 : billable * event.fee
  const paid = reg.paid_amount
  const diff = paid - due

  let pay_status
  if (paid === 0) pay_status = due === 0 ? 'not_required' : 'unpaid'
  else if (paid < due) pay_status = 'partial'
  else if (paid === due) pay_status = 'paid'
  else pay_status = 'overpaid'

  const prereg = reg.source === 'prereg'
  return {
    attendance,
    billable,
    due,
    diff,
    pay_status,
    absent: active && prereg && known ? Math.max(0, reg.party_size - reg.attended_count) : 0,
    pending: active && prereg && !known ? reg.party_size : 0,
  }
}

export function withComputed(reg, event) {
  return { ...reg, ...computeReg(reg, event) }
}

// regs は withComputed 済みの配列
export function summarize(regs, event, expenseTotal = 0) {
  const s = {
    registrations: 0, // 事前申込の件数
    prereg_people: 0, // 事前申込人数
    attended_people: 0, // 実際の参加人数（事前+当日）
    walkin_people: 0, // 当日追加人数
    absent_people: 0, // 欠席人数
    pending_people: 0, // 出欠未確認の人数
    active_people: 0, // 定員にかかる人数（有効な申込の合計）
    due_total: 0, // 集金予定額
    paid_total: 0, // 集金済み金額
    unpaid_total: 0, // 未集金金額
    overpaid_total: 0, // 過払い（要返金）の合計
    cancelled_count: 0,
    expense_total: expenseTotal,
    balance: 0, // 収支 = 集金済み - 支出
  }
  for (const r of regs) {
    s.paid_total += r.paid_amount
    s.overpaid_total += Math.max(0, r.diff)
    if (r.status !== 'active') {
      s.cancelled_count += 1
      continue
    }
    s.active_people += r.party_size
    s.due_total += r.due
    s.unpaid_total += Math.max(0, r.due - r.paid_amount)
    if (r.source === 'prereg') {
      s.registrations += 1
      s.prereg_people += r.party_size
    } else {
      s.walkin_people += r.attended_count ?? r.party_size
    }
    if (r.attended_count !== null && r.attended_count !== undefined) s.attended_people += r.attended_count
    s.absent_people += r.absent
    s.pending_people += r.pending
  }
  s.balance = s.paid_total - s.expense_total
  return s
}

// 申し込みの受付可否（参加者画面・申込API共通）
export function acceptance(event, registeredPeople, now) {
  if (event.status === 'cancelled') return { accepting: false, reason: 'cancelled' }
  if (event.status !== 'open') return { accepting: false, reason: 'closed' }
  if (event.event_date < now.date) return { accepting: false, reason: 'past' }
  if (event.deadline_at && event.deadline_at < now.dateTime) return { accepting: false, reason: 'deadline' }
  if (event.capacity !== null && event.capacity !== undefined && registeredPeople >= event.capacity) {
    return { accepting: false, reason: 'full' }
  }
  return { accepting: true, reason: null }
}

export const REASON_MESSAGE = {
  cancelled: 'この回は中止になりました。',
  closed: 'この回の募集は終了しました。',
  past: 'この回は終了しています。',
  deadline: '申し込み締切を過ぎています。',
  full: '定員に達したため、受付を終了しました。',
}

// ---------- 期間集計 ----------
export function groupKey(dateStr, group) {
  if (group === 'year') return dateStr.slice(0, 4)
  if (group === 'month') return dateStr.slice(0, 7)
  return dateStr
}

// events: [{event, regs(computed), expenses:[{amount,expense_date,event_id}]}] / looseExpenses: 開催に紐づかない支出
export function buildReport({ eventRows, looseExpenses, group }) {
  const rows = new Map()
  const blank = key => ({
    key, events: 0, prereg_people: 0, attended_people: 0, walkin_people: 0, absent_people: 0,
    due_total: 0, paid_total: 0, unpaid_total: 0, expense_total: 0, balance: 0,
  })
  const get = key => {
    if (!rows.has(key)) rows.set(key, blank(key))
    return rows.get(key)
  }
  for (const { event, regs, expenses } of eventRows) {
    const key = group === 'event' ? `${event.event_date}#${event.id}` : groupKey(event.event_date, group)
    const row = get(key)
    const s = summarize(regs, event, 0)
    if (group === 'event') {
      row.event_id = event.id
      row.date = event.event_date
      row.title = event.title
      row.status = event.status
    }
    row.events += 1
    row.prereg_people += s.prereg_people
    row.attended_people += s.attended_people
    row.walkin_people += s.walkin_people
    row.absent_people += s.absent_people
    row.due_total += s.due_total
    row.paid_total += s.paid_total
    row.unpaid_total += s.unpaid_total
    for (const ex of expenses) {
      // 開催日別以外は「支出日」の月・年に計上する
      if (group === 'event') row.expense_total += ex.amount
    }
  }
  if (group !== 'event') {
    for (const { expenses } of eventRows) for (const ex of expenses) get(groupKey(ex.expense_date, group)).expense_total += ex.amount
  }
  for (const ex of looseExpenses) {
    const key = group === 'event' ? 'loose' : groupKey(ex.expense_date, group)
    const row = get(key)
    if (group === 'event') {
      row.title = '開催に紐づかない支出'
      row.date = ''
      row.loose = true
    }
    row.expense_total += ex.amount
  }
  const list = [...rows.values()]
  for (const r of list) r.balance = r.paid_total - r.expense_total
  list.sort((a, b) => (a.key < b.key ? 1 : a.key > b.key ? -1 : 0))
  if (group === 'event') list.sort((a, b) => (a.loose ? 1 : b.loose ? -1 : a.key < b.key ? 1 : -1))
  return list
}

export function sumReport(list) {
  const t = { events: 0, prereg_people: 0, attended_people: 0, walkin_people: 0, absent_people: 0, due_total: 0, paid_total: 0, unpaid_total: 0, expense_total: 0, balance: 0 }
  for (const r of list) for (const k of Object.keys(t)) t[k] += r[k]
  return t
}

// ---------- CSV ----------
export function csvCell(v) {
  let s = v === null || v === undefined ? '' : String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}` // 表計算ソフトの数式インジェクション対策
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(columns, rows) {
  const head = columns.map(c => csvCell(c.label)).join(',')
  const body = rows.map(r => columns.map(c => csvCell(c.get(r))).join(','))
  return '﻿' + [head, ...body].join('\r\n') + '\r\n'
}
