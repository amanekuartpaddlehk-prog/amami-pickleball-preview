'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ApiError, ATT_LABEL, fmtDate, jstToday, PAY_LABEL, signedYen, STATUS_LABEL, yen,
  type Reg, type SportsEvent, type Summary,
} from '../_lib/api'
import { Alert, Sheet, Stepper } from '../_components/ui'
import { useAdmin, errMessage } from './AdminContext'

interface Detail {
  event: SportsEvent
  registrations: Reg[]
  summary: Summary
}
interface EventListItem {
  event: SportsEvent
  summary: Summary
}
type Filter = 'all' | 'pending' | 'unpaid' | 'absent'

export default function Reception({ eventId, setEventId }: { eventId: number | null; setEventId: (id: number) => void }) {
  const { call, toast } = useAdmin()
  const [events, setEvents] = useState<EventListItem[] | null>(null)
  const [detail, setDetail] = useState<Detail | null>(null)
  const [err, setErr] = useState('')
  const [busyId, setBusyId] = useState<number | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [edit, setEdit] = useState<Reg | null>(null)
  const [adding, setAdding] = useState(false)
  const [showCancelled, setShowCancelled] = useState(false)

  // 開催の一覧（今後を日付順 → 過去を新しい順）
  useEffect(() => {
    call<{ events: EventListItem[] }>('/api/sports/admin/events?scope=all')
      .then(r => {
        const today = jstToday()
        const up = r.events.filter(e => e.event.event_date >= today && e.event.status !== 'draft')
        const down = r.events.filter(e => !(e.event.event_date >= today && e.event.status !== 'draft')).reverse()
        const list = [...up, ...down]
        setEvents(list)
        if (eventId === null && list.length) {
          const todayEv = list.find(e => e.event.event_date === today)
          setEventId((todayEv ?? list[0]).event.id)
        }
      })
      .catch(e => setErr(errMessage(e)))
  }, [call]) // eslint-disable-line react-hooks/exhaustive-deps

  const loadDetail = useCallback(async (id: number) => {
    try {
      setDetail(await call<Detail>(`/api/sports/admin/events/${id}`))
      setErr('')
    } catch (e) { setErr(errMessage(e)) }
  }, [call])

  useEffect(() => { if (eventId !== null) { setDetail(null); loadDetail(eventId) } }, [eventId, loadDetail])

  async function act(reg: Reg, body: Record<string, unknown>, okText: string) {
    if (busyId !== null) return
    setBusyId(reg.id)
    try {
      const r = await call<{ registration: Reg; summary: Summary }>(`/api/sports/admin/registrations/${reg.id}`, {
        method: 'PATCH',
        body: { ...body, expected_updated_at: reg.updated_at },
      })
      setDetail(d => d && { ...d, registrations: d.registrations.map(x => (x.id === reg.id ? r.registration : x)), summary: r.summary })
      toast(okText)
      return true
    } catch (e) {
      toast(errMessage(e), 'error')
      if (e instanceof ApiError && e.status === 409 && eventId !== null) loadDetail(eventId)
      return false
    } finally {
      setBusyId(null)
    }
  }

  async function attendAll() {
    if (!detail) return
    try {
      const r = await call<{ updated: number; registrations: Reg[]; summary: Summary }>(`/api/sports/admin/events/${detail.event.id}/bulk`, { method: 'POST', body: { action: 'attend_all' } })
      setDetail(d => d && { ...d, registrations: r.registrations, summary: r.summary })
      toast(r.updated ? `未確認の${r.updated}件を全員出席にしました` : '未確認の方はいません')
    } catch (e) { toast(errMessage(e), 'error') }
  }

  const active = useMemo(() => (detail?.registrations ?? []).filter(r => r.status === 'active'), [detail])
  const cancelled = useMemo(() => (detail?.registrations ?? []).filter(r => r.status !== 'active'), [detail])
  const shown = useMemo(() => active.filter(r => {
    if (filter === 'pending') return r.attendance === 'pending'
    if (filter === 'unpaid') return r.due > r.paid_amount || r.diff > 0
    if (filter === 'absent') return r.attendance === 'absent' || r.attendance === 'partial'
    return true
  }), [active, filter])

  if (err && !detail) return <Alert kind="error">{err}</Alert>
  if (events === null) return <div className="sp-spinner">読み込み中…</div>
  if (events.length === 0) return <div className="sp-card sp-empty">開催予定がありません。「開催」タブで登録してください。</div>

  const s = detail?.summary

  return (
    <div>
      <h1 className="sp-h2">当日受付</h1>
      <label className="sp-field">
        <span className="sp-label">開催を選ぶ</span>
        <select className="sp-select" value={eventId ?? ''} onChange={e => setEventId(Number(e.target.value))}>
          {events.map(({ event }) => (
            <option key={event.id} value={event.id}>
              {fmtDate(event.event_date)} {event.title}{event.status !== 'open' ? `［${STATUS_LABEL[event.status]}］` : ''}
            </option>
          ))}
        </select>
      </label>

      {!detail && <div className="sp-spinner">読み込み中…</div>}
      {detail && s && (
        <>
          {detail.event.status === 'cancelled' && <Alert kind="error">この回は「開催中止」です。請求は発生しません。</Alert>}
          <div className="sp-stats three" aria-label="集計">
            <div className="sp-stat good"><div className="n">{s.attended_people}<small>人</small></div><div className="l">参加</div></div>
            <div className={`sp-stat ${s.absent_people ? 'bad' : ''}`}><div className="n">{s.absent_people}<small>人</small></div><div className="l">欠席</div></div>
            <div className={`sp-stat ${s.pending_people ? 'warn' : ''}`}><div className="n">{s.pending_people}<small>人</small></div><div className="l">未確認</div></div>
            <div className="sp-stat"><div className="n">{s.walkin_people}<small>人</small></div><div className="l">当日追加</div></div>
            <div className="sp-stat good"><div className="n">{s.paid_total.toLocaleString('ja-JP')}<small>円</small></div><div className="l">集金済み</div></div>
            <div className={`sp-stat ${s.unpaid_total ? 'bad' : ''}`}><div className="n">{s.unpaid_total.toLocaleString('ja-JP')}<small>円</small></div><div className="l">未集金</div></div>
          </div>
          <p className="sp-muted sp-small" style={{ margin: '6px 2px 0' }}>
            参加費 1人{yen(detail.event.fee)} ／ 集金予定 {yen(s.due_total)}
            {s.overpaid_total > 0 && <b style={{ color: 'var(--sp-purple)' }}> ／ 過払い(要返金) {yen(s.overpaid_total)}</b>}
          </p>

          <div className="sp-fab-row">
            <button type="button" className="sp-btn lg accent" onClick={() => setAdding(true)}>＋ 当日追加（飛び入り参加）</button>
            <button type="button" className="sp-btn lg ghost" onClick={attendAll} disabled={s.pending_people === 0}>未確認の方を全員出席にする</button>
          </div>

          <div className="sp-chips" role="group" aria-label="絞り込み">
            {([['all', `すべて ${active.length}`], ['pending', '出欠 未確認'], ['unpaid', '未集金'], ['absent', '欠席あり']] as [Filter, string][]).map(([k, label]) => (
              <button key={k} type="button" className="sp-chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>{label}</button>
            ))}
          </div>

          {shown.length === 0 && <div className="sp-card sp-empty">{active.length === 0 ? 'まだ申し込みがありません。' : '該当する方はいません。'}</div>}
          {shown.map(r => (
            <RegCard key={r.id} reg={r} busy={busyId === r.id} act={act} onEdit={() => setEdit(r)} />
          ))}

          {cancelled.length > 0 && (
            <>
              <button type="button" className="sp-link" onClick={() => setShowCancelled(v => !v)}>
                {showCancelled ? '▲' : '▼'} キャンセル {cancelled.length}件
              </button>
              {showCancelled && cancelled.map(r => <RegCard key={r.id} reg={r} busy={busyId === r.id} act={act} onEdit={() => setEdit(r)} />)}
            </>
          )}
        </>
      )}

      {adding && detail && (
        <WalkinSheet
          event={detail.event}
          onClose={() => setAdding(false)}
          onAdded={(reg, summary) => {
            setDetail(d => d && { ...d, registrations: [...d.registrations, reg], summary })
            toast(`${reg.name}さん（${reg.party_size}人）を追加しました`)
          }}
        />
      )}
      {edit && detail && (
        <EditSheet
          reg={edit}
          fee={detail.event.fee}
          onClose={() => setEdit(null)}
          save={async (body, text) => { const ok = await act(edit, body, text); if (ok) setEdit(null) }}
        />
      )}
    </div>
  )
}

