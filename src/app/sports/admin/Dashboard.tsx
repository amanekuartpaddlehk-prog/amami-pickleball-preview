'use client'

import { useCallback, useEffect, useState } from 'react'
import { fmtDate, STATUS_LABEL, yen, type SportsEvent, type Summary } from '../_lib/api'
import { useAdmin, errMessage } from './AdminContext'
import { Alert } from '../_components/ui'

interface DashRes {
  today: string
  next_event: { event: SportsEvent; summary: Summary } | null
  upcoming: { id: number; title: string; event_date: string; start_time: string; end_time: string; status: SportsEvent['status']; capacity: number | null; active_people: number }[]
  totals: { paid_total: number; due_total: number; unpaid_total: number; overpaid_total: number; expense_total: number; balance: number; cumulative_balance: number }
  opening_balance: number
}

function Stat({ label, value, unit = '', tone = '', wide = false }: { label: string; value: number; unit?: string; tone?: string; wide?: boolean }) {
  return (
    <div className={`sp-stat ${tone}${wide ? ' wide' : ''}`}>
      <div className="n">{value.toLocaleString('ja-JP')}<small>{unit}</small></div>
      <div className="l">{label}</div>
    </div>
  )
}

export default function Dashboard() {
  const { call, goReception, goTab } = useAdmin()
  const [data, setData] = useState<DashRes | null>(null)
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    try { setData(await call<DashRes>('/api/sports/admin/dashboard')); setErr('') } catch (e) { setErr(errMessage(e)) }
  }, [call])
  useEffect(() => { load() }, [load])

  if (err) return <Alert kind="error">{err}</Alert>
  if (!data) return <div className="sp-spinner">読み込み中…</div>
  const ne = data.next_event

  return (
    <div className="sp-stack">
      <h1 className="sp-h2">ホーム</h1>
      {ne ? (
        <section className="sp-card">
          <div className="sp-row between">
            <span className="sp-muted sp-small">次回の開催</span>
            <span className={`sp-badge ${ne.event.status}`}>{STATUS_LABEL[ne.event.status]}</span>
          </div>
          <h2 className="sp-event-title">{ne.event.title}</h2>
          <ul className="sp-meta">
            <li><span className="k">日時</span><span><b>{fmtDate(ne.event.event_date, true)}</b> {ne.event.start_time}〜{ne.event.end_time}</span></li>
            <li><span className="k">場所</span><span>{ne.event.location}</span></li>
            <li><span className="k">参加費</span><span>1人 {yen(ne.event.fee)}{ne.event.capacity !== null && ` ／ 定員${ne.event.capacity}人`}</span></li>
          </ul>
          <div className="sp-stats">
            <Stat label="申し込み件数" value={ne.summary.registrations} unit="件" />
            <Stat label="申し込み人数" value={ne.summary.prereg_people} unit="人" />
            <Stat label="実際の参加人数" value={ne.summary.attended_people} unit="人" tone="good" />
            <Stat label="当日追加人数" value={ne.summary.walkin_people} unit="人" />
            <Stat label="欠席人数" value={ne.summary.absent_people} unit="人" tone={ne.summary.absent_people ? 'bad' : ''} />
            <Stat label="出欠 未確認" value={ne.summary.pending_people} unit="人" tone={ne.summary.pending_people ? 'warn' : ''} />
            <Stat label="集金予定額" value={ne.summary.due_total} unit="円" />
            <Stat label="集金済み金額" value={ne.summary.paid_total} unit="円" tone="good" />
            <Stat label="未集金金額" value={ne.summary.unpaid_total} unit="円" tone={ne.summary.unpaid_total ? 'bad' : ''} />
            <Stat label="支出金額" value={ne.summary.expense_total} unit="円" />
            <Stat label="この回の収支" value={ne.summary.balance} unit="円" tone={ne.summary.balance < 0 ? 'bad' : 'good'} wide />
          </div>
          <button type="button" className="sp-btn lg block accent" style={{ marginTop: 14 }} onClick={() => goReception(ne.event.id)}>この回の当日受付を開く</button>
        </section>
      ) : (
        <section className="sp-card sp-empty">
          次回の開催予定が登録されていません。
          <button type="button" className="sp-btn block" style={{ marginTop: 12 }} onClick={() => goTab('events')}>開催予定を登録する</button>
        </section>
      )}

      {data.upcoming.length > 1 && (
        <section className="sp-card">
          <h3 className="sp-h3">今後の開催予定</h3>
          {data.upcoming.map(u => (
            <div className="sp-list-item" key={u.id}>
              <div className="sp-grow">
                <b>{fmtDate(u.event_date)}</b> {u.start_time}〜 <span className="sp-muted">{u.title}</span>
                <div className="sp-small sp-muted">申込 {u.active_people}人{u.capacity !== null && ` / 定員${u.capacity}人`}</div>
              </div>
              <span className={`sp-badge ${u.status}`}>{STATUS_LABEL[u.status]}</span>
              <button type="button" className="sp-btn sm ghost" onClick={() => goReception(u.id)}>受付</button>
            </div>
          ))}
        </section>
      )}

      <section className="sp-card">
        <h3 className="sp-h3">累計（全期間）</h3>
        <div className="sp-stats">
          <Stat label="集金済み金額" value={data.totals.paid_total} unit="円" tone="good" />
          <Stat label="支出金額" value={data.totals.expense_total} unit="円" />
          <Stat label="未集金金額（開催済み）" value={data.totals.unpaid_total} unit="円" tone={data.totals.unpaid_total ? 'bad' : ''} />
          <Stat label="初期繰越金" value={data.opening_balance} unit="円" />
          <Stat label="累計収支（繰越金を含む）" value={data.totals.cumulative_balance} unit="円" tone={data.totals.cumulative_balance < 0 ? 'bad' : 'good'} wide />
        </div>
        {data.totals.overpaid_total > 0 && <Alert kind="info">過払い（要返金）が合計 {yen(data.totals.overpaid_total)} あります。当日受付の画面で確認してください。</Alert>}
      </section>
    </div>
  )
}
