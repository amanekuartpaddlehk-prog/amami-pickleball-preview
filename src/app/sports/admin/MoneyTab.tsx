'use client'

import { useCallback, useEffect, useState } from 'react'
import { addDaysStr, fmtDate, jstToday, yen, type SportsEvent } from '../_lib/api'
import { Alert, Sheet } from '../_components/ui'
import { useAdmin, errMessage } from './AdminContext'

type Group = 'event' | 'month' | 'year'
interface Row {
  key: string; title?: string; date?: string; loose?: boolean; events: number; prereg_people: number; attended_people: number; walkin_people: number
  absent_people: number; due_total: number; paid_total: number; unpaid_total: number; expense_total: number; balance: number
}
interface Report {
  rows: Row[]
  totals: Omit<Row, 'key'>
  cumulative: { paid_total: number; unpaid_total: number; overpaid_total: number; expense_total: number; opening_balance: number; balance: number; cumulative_balance: number }
}
interface Expense { id: number; event_id: number | null; expense_date: string; title: string; amount: number; note: string; event_title: string | null; event_date: string | null }

const PRESETS = ['体育館利用料', '備品購入費', 'その他経費']

function rowLabel(r: Row, group: Group): string {
  if (group === 'event') return r.loose ? '開催に紐づかない支出' : `${fmtDate(r.date ?? '', true)} ${r.title ?? ''}`
  if (group === 'month') { const [y, m] = r.key.split('-'); return `${y}年${Number(m)}月` }
  return `${r.key}年`
}