function RegCard({ reg, busy, act, onEdit }: { reg: Reg; busy: boolean; act: (r: Reg, b: Record<string, unknown>, t: string) => Promise<boolean | undefined>; onEdit: () => void }) {
  const isCancelled = reg.status !== 'active'
  const cls = ['sp-reg', `pay-${isCancelled ? 'not_required' : reg.pay_status}`, reg.attendance === 'absent' ? 'absent' : '', isCancelled ? 'cancelled' : ''].join(' ')
  const attended = reg.attended_count
  const stepValue = attended ?? reg.party_size
  const canPay = !isCancelled && reg.due > reg.paid_amount

  return (
    <article className={cls} aria-label={`${reg.name}さん`}>
      <div className="sp-reg-top">
        <h3 className="sp-reg-name">{reg.name}</h3>
        <button type="button" className="sp-btn sm ghost" onClick={onEdit}>編集</button>
      </div>
      <div className="sp-reg-tags">
        <span className={`sp-badge ${reg.source}`}>{reg.source === 'walkin' ? '当日追加' : '事前申込'}</span>
        {!isCancelled && <span className={`sp-badge att-${reg.attendance}`}>{ATT_LABEL[reg.attendance]}</span>}
        {isCancelled ? <span className="sp-badge cancelled">キャンセル{reg.cancelled_by === 'participant' ? '(本人)' : ''}</span> : <span className={`sp-badge pay-${reg.pay_status}`}>{PAY_LABEL[reg.pay_status]}</span>}
      </div>
      <div className="sp-muted" style={{ fontSize: '.9rem' }}>
        {reg.source === 'prereg' ? <>申込 <b>{reg.party_size}人</b> → 参加 <b>{attended === null ? '未確認' : `${attended}人`}</b>{reg.absent > 0 && <b style={{ color: 'var(--sp-red)' }}>（欠席{reg.absent}人）</b>}</> : <>参加 <b>{attended}人</b></>}
      </div>

      {isCancelled ? (
        <div className="sp-reg-line">
          {reg.paid_amount > 0 && <span className="sp-diff plus">受取済み {yen(reg.paid_amount)}（要返金）</span>}
          <button type="button" className="sp-btn sm ghost" disabled={busy} onClick={() => act(reg, { action: 'restore' }, `${reg.name}さんのキャンセルを取り消しました`)}>キャンセルを取り消す</button>
        </div>
      ) : (
        <>
          <div className="sp-reg-line">
            {reg.source === 'prereg' && (
              <div className="sp-seg" role="group" aria-label="出欠">
                <button type="button" className={reg.attendance === 'present' ? 'on-present' : ''} disabled={busy} onClick={() => act(reg, { action: 'mark_present' }, `${reg.name}さん 出席`)}>出席</button>
                <button type="button" className={reg.attendance === 'absent' ? 'on-absent' : ''} disabled={busy} onClick={() => act(reg, { action: 'mark_absent' }, `${reg.name}さん 欠席`)}>欠席</button>
              </div>
            )}
            {(reg.party_size > 1 || reg.source === 'walkin') && (
              <div className="sp-row">
                <span className="sp-muted sp-small">参加人数</span>
                <Stepper small label="参加人数" value={stepValue} min={reg.source === 'walkin' ? 1 : 0} max={reg.source === 'walkin' ? 50 : reg.party_size}
                  onChange={n => !busy && act(reg, { attended_count: n }, `${reg.name}さん 参加${n}人`)} />
              </div>
            )}
          </div>

          <div className="sp-reg-line">
            <div className="sp-reg-money">
              請求 <b>{yen(reg.due)}</b>{attended === null && reg.due > 0 && <span className="sp-muted sp-small">（予定）</span>}
              <span className="sp-muted"> ／ 受取 </span><b>{yen(reg.paid_amount)}</b>
              {reg.diff !== 0 && <div className={`sp-diff ${reg.diff > 0 ? 'plus' : 'minus'}`}>{reg.diff > 0 ? `過払い ${signedYen(reg.diff)}（要返金）` : `不足 ${yen(-reg.diff)}`}</div>}
            </div>
          </div>
          <div className="sp-reg-line">
            {canPay && <button type="button" className="sp-btn ok grow" style={{ flex: 1 }} disabled={busy} onClick={() => act(reg, { action: 'mark_paid' }, `${reg.name}さん ${yen(reg.due)} 受け取りました`)}>支払済みにする（{yen(reg.due)}）</button>}
            {!canPay && reg.paid_amount > 0 && reg.diff === 0 && <span className="sp-badge pay-paid" style={{ fontSize: '.95rem', padding: '6px 14px' }}>✓ 支払済み {yen(reg.paid_amount)}</span>}
            {reg.paid_amount > 0 && reg.diff === 0 && <button type="button" className="sp-btn sm ghost" disabled={busy} onClick={() => act(reg, { action: 'mark_unpaid' }, `${reg.name}さんを未払いに戻しました`)}>未払いに戻す</button>}
            {reg.diff > 0 && <button type="button" className="sp-btn sm ghost" onClick={onEdit}>返金・金額を直す</button>}
          </div>
        </>
      )}
    </article>
  )
}

