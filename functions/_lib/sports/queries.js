// 定期スポーツ活動：共通クエリ・入力検証（管理API/公開APIで共用）
import {
  fail, cleanText, toInt, isValidDate, isValidTime, isValidDateTime,
} from './util.js'
import { REG_COLUMNS, withComputed, summarize } from './calc.js'

export const EVENT_STATUSES = ['draft', 'open', 'closed', 'cancelled', 'finished']

export async function getEvent(db, id) {
  const n = Number(id)
  if (!Number.isInteger(n) || n < 1) fail(404, '開催予定が見つかりません。', 'not_found')
  const e = await db.prepare('SELECT * FROM sports_events WHERE id = ?').bind(n).first()
  if (!e) fail(404, '開催予定が見つかりません。', 'not_found')
  return e
}

export async function listRegs(db, eventId) {
  const { results } = await db
    .prepare(`SELECT ${REG_COLUMNS} FROM sports_registrations WHERE event_id = ? ORDER BY id`)
    .bind(eventId).all()
  return results
}

export async function expenseTotalForEvent(db, eventId) {
  const r = await db.prepare('SELECT COALESCE(SUM(amount), 0) AS t FROM sports_expenses WHERE event_id = ?').bind(eventId).first()
  return r.t
}

// 開催1件ぶんの 申込一覧(計算済み) と 集計
export async function eventDetail(db, event) {
  const regs = (await listRegs(db, event.id)).map(r => withComputed(r, event))
  const summary = summarize(regs, event, await expenseTotalForEvent(db, event.id))
  return { event, registrations: regs, summary }
}

// 全開催を 申込・支出つきで読み込む（ダッシュボード/レポート/CSV用。データ量は小さい前提）
export async function loadEventRows(db, { from = null, to = null } = {}) {
  let sql = 'SELECT * FROM sports_events'
  const params = []
  const where = []
  if (from) { where.push('event_date >= ?'); params.push(from) }
  if (to) { where.push('event_date <= ?'); params.push(to) }
  if (where.length) sql += ' WHERE ' + where.join(' AND ')
  sql += ' ORDER BY event_date, start_time, id'
  const events = (await db.prepare(sql).bind(...params).all()).results

  const regsByEvent = new Map()
  const regs = (await db.prepare(`SELECT ${REG_COLUMNS} FROM sports_registrations ORDER BY id`).all()).results
  for (const r of regs) {
    if (!regsByEvent.has(r.event_id)) regsByEvent.set(r.event_id, [])
    regsByEvent.get(r.event_id).push(r)
  }
  const expByEvent = new Map()
  const exps = (await db.prepare('SELECT * FROM sports_expenses ORDER BY expense_date, id').all()).results
  for (const x of exps) {
    if (x.event_id === null) continue
    if (!expByEvent.has(x.event_id)) expByEvent.set(x.event_id, [])
    expByEvent.get(x.event_id).push(x)
  }
  return events.map(event => {
    const computed = (regsByEvent.get(event.id) || []).map(r => withComputed(r, event))
    const expenses = expByEvent.get(event.id) || []
    const expenseTotal = expenses.reduce((t, x) => t + x.amount, 0)
    return { event, regs: computed, expenses, summary: summarize(computed, event, expenseTotal) }
  })
}

export async function getSetting(db, key, fallback = null) {
  const r = await db.prepare('SELECT value FROM sports_settings WHERE key = ?').bind(key).first()
  return r ? r.value : fallback
}

export async function setSetting(db, key, value, now) {
  await db
    .prepare(
      'INSERT INTO sports_settings (key, value, updated_at) VALUES (?, ?, ?) ' +
        'ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
    )
    .bind(key, String(value), now).run()
}

export async function getOpeningBalance(db) {
  const v = await getSetting(db, 'opening_balance', '0')
  const note = await getSetting(db, 'opening_balance_note', '')
  return { amount: Number(v) || 0, note }
}

// 開催情報の入力検証（新規・更新とも全項目を検証する）
export function parseEventFields(src) {
  const title = cleanText(src.title, { field: 'イベント名', max: 60 })
  if (!isValidDate(src.event_date)) fail(400, '開催日を正しく入力してください。', 'invalid')
  if (!isValidTime(src.start_time)) fail(400, '開始時間を正しく入力してください。', 'invalid')
  if (!isValidTime(src.end_time)) fail(400, '終了時間を正しく入力してください。', 'invalid')
  if (src.end_time <= src.start_time) fail(400, '終了時間は開始時間より後にしてください。', 'invalid')
  const location = cleanText(src.location, { field: '開催場所', max: 80 })
  const fee = toInt(src.fee, { field: '参加費', min: 0, max: 100000 })
  const capacity = toInt(src.capacity, { field: '定員', min: 1, max: 1000, required: false })
  let deadline_at = src.deadline_at === '' || src.deadline_at === undefined ? null : src.deadline_at
  if (deadline_at !== null) {
    if (!isValidDateTime(deadline_at)) fail(400, '申し込み締切の日時を正しく入力してください。', 'invalid')
    if (deadline_at > `${src.event_date}T${src.end_time}`) fail(400, '申し込み締切は開催終了より前にしてください。', 'invalid')
  }
  const note = cleanText(src.note, { field: '備考', max: 500, required: false, multiline: true })
  return { title, event_date: src.event_date, start_time: src.start_time, end_time: src.end_time, location, fee, capacity, deadline_at, note }
}

export function parseStatus(v, { allowed = EVENT_STATUSES } = {}) {
  if (typeof v !== 'string' || !allowed.includes(v)) fail(400, '状態の指定が正しくありません。', 'invalid')
  return v
}

export function publicEvent(e, registeredPeople) {
  return {
    id: e.id, title: e.title, event_date: e.event_date, start_time: e.start_time, end_time: e.end_time,
    location: e.location, fee: e.fee, capacity: e.capacity, deadline_at: e.deadline_at, note: e.note,
    status: e.status, registered: registeredPeople,
  }
}

export async function registeredPeople(db, eventId) {
  const r = await db
    .prepare("SELECT COALESCE(SUM(party_size), 0) AS n FROM sports_registrations WHERE event_id = ? AND status = 'active'")
    .bind(eventId).first()
  return r.n
}