export default function MoneyTab() {
  const { call, toast } = useAdmin()
  const today = jstToday()
  const [group, setGroup] = useState<Group>('month')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [report, setReport] = useState<Report | null>(null)
  const [expenses, setExpenses] = useState<Expense[] | null>(null)
  const [err, setErr] = useState('')
  const [exp, setExp] = useState<Expense | 'new' | null>(null)

  const qs = useCallback((extra = '') => `${from ? `&from=${from}` : ''}${to ? `&to=${to}` : ''}${extra}`, [from, to])

  const load = useCallback(async () => {
    try {
      const [r, x] = await Promise.all([
        call<Report>(`/api/sports/admin/reports?group=${group}${qs()}`),
        call<{ expenses: Expense[] }>(`/api/sports/admin/expenses?${qs().slice(1)}`),
      ])
      setReport(r); setExpenses(x.expenses); setErr('')
    } catch (e) { setErr(errMessage(e)) }
  }, [call, group, qs])
  useEffect(() => { load() }, [load])

  const csv = (type: string) => `/api/sports/admin/export?type=${type}${qs()}`

  return (
    <div className="sp-stack">
      <h1 className="sp-h2">会計・履歴</h1>
      {err && <Alert kind="error">{err}</Alert>}

      <section className="sp-card">
        <h3 className="sp-h3">期間と集計の単位</h3>
        <div className="sp-chips" role="group" aria-label="集計の単位">
          {([['month', '月別'], ['year', '年別'], ['event', '開催日別']] as [Group, string][]).map(([k, l]) => (
            <button key={k} type="button" className="sp-chip" aria-pressed={group === k} onClick={() => setGroup(k)}>{l}</button>
          ))}
        </div>
        <div className="sp-row" style={{ alignItems: 'flex-end' }}>
          <label className="sp-field sp-grow" style={{ marginBottom: 0 }}><span className="sp-label">開始日</span><input className="sp-input" type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
          <label className="sp-field sp-grow" style={{ marginBottom: 0 }}><span className="sp-label">終了日</span><input className="sp-input" type="date" value={to} onChange={e => setTo(e.target.value)} /></label>
        </div>
        <div className="sp-row" style={{ marginTop: 10 }}>
          <button type="button" className="sp-btn sm ghost" onClick={() => { setFrom(`${today.slice(0, 7)}-01`); setTo(today) }}>今月</button>
          <button type="button" className="sp-btn sm ghost" onClick={() => { setFrom(`${today.slice(0, 4)}-01-01`); setTo(`${today.slice(0, 4)}-12-31`) }}>今年</button>
          <button type="button" className="sp-btn sm ghost" onClick={() => { setFrom(addDaysStr(today, -90)); setTo(today) }}>直近3か月</button>
          <button type="button" className="sp-btn sm ghost" onClick={() => { setFrom(''); setTo('') }}>全期間</button>
        </div>
      </section>

      {!report && !err && <div className="sp-spinner">読み込み中…</div>}
      {report && (
        <>
          <section className="sp-card">
            <h3 className="sp-h3">この期間の合計</h3>
            <div className="sp-stats">
              <div className="sp-stat good"><div className="n">{report.totals.paid_total.toLocaleString('ja-JP')}<small>円</small></div><div className="l">収入（集金済み）</div></div>
              <div className="sp-stat"><div className="n">{report.totals.expense_total.toLocaleString('ja-JP')}<small>円</small></div><div className="l">支出</div></div>
              <div className={`sp-stat wide ${report.totals.balance < 0 ? 'bad' : 'good'}`}><div className="n">{report.totals.balance.toLocaleString('ja-JP')}<small>円</small></div><div className="l">収支</div></div>
              <div className="sp-stat"><div className="n">{report.totals.attended_people}<small>人</small></div><div className="l">延べ参加人数</div></div>
              <div className={`sp-stat ${report.totals.unpaid_total ? 'bad' : ''}`}><div className="n">{report.totals.unpaid_total.toLocaleString('ja-JP')}<small>円</small></div><div className="l">未集金</div></div>
            </div>
            <p className="sp-muted sp-small" style={{ marginBottom: 0 }}>
              累計（全期間）：初期繰越金 {yen(report.cumulative.opening_balance)} ＋ 収入 {yen(report.cumulative.paid_total)} − 支出 {yen(report.cumulative.expense_total)} ＝ <b>累計収支 {yen(report.cumulative.cumulative_balance)}</b>
              {report.cumulative.overpaid_total > 0 && <> ／ <b style={{ color: 'var(--sp-purple)' }}>過払い(要返金) {yen(report.cumulative.overpaid_total)}</b></>}
            </p>
          </section>

          <section className="sp-card">
            <h3 className="sp-h3">{group === 'event' ? '開催日別' : group === 'month' ? '月別' : '年別'}の収支</h3>
            {report.rows.length === 0 && <div className="sp-empty">この期間のデータはありません。</div>}
            {report.rows.map(r => (
              <div className="sp-list-item" key={r.key} style={{ alignItems: 'flex-start' }}>
                <div className="sp-grow">
                  <b>{rowLabel(r, group)}</b>
                  <div className="sp-muted sp-small">
                    {!r.loose && <>参加{r.attended_people}人{r.walkin_people > 0 && `（当日追加${r.walkin_people}`}{r.walkin_people > 0 && '）'}{r.absent_people > 0 && `・欠席${r.absent_people}人`}・</>}
                    収入{yen(r.paid_total)}・支出{yen(r.expense_total)}{r.unpaid_total > 0 && <b style={{ color: 'var(--sp-red)' }}>・未集金{yen(r.unpaid_total)}</b>}
                  </div>
                </div>
                <span className={`sp-amount ${r.balance < 0 ? 'minus' : 'plus'}`}>{yen(r.balance)}</span>
              </div>
            ))}
          </section>
        </>
      )}

      <section className="sp-card">
        <div className="sp-row between" style={{ marginBottom: 8 }}>
          <h3 className="sp-h3" style={{ margin: 0 }}>支出</h3>
          <button type="button" className="sp-btn sm accent" onClick={() => setExp('new')}>＋ 支出を登録</button>
        </div>
        {expenses?.length === 0 && <div className="sp-empty">この期間の支出はありません。</div>}
        {expenses?.map(x => (
          <div className="sp-list-item" key={x.id}>
            <div className="sp-grow">
              <b>{x.title}</b>
              <div className="sp-muted sp-small">{fmtDate(x.expense_date, true)}{x.event_title ? `・${x.event_title}(${x.event_date ? fmtDate(x.event_date) : ''})` : '・開催に紐づかない'}{x.note && `・${x.note}`}</div>
            </div>
            <span className="sp-amount">{yen(x.amount)}</span>
            <button type="button" className="sp-btn sm ghost" onClick={() => setExp(x)}>編集</button>
          </div>
        ))}
      </section>

      <section className="sp-card">
        <h3 className="sp-h3">CSV出力（この期間）</h3>
        <div className="sp-row">
          <a className="sp-btn sm ghost" href={csv('events')} download>開催ごとの集計</a>
          <a className="sp-btn sm ghost" href={csv('registrations')} download>参加者の明細</a>
          <a className="sp-btn sm ghost" href={csv('expenses')} download>支出の明細</a>
        </div>
      </section>

      {exp && <ExpenseSheet exp={exp === 'new' ? null : exp} onClose={() => setExp(null)} onSaved={() => { setExp(null); toast('保存しました'); load() }} />}
    </div>
  )
}