function WalkinSheet({ event, onClose, onAdded }: { event: SportsEvent; onClose: () => void; onAdded: (r: Reg, s: Summary) => void }) {
  const { call } = useAdmin()
  const [name, setName] = useState('')
  const [n, setN] = useState(1)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    if (!name.trim()) { setErr('お名前を入力してください。'); return }
    setBusy(true)
    try {
      const r = await call<{ registration: Reg; summary: Summary }>(`/api/sports/admin/events/${event.id}/registrations`, { method: 'POST', body: { name: name.trim(), party_size: n, source: 'walkin' } })
      onAdded(r.registration, r.summary)
      onClose()
    } catch (e2) { setErr(errMessage(e2)) } finally { setBusy(false) }
  }

  return (
    <Sheet title="当日追加（飛び入り参加）" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        {err && <Alert kind="error">{err}</Alert>}
        <label className="sp-field">
          <span className="sp-label">お名前</span>
          <input className="sp-input" value={name} onChange={e => setName(e.target.value)} maxLength={40} autoFocus enterKeyHint="done" />
        </label>
        <div className="sp-field">
          <span className="sp-label">参加人数</span>
          <Stepper value={n} min={1} max={50} onChange={setN} label="参加人数" />
        </div>
        <div className="sp-total"><div className="calc">{yen(event.fee)} × {n}人</div><div className="sum">{yen(event.fee * n)}</div></div>
        <p className="sp-muted sp-small" style={{ textAlign: 'center' }}>「出席」の状態で追加します。</p>
        <button type="submit" className="sp-btn lg block accent" disabled={busy}>{busy ? '追加中…' : '追加する'}</button>
      </form>
    </Sheet>
  )
}

