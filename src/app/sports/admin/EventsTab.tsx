'use client'

import { useCallback, useEffect, useState } from 'react'
import { addDaysStr, fmtDate, fmtDeadline, jstToday, STATUS_LABEL, yen, type EventStatus, type Reg, type SportsEvent, type Summary } from '../_lib/api'
import { Alert, Sheet, Stepper } from '../_components/ui'
import { useAdmin, errMessage } from './AdminContext'

interface Item {
  event: SportsEvent
  summary: Summary
}
type Scope = 'upcoming' | 'past' | 'all'

const STATUS_CHOICES: { status: EventStatus; label: string; desc: string }[] = [
  { status: 'open', label: '募集を開始する（募集中）', desc: '参加申し込みページに表示され、申し込みできます。' },
  { status: 'closed', label: '募集を終了する（募集終了）', desc: '表示は残りますが、新しい申し込みはできません。' },
  { status: 'cancelled', label: '開催を中止する（開催中止）', desc: '申し込みページに「中止」と表示。参加費は発生しません。' },
  { status: 'finished', label: '開催を終了する（開催終了）', desc: '履歴に移ります。申し込みページには表示されません。' },
  { status: 'draft', label: '準備中に戻す（非公開）', desc: '申し込みページから隠します。' },
]

export default function EventsTab() {
  const { call, toast, goReception } = useAdmin()
  const [scope, setScope] = useState<Scope>('upcoming')
  const [items, setItems] = useState<Item[] | null>(null)
  const [err, setErr] = useState('')
  const [form, setForm] = useState<{ mode: 'create' } | { mode: 'edit'; event: SportsEvent } | null>(null)
  const [copyOf, setCopyOf] = useState<SportsEvent | null>(null)
  const [statusOf, setStatusOf] = useState<SportsEvent | null>(null)
  const [deleteOf, setDeleteOf] = useState<SportsEvent | null>(null)

  const load = useCallback(async () => {
    try {
      const r = await call<{ events: Item[] }>(`/api/sports/admin/events?scope=${scope}`)
      setItems(r.events)
      setErr('')
    } catch (e) { setErr(errMessage(e)) }
  }, [call, scope])
  useEffect(() => { setItems(null); load() }, [load])

  async function changeStatus(ev: SportsEvent, status: EventStatus) {
    if (status === 'cancelled' && !window.confirm(`「${ev.title}」(${fmtDate(ev.event_date)})を開催中止にしますか？`)) return
    try {
      await call(`/api/sports/admin/events/${ev.id}`, { method: 'PATCH', body: { status } })
      toast(`「${STATUS_LABEL[status]}」にしました`)
      setStatusOf(null)
      load()
    } catch (e) { toast(errMessage(e), 'error') }
  }

  return (
    <div>
      <div className="sp-row between" style={{ marginBottom: 8 }}>
        <h1 className="sp-h2" style={{ margin: 0 }}>開催予定</h1>
        <button type="button" className="sp-btn accent" onClick={() => setForm({ mode: 'create' })}>＋ 新規登録</button>
      </div>
      <div className="sp-chips" role="group" aria-label="表示範囲">
        {([['upcoming', '今後'], ['past', '過去の履歴'], ['all', 'すべて']] as [Scope, string][]).map(([k, l]) => (
          <button key={k} type="button" className="sp-chip" aria-pressed={scope === k} onClick={() => setScope(k)}>{l}</button>
        ))}
      </div>
      {err && <Alert kind="error">{err}</Alert>}
      {items === null && !err && <div className="sp-spinner">読み込み中…</div>}
      {items?.length === 0 && <div className="sp-card sp-empty">{scope === 'past' ? '過去の開催はまだありません。' : '開催予定がありません。「新規登録」から追加してください。'}</div>}
      {items?.map(({ event: ev, summary: s }) => (
        <section className="sp-card" key={ev.id}>
          <div className="sp-row between">
            <span className={`sp-badge ${ev.status}`}>{STATUS_LABEL[ev.status]}</span>
            <span className="sp-muted sp-small">申込 {s.active_people}人{ev.capacity !== null && ` / 定員${ev.capacity}人`}</span>
          </div>
          <h2 className="sp-event-title">{ev.title}</h2>
          <ul className="sp-meta">
            <li><span className="k">日時</span><span><b>{fmtDate(ev.event_date, true)}</b> {ev.start_time}〜{ev.end_time}</span></li>
            <li><span className="k">場所</span><span>{ev.location}</span></li>
            <li><span className="k">参加費</span><span>{yen(ev.fee)}</span></li>
            {ev.deadline_at && <li><span className="k">締切</span><span>{fmtDeadline(ev.deadline_at)}</span></li>}
            {scope !== 'upcoming' && <li><span className="k">実績</span><span>参加{s.attended_people}人・集金{yen(s.paid_total)}・支出{yen(s.expense_total)}・収支 <b>{yen(s.balance)}</b></span></li>}
          </ul>
          <div className="sp-row">
            <button type="button" className="sp-btn sm" onClick={() => goReception(ev.id)}>受付を開く</button>
            <button type="button" className="sp-btn sm ghost" onClick={() => setForm({ mode: 'edit', event: ev })}>編集</button>
            <button type="button" className="sp-btn sm ghost" onClick={() => setCopyOf(ev)}>コピーして新規</button>
            <button type="button" className="sp-btn sm ghost" onClick={() => setStatusOf(ev)}>状態を変更</button>
            <button type="button" className="sp-btn sm danger" onClick={() => setDeleteOf(ev)}>削除</button>
          </div>
        </section>
      ))}

      {form && <EventForm mode={form.mode} event={form.mode === 'edit' ? form.event : undefined} onClose={() => setForm(null)} onSaved={() => { setForm(null); load() }} />}
      {deleteOf && <DeleteSheet ev={deleteOf} onClose={() => setDeleteOf(null)} onDone={() => { setDeleteOf(null); load() }} />}
      {copyOf && <CopySheet src={copyOf} onClose={() => setCopyOf(null)} onDone={() => { setCopyOf(null); setScope('upcoming'); load() }} />}
      {statusOf && (
        <Sheet title="開催の状態を変更" onClose={() => setStatusOf(null)}>
          <p className="sp-muted" style={{ marginTop: 0 }}>{fmtDate(statusOf.event_date)} {statusOf.title}（現在：{STATUS_LABEL[statusOf.status]}）</p>
          <div className="sp-stack">
            {STATUS_CHOICES.filter(c => c.status !== statusOf.status).map(c => (
              <button key={c.status} type="button" className={`sp-btn block ${c.status === 'cancelled' ? 'danger' : 'ghost'}`} style={{ flexDirection: 'column', alignItems: 'flex-start', height: 'auto', padding: '12px 16px' }} onClick={() => changeStatus(statusOf, c.status)}>
                <span>{c.label}</span>
                <span className="sp-small" style={{ fontWeight: 400, color: 'var(--sp-muted)' }}>{c.desc}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  )
}

interface EventFormProps {
  mode: 'create' | 'edit'
  event?: SportsEvent
  onClose: () => void
  onSaved: () => void
}

function EventForm(p: EventFormProps) {
  const { call, toast } = useAdmin()
  const ev = p.event
  const [title, setTitle] = useState(ev?.title ?? '')
  const [date, setDate] = useState(ev?.event_date ?? '')
  const [start, setStart] = useState(ev?.start_time ?? '19:00')
  const [end, setEnd] = useState(ev?.end_time ?? '21:00')
  const [location, setLocation] = useState(ev?.location ?? '')
  const [fee, setFee] = useState(String(ev?.fee ?? 300))
  const [cap, setCap] = useState(ev?.capacity != null ? String(ev.capacity) : '')
  const [deadline, setDeadline] = useState(ev?.deadline_at ?? '')
  const [note, setNote] = useState(ev?.note ?? '')
  const [startNow, setStartNow] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  // 新規登録では、直近の開催内容を初期値に入れる（毎回の入力を減らす）
  useEffect(() => {
    if (p.mode !== 'create') return
    call<{ events: { event: SportsEvent }[] }>('/api/sports/admin/events?scope=all').then(r => {
      const last = r.events[r.events.length - 1]?.event
      if (last) {
        setTitle(last.title); setStart(last.start_time); setEnd(last.end_time); setLocation(last.location)
        setFee(String(last.fee)); setCap(last.capacity != null ? String(last.capacity) : ''); setNote(last.note)
        setDate(addDaysStr(last.event_date > jstToday() ? last.event_date : jstToday(), 7))
      } else setDate(addDaysStr(jstToday(), 7))
    }).catch(() => setDate(addDaysStr(jstToday(), 7)))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true); setErr('')
    const body = {
      title: title.trim(), event_date: date, start_time: start, end_time: end, location: location.trim(),
      fee: fee.trim(), capacity: cap.trim() === '' ? null : cap.trim(), deadline_at: deadline === '' ? null : deadline, note,
    }
    try {
      if (p.mode === 'create') {
        await call('/api/sports/admin/events', { method: 'POST', body: { ...body, status: startNow ? 'open' : 'draft' } })
        toast(startNow ? '登録して、募集を開始しました' : '準備中として登録しました')
      } else {
        const r = await call<{ warning?: string | null }>(`/api/sports/admin/events/${ev!.id}`, { method: 'PATCH', body })
        toast(r.warning ?? '保存しました')
      }
      p.onSaved()
    } catch (e2) { setErr(errMessage(e2)) } finally { setBusy(false) }
  }

  return (
    <Sheet title={p.mode === 'create' ? '開催予定を登録' : '開催予定を編集'} onClose={p.onClose}>
      <form onSubmit={submit} noValidate>
        {err && <Alert kind="error">{err}</Alert>}
        <label className="sp-field"><span className="sp-label">イベント名</span><input className="sp-input" value={title} onChange={e => setTitle(e.target.value)} maxLength={60} placeholder="例）毎週木曜 卓球練習" /></label>
        <label className="sp-field"><span className="sp-label">開催日</span><input className="sp-input" type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
        <div className="sp-row" style={{ alignItems: 'flex-start' }}>
          <label className="sp-field sp-grow"><span className="sp-label">開始時間</span><input className="sp-input" type="time" value={start} onChange={e => setStart(e.target.value)} /></label>
          <label className="sp-field sp-grow"><span className="sp-label">終了時間</span><input className="sp-input" type="time" value={end} onChange={e => setEnd(e.target.value)} /></label>
        </div>
        <label className="sp-field"><span className="sp-label">開催場所</span><input className="sp-input" value={location} onChange={e => setLocation(e.target.value)} maxLength={80} placeholder="例）〇〇体育館" /></label>
        <div className="sp-row" style={{ alignItems: 'flex-start' }}>
          <label className="sp-field sp-grow"><span className="sp-label">1人あたり参加費（円）</span><input className="sp-input num" inputMode="numeric" value={fee} onChange={e => setFee(e.target.value.replace(/[^0-9]/g, ''))} /></label>
          <label className="sp-field sp-grow"><span className="sp-label">定員（任意）</span><input className="sp-input num" inputMode="numeric" value={cap} onChange={e => setCap(e.target.value.replace(/[^0-9]/g, ''))} placeholder="なし" /></label>
        </div>
        <label className="sp-field"><span className="sp-label">申し込み締切（任意）</span><input className="sp-input" type="datetime-local" value={deadline} onChange={e => setDeadline(e.target.value)} /></label>
        <label className="sp-field"><span className="sp-label">備考・お知らせ（任意）</span><textarea className="sp-textarea" value={note} onChange={e => setNote(e.target.value)} maxLength={500} placeholder="持ち物・集合場所など" /></label>
        {p.mode === 'create' && <label className="sp-check"><input type="checkbox" checked={startNow} onChange={e => setStartNow(e.target.checked)} />登録してすぐ募集を開始する</label>}
        <button type="submit" className="sp-btn lg block" disabled={busy}>{busy ? '保存中…' : p.mode === 'create' ? '登録する' : '保存する'}</button>
      </form>
    </Sheet>
  )
}

function CopySheet({ src, onClose, onDone }: { src: SportsEvent; onClose: () => void; onDone: () => void }) {
  const { call, toast } = useAdmin()
  const [first, setFirst] = useState(addDaysStr(src.event_date, 7))
  const [weeks, setWeeks] = useState(1)
  const [startNow, setStartNow] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const dates = Array.from({ length: weeks }, (_, i) => addDaysStr(first, i * 7))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true); setErr('')
    try {
      await call(`/api/sports/admin/events/${src.id}/copy`, { method: 'POST', body: { dates, status: startNow ? 'open' : 'draft' } })
      toast(`${dates.length}件を登録しました`)
      onDone()
    } catch (e2) { setErr(errMessage(e2)) } finally { setBusy(false) }
  }

  return (
    <Sheet title="コピーして新規登録" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        {err && <Alert kind="error">{err}</Alert>}
        <p className="sp-muted" style={{ marginTop: 0 }}>「{src.title}」{src.start_time}〜{src.end_time}／{src.location}／{yen(src.fee)} の内容をそのままコピーします。日付だけ選んでください。</p>
        <label className="sp-field"><span className="sp-label">最初の開催日</span><input className="sp-input" type="date" value={first} onChange={e => setFirst(e.target.value)} /></label>
        <div className="sp-field"><span className="sp-label">毎週、何回分をまとめて登録する？</span><Stepper value={weeks} min={1} max={12} onChange={setWeeks} label="回数" /></div>
        <div className="sp-note">登録される日付：{dates.map(d => fmtDate(d)).join('、')}</div>
        <label className="sp-check"><input type="checkbox" checked={startNow} onChange={e => setStartNow(e.target.checked)} />登録してすぐ募集を開始する</label>
        <button type="submit" className="sp-btn lg block" disabled={busy || !first}>{busy ? '登録中…' : `${weeks}件を登録する`}</button>
      </form>
    </Sheet>
  )
}

function DeleteSheet({ ev, onClose, onDone }: { ev: SportsEvent; onClose: () => void; onDone: () => void }) {
  const { call, toast } = useAdmin()
  const [info, setInfo] = useState<{ regs: number; paid: number; spent: number } | null>(null)
  const [word, setWord] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    call<{ registrations: Reg[]; summary: Summary }>(`/api/sports/admin/events/${ev.id}`)
      .then(r => setInfo({ regs: r.registrations.length, paid: r.summary.paid_total, spent: r.summary.expense_total }))
      .catch(e => setErr(errMessage(e)))
  }, [call, ev.id])

  const hasData = !!info && (info.regs > 0 || info.spent > 0)
  const ready = !!info && (!hasData || word.trim() === '削除')

  async function del() {
    if (busy || !ready) return
    setBusy(true); setErr('')
    try {
      await call(`/api/sports/admin/events/${ev.id}${hasData ? '?force=1' : ''}`, { method: 'DELETE' })
      toast('開催を削除しました')
      onDone()
    } catch (e) { setErr(errMessage(e)) } finally { setBusy(false) }
  }

  return (
    <Sheet title="開催を削除" onClose={onClose}>
      <p style={{ marginTop: 0 }}><b>{fmtDate(ev.event_date, true)}</b> {ev.title}</p>
      {err && <Alert kind="error">{err}</Alert>}
      {!info && !err && <div className="sp-spinner">確認中…</div>}
      {info && !hasData && <Alert kind="info">申し込み・支出の記録はありません。この開催を削除します。</Alert>}
      {info && hasData && (
        <>
          <Alert kind="error">
            この開催には記録があります。削除すると<b>すべて消えて、元に戻せません</b>。
            <ul style={{ margin: '8px 0 0', paddingLeft: '1.2em' }}>
              <li>申し込み・参加者：{info.regs}件</li>
              <li>受取済みの参加費：{yen(info.paid)}</li>
              <li>この開催の支出：{yen(info.spent)}</li>
            </ul>
          </Alert>
          <p className="sp-muted sp-small">不要になっただけなら「開催中止」「開催終了」にすると、履歴として残せます。削除する前に「設定」でバックアップを保存しておくと安心です。</p>
          <label className="sp-field">
            <span className="sp-label">確認のため「削除」と入力</span>
            <input className="sp-input" value={word} onChange={e => setWord(e.target.value)} placeholder="削除" />
          </label>
        </>
      )}
      <button type="button" className="sp-btn lg block danger-solid" disabled={!ready || busy} onClick={del}>{busy ? '削除中…' : 'この開催を削除する'}</button>
      <button type="button" className="sp-btn block ghost" style={{ marginTop: 10 }} onClick={onClose}>やめる</button>
    </Sheet>
  )
}
