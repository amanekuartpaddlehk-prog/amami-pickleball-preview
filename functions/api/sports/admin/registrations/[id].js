// 申込1件の更新：名前・申込人数・参加人数(出欠)・受取金額・支払い不要・キャンセル
// 受取金額(paid_amount)は管理者の操作でのみ変わる。人数や出欠を直しても自動では動かない（過不足は diff で表示）。
import {
  wrap, json, fail, getDb, readJson, cleanText, toInt, nameKey, nowIso, auditStmtIfChanged,
} from '../../../../_lib/sports/util.js'
import { REG_COLUMNS, computeReg } from '../../../../_lib/sports/calc.js'
import { getEvent, eventDetail } from '../../../../_lib/sports/queries.js'

const ACTIONS = ['mark_present', 'mark_absent', 'reset_attendance', 'mark_paid', 'mark_unpaid', 'cancel', 'restore']
const yen = n => `${n.toLocaleString('ja-JP')}円`
const att = v => (v === null ? '未確認' : `${v}人`)

export const onRequestPatch = wrap(async (ctx) => {
  const db = getDb(ctx)
  const id = Number(ctx.params.id)
  if (!Number.isInteger(id) || id < 1) fail(404, '申し込みが見つかりません。', 'not_found')
  const reg = await db.prepare('SELECT * FROM sports_registrations WHERE id = ?').bind(id).first()
  if (!reg) fail(404, '申し込みが見つかりません。', 'not_found')
  const event = await getEvent(db, reg.event_id)
  const body = await readJson(ctx.request, 3000)

  // 画面が古い（他の端末で更新済み）場合は上書きしない
  if (body.expected_updated_at !== undefined && body.expected_updated_at !== reg.updated_at) {
    fail(409, '他の端末で更新されています。画面を更新してからもう一度操作してください。', 'conflict')
  }
  if (body.action !== undefined && !ACTIONS.includes(body.action)) fail(400, '操作の指定が正しくありません。', 'invalid')

  const next = { ...reg }
  if ('name' in body) {
    next.name = cleanText(body.name, { field: 'お名前', max: 40 })
    next.name_key = nameKey(next.name)
  }
  if ('party_size' in body) next.party_size = toInt(body.party_size, { field: '申込人数', min: 1, max: 50 })
  if ('attended_count' in body) next.attended_count = toInt(body.attended_count, { field: '参加人数', min: 0, max: 50, required: false })
  if ('paid_amount' in body) next.paid_amount = toInt(body.paid_amount, { field: '受取金額', min: 0, max: 10000000 })
  if ('waived' in body) next.waived = body.waived ? 1 : 0
  if ('note' in body) next.note = cleanText(body.note, { field: 'メモ', max: 200, required: false })

  switch (body.action) {
    case 'mark_present': next.attended_count = next.party_size; break
    case 'mark_absent': next.attended_count = 0; break
    case 'reset_attendance': next.attended_count = null; break
    case 'cancel': next.status = 'cancelled'; next.cancelled_by = 'admin'; break
    case 'restore': next.status = 'active'; next.cancelled_by = null; break
    default: break
  }

  // 当日追加は「申込人数 = 参加人数」で常にそろえる
  if (next.source === 'walkin') {
    const v = next.attended_count !== null && ('attended_count' in body || body.action) ? next.attended_count : next.party_size
    next.party_size = Math.max(1, v)
    next.attended_count = Math.max(1, v)
    if (body.action === 'mark_absent' || (('attended_count' in body) && body.attended_count === 0)) {
      fail(400, '当日追加の方を欠席にはできません。取り消す場合は「キャンセル」にしてください。', 'invalid')
    }
  } else if (next.attended_count !== null && next.attended_count > next.party_size) {
    fail(400, `参加人数が申込人数(${next.party_size}人)を超えています。先に申込人数を変更するか、「当日追加」で登録してください。`, 'invalid')
  }

  // 「支払済み」= 現在の請求額を全額受取済みにする（出欠・人数の変更を反映したあとの金額）
  if (body.action === 'mark_paid') next.paid_amount = computeReg(next, event).due
  if (body.action === 'mark_unpaid') next.paid_amount = 0

  const keys = ['name', 'party_size', 'attended_count', 'paid_amount', 'waived', 'status', 'note']
  const changed = keys.filter(k => next[k] !== reg[k])
  if (changed.length === 0) {
    const d = await eventDetail(db, event)
    return json({ ok: true, unchanged: true, registration: d.registrations.find(r => r.id === id), summary: d.summary })
  }

  const parts = []
  const label = {
    name: v => `お名前 ${reg.name}→${v}`,
    party_size: v => `申込人数 ${reg.party_size}→${v}人`,
    attended_count: v => `参加人数 ${att(reg.attended_count)}→${att(v)}`,
    paid_amount: v => `受取金額 ${yen(reg.paid_amount)}→${yen(v)}`,
    waived: v => `支払い不要 ${v ? 'あり' : 'なし'}`,
    status: v => (v === 'cancelled' ? 'キャンセル' : 'キャンセル取消'),
    note: () => 'メモ変更',
  }
  for (const k of changed) parts.push(label[k](next[k]))
  const pick = r => Object.fromEntries(keys.map(k => [k, r[k]]))
  const ts = nowIso()

  const [res] = await db.batch([
    db
      .prepare(
        'UPDATE sports_registrations SET name = ?, name_key = ?, party_size = ?, attended_count = ?, paid_amount = ?, waived = ?, status = ?, cancelled_by = ?, note = ?, updated_at = ? WHERE id = ? AND updated_at = ?'
      )
      .bind(next.name, next.name_key, next.party_size, next.attended_count, next.paid_amount, next.waived, next.status, next.cancelled_by, next.note, ts, id, reg.updated_at),
    auditStmtIfChanged(db, {
      action: changed.includes('paid_amount') ? 'payment' : changed.includes('attended_count') ? 'attendance' : 'registration_update',
      entityType: 'registration', entityId: id, eventId: event.id,
      summary: `「${next.name}」${parts.join('、')}`, before: pick(reg), after: pick(next),
    }),
  ])
  if (res.meta.changes === 0) fail(409, '他の端末で更新されています。画面を更新してからもう一度操作してください。', 'conflict')

  const d = await eventDetail(db, event)
  return json({ ok: true, registration: d.registrations.find(r => r.id === id), summary: d.summary })
})