function ExpenseSheet({ exp, onClose, onSaved }: { exp: Expense | null; onClose: () => void; onSaved: () => void }) {
  const { call, toast } = useAdmin()
  const [events, setEvents] = useState<SportsEvent[]>([])
  const [eventId, setEventId] = useState<string>(exp?.event_id != null ? String(exp.event_id) : '')
  const [date, setDate] = useState(exp?.expense_date ?? jstToday())
  const [title, setTitle] = useState(exp?.title ?? '')
  const [amount, setAmount] = useState(exp ? String(exp.amount) : '')
  const [note, setNote] = useState(exp?.note ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    call<{ events: { event: SportsEvent }[] }>('/api/sports/admin/events?scope=all').then(r => {
      const list = r.events.map(e => e.event).reverse()
      setEvents(list)
      if (!exp) {
        const t = jstToday()
        const near = list.filter(e => e.event_date <= t)[0] ?? list[list.length - 1]
        if (near) { setEventId(String(near.id)); setDate(near.event_date <= t ? near.event_date : t) }
      }
    }).catch(() => undefined)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true); setErr('')
    const body = { event_id: eventId === '' ? null : Number(eventId), expense_date: date, title: title.trim(), amount: amount.trim(), note }
    try {
      if (exp) await call(`/api/sports/admin/expenses/${exp.id}`, { method: 'PATCH', body })
      else await call('/api/sports/admin/expenses', { method: 'POST', body })
      onSaved()
    } catch (e2) { setErr(errMessage(e2)) } finally { setBusy(false) }
  }

  async function del() {
    if (!exp || !window.confirm(`支出「${exp.title}」${yen(exp.amount)} を削除しますか？（変更履歴には残ります）`)) return
    try { await call(`/api/sports/admin/expenses/${exp.id}`, { method: 'DELETE' }); toast('削除しました'); onSaved() } catch (e) { setErr(errMessage(e)) }
  }

  return (
    <Sheet title={exp ? '支出を編集' : '支出を登録'} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        {err && <Alert kind="error">{err}</Alert>}
        <label className="sp-field">
          <span className="sp-label">対象の開催</span>
          <select className="sp-select" value={eventId} onChange={e => setEventId(e.target.value)}>
            <option value="">開催に紐づけない（共通の経費）</option>
            {events.map(ev => <option key={ev.id} value={ev.id}>{fmtDate(ev.event_date)} {ev.title}</option>)}
          </select>
        </label>
        <label className="sp-field"><span className="sp-label">日付</span><input className="sp-input" type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
        <div className="sp-field">
          <span className="sp-label">支出内容</span>
          <input className="sp-input" value={title} onChange={e => setTitle(e.target.value)} maxLength={60} />
          <div className="sp-row" style={{ marginTop: 8 }}>{PRESETS.map(p => <button key={p} type="button" className="sp-chip" aria-pressed={title === p} onClick={() => setTitle(p)}>{p}</button>)}</div>
        </div>
        <label className="sp-field"><span className="sp-label">金額（円）</span><input className="sp-input num" inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9]/g, ''))} /></label>
        <label className="sp-field"><span className="sp-label">備考（任意）</span><input className="sp-input" value={note} onChange={e => setNote(e.target.value)} maxLength={200} /></label>
        <button type="submit" className="sp-btn lg block" disabled={busy}>{busy ? '保存中…' : '保存する'}</button>
        {exp && <button type="button" className="sp-btn block danger" style={{ marginTop: 10 }} onClick={del}>この支出を削除</button>}
      </form>
    </Sheet>
  )
}