function EditSheet({ reg, fee, onClose, save }: { reg: Reg; fee: number; onClose: () => void; save: (body: Record<string, unknown>, okText: string) => Promise<void> }) {
  const [name, setName] = useState(reg.name)
  const [party, setParty] = useState(reg.party_size)
  const [att, setAtt] = useState<string>(reg.attended_count === null ? '' : String(reg.attended_count))
  const [paid, setPaid] = useState(String(reg.paid_amount))
  const [waived, setWaived] = useState(!!reg.waived)
  const [note, setNote] = useState(reg.note)
  const [err, setErr] = useState('')
  const isWalkin = reg.source === 'walkin'
  const paidNum = paid.trim() === '' ? NaN : Number(paid)
  const attNum = att === '' ? null : Number(att)
  const billable = attNum ?? party
  const due = waived ? 0 : billable * fee

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) { setErr('お名前を入力してください。'); return }
    if (!Number.isInteger(paidNum) || paidNum < 0) { setErr('受取金額は0以上の整数で入力してください。'); return }
    const body: Record<string, unknown> = {}
    if (name.trim() !== reg.name) body.name = name.trim()
    if (party !== reg.party_size) body.party_size = party
    if (attNum !== reg.attended_count) body.attended_count = attNum
    if (paidNum !== reg.paid_amount) body.paid_amount = paidNum
    if (waived !== !!reg.waived) body.waived = waived
    if (note !== reg.note) body.note = note
    if (Object.keys(body).length === 0) { onClose(); return }
    save(body, `${name.trim()}さんの内容を保存しました`)
  }

  return (
    <Sheet title={`${reg.name}さんの編集`} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        {err && <Alert kind="error">{err}</Alert>}
        <label className="sp-field"><span className="sp-label">お名前</span><input className="sp-input" value={name} onChange={e => setName(e.target.value)} maxLength={40} /></label>
        {!isWalkin && (
          <>
            <div className="sp-field"><span className="sp-label">申込人数</span><Stepper value={party} min={1} max={50} onChange={n => { setParty(n); if (attNum !== null && attNum > n) setAtt(String(n)) }} label="申込人数" /></div>
            <label className="sp-field">
              <span className="sp-label">実際の参加人数</span>
              <select className="sp-select" value={att} onChange={e => setAtt(e.target.value)}>
                <option value="">未確認</option>
                {Array.from({ length: party + 1 }, (_, i) => <option key={i} value={i}>{i}人{i === 0 ? '（全員欠席）' : i === party ? '（全員出席）' : ''}</option>)}
              </select>
            </label>
          </>
        )}
        {isWalkin && (
          <div className="sp-field"><span className="sp-label">参加人数</span><Stepper value={attNum ?? party} min={1} max={50} onChange={n => { setParty(n); setAtt(String(n)) }} label="参加人数" /></div>
        )}
        <div className="sp-total"><div className="calc">請求額（{yen(fee)} × {billable}人{waived ? '・支払い不要' : ''}）</div><div className="sum">{yen(due)}</div></div>
        <label className="sp-field">
          <span className="sp-label">実際に受け取った金額（円）</span>
          <input className="sp-input num" inputMode="numeric" pattern="[0-9]*" value={paid} onChange={e => setPaid(e.target.value.replace(/[^0-9]/g, ''))} />
          <div className="sp-row" style={{ marginTop: 8 }}>
            <button type="button" className="sp-btn sm ghost" onClick={() => setPaid(String(due))}>請求額と同じ</button>
            <button type="button" className="sp-btn sm ghost" onClick={() => setPaid('0')}>0円（未払い／返金済み）</button>
          </div>
          {Number.isInteger(paidNum) && paidNum !== due && <div className={`sp-diff ${paidNum > due ? 'plus' : 'minus'}`} style={{ marginTop: 6 }}>{paidNum > due ? `過払い ${signedYen(paidNum - due)}（要返金）` : `不足 ${yen(due - paidNum)}`}</div>}
        </label>
        <label className="sp-check"><input type="checkbox" checked={waived} onChange={e => setWaived(e.target.checked)} />支払い不要（免除）</label>
        <label className="sp-field"><span className="sp-label">メモ</span><input className="sp-input" value={note} onChange={e => setNote(e.target.value)} maxLength={200} /></label>
        <button type="submit" className="sp-btn lg block">保存する</button>
        <div className="sp-row" style={{ marginTop: 12, justifyContent: 'center' }}>
          {reg.status === 'active' ? (
            <button type="button" className="sp-btn danger" onClick={() => { if (window.confirm(`${reg.name}さんの申し込みをキャンセル扱いにしますか？`)) save({ action: 'cancel' }, `${reg.name}さんをキャンセルにしました`) }}>キャンセル扱いにする</button>
          ) : (
            <button type="button" className="sp-btn ghost" onClick={() => save({ action: 'restore' }, `${reg.name}さんのキャンセルを取り消しました`)}>キャンセルを取り消す</button>
          )}
        </div>
      </form>
    </Sheet>
  )
}
