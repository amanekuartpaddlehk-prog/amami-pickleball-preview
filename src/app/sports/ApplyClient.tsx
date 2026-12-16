'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  api, ApiError, copyText, fmtDate, fmtDeadline, loadEntries, newRequestId, saveEntry, STATUS_LABEL, yen,
  type PublicEvent, type SavedEntry,
} from './_lib/api'
import { Alert, Stepper } from './_components/ui'
import { GUIDE_PATH, NOTICE_FORM_POINTS } from './_lib/guideContent'

interface RegisterRes {
  registration: { id: number; name: string; party_size: number; fee: number; total: number }
  token: string
  entry_path: string
}

export default function ApplyClient() {
  const [events, setEvents] = useState<PublicEvent[] | null>(null)
  const [error, setError] = useState('')
  const [entries, setEntries] = useState<Record<string, SavedEntry>>({})

  const load = useCallback(async () => {
    try {
      const r = await api<{ events: PublicEvent[] }>('/api/sports/events')
      setEvents(r.events)
      setError('')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '読み込めませんでした。')
    }
  }, [])

  useEffect(() => {
    setEntries(loadEntries())
    load()
    const onVisible = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [load])

  return (
    <main className="sp-main">
      <h1 className="sp-h2">参加申し込み</h1>
      <p className="sp-muted" style={{ marginTop: -6, marginBottom: 14 }}>
        参加したい回を選んで、お名前と人数を入力してください。ログインは不要です。
      </p>
      <a className="sp-guide-banner" href={`${GUIDE_PATH}#about`}>
        <span className="ico" aria-hidden="true">📖</span>
        <span><b>はじめての方へ</b><br />ピックルボールとは・ルール・マナーを見る</span>
        <span className="arrow" aria-hidden="true">›</span>
      </a>
      {error && <Alert kind="error">{error}</Alert>}
      {events === null && !error && <div className="sp-spinner">読み込み中…</div>}
      {events !== null && events.length === 0 && (
        <div className="sp-card sp-empty">
          現在、受付中の開催はありません。
          <br />
          次回の開催が決まりましたら、こちらに表示されます。
        </div>
      )}
      {events?.map(ev => (
        <EventCard key={ev.id} ev={ev} saved={entries[String(ev.id)]} onApplied={() => { setEntries(loadEntries()); load() }} />
      ))}
    </main>
  )
}

function EventCard({ ev, saved, onApplied }: { ev: PublicEvent; saved?: SavedEntry; onApplied: () => void }) {
  const [open, setOpen] = useState(false)
  const [done, setDone] = useState<RegisterRes | null>(null)
  const [name, setName] = useState('')
  const [count, setCount] = useState(1)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)
  const [agreed, setAgreed] = useState(false)
  const [agreeErr, setAgreeErr] = useState(false)
  const agreeRef = useRef<HTMLInputElement>(null)
  const requestId = useRef(newRequestId())

  const maxCount = Math.max(1, Math.min(20, ev.remaining ?? 20))
  const n = Math.min(count, maxCount)
  const total = ev.fee * n
  const origin = typeof window !== 'undefined' ? window.location.origin : ''

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    if (!name.trim()) { setErr('お名前を入力してください。'); return }
    if (!agreed) {
      setErr('注意事項を読んで、「注意事項を確認しました」にチェックを入れてください。')
      setAgreeErr(true)
      agreeRef.current?.focus()
      return
    }
    setBusy(true)
    setErr('')
    try {
      const r = await api<RegisterRes>('/api/sports/register', {
        method: 'POST',
        body: { event_id: ev.id, name: name.trim(), party_size: n, request_id: requestId.current },
      })
      saveEntry(ev.id, { token: r.token, name: r.registration.name, party_size: r.registration.party_size })
      setDone(r)
      setOpen(false)
      setAgreed(false)
      requestId.current = newRequestId()
      onApplied()
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2.message : 'うまく送信できませんでした。')
      if (e2 instanceof ApiError && e2.status === 409) onApplied() // 満席などの最新状態に更新
    } finally {
      setBusy(false)
    }
  }

  const entryUrl = done ? `${origin}${done.entry_path}` : ''

  return (
    <section className="sp-card" aria-label={ev.title}>
      <div className="sp-row between">
        <span className={`sp-badge ${ev.status}`}>{STATUS_LABEL[ev.status]}</span>
        {ev.capacity !== null && <span className="sp-muted sp-small">定員 {ev.capacity}人</span>}
      </div>
      <h2 className="sp-event-title">{ev.title}</h2>
      <ul className="sp-meta">
        <li><span className="k">日時</span><span><b>{fmtDate(ev.event_date, true)}</b> {ev.start_time}〜{ev.end_time}</span></li>
        <li><span className="k">場所</span><span>{ev.location}</span></li>
        <li><span className="k">参加費</span><span>{ev.fee === 0 ? '無料' : `1人 ${yen(ev.fee)}`}（当日現金払い）</span></li>
        <li><span className="k">申込数</span><span><b>{ev.registered}</b>人{ev.capacity !== null && ` / 定員${ev.capacity}人`}{ev.remaining !== null && ev.accepting && `（残り${ev.remaining}人）`}</span></li>
        {ev.deadline_at && <li><span className="k">締切</span><span>{fmtDeadline(ev.deadline_at)}</span></li>}
      </ul>
      {ev.note && <p className="sp-note">{ev.note}</p>}

      {done && (
        <div className="sp-stack" aria-live="polite">
          <Alert kind="ok">
            <b>✓ 申し込みを受け付けました</b>
            <br />
            {done.registration.name} さん／{done.registration.party_size}人／
            {ev.fee === 0 ? '参加費 無料' : `${yen(ev.fee)} × ${done.registration.party_size}人 = ${yen(done.registration.total)}`}
          </Alert>
          <p className="sp-cash">参加費は当日、現金にてお支払いください。</p>
          <a className="sp-guide-banner" href={`${GUIDE_PATH}#rules`}>
            <span className="ico" aria-hidden="true">📖</span>
            <span><b>当日までにご確認ください</b><br />ルール・マナー・注意事項を見る</span>
            <span className="arrow" aria-hidden="true">›</span>
          </a>
          <div className="sp-card" style={{ background: '#faf6ec', boxShadow: 'none' }}>
            <h3 className="sp-h3">あなた専用の「変更・キャンセル用リンク」</h3>
            <p className="sp-muted sp-small" style={{ marginTop: 0 }}>人数の変更やキャンセルはこのリンクからできます。保存しておいてください（この端末にも自動で保存しました）。他の人には共有しないでください。</p>
            <div className="sp-url">{entryUrl}</div>
            <div className="sp-row" style={{ marginTop: 10 }}>
              <button type="button" className="sp-btn sm ghost" onClick={async () => { setCopied(await copyText(entryUrl)); setTimeout(() => setCopied(false), 2000) }}>
                {copied ? 'コピーしました' : 'リンクをコピー'}
              </button>
              <a className="sp-btn sm" href={done.entry_path}>変更・キャンセルする</a>
            </div>
          </div>
        </div>
      )}

      {!done && saved && !open && (
        <div className="sp-stack">
          <Alert kind="ok">この端末から申し込み済みです：{saved.name} さん／{saved.party_size}人</Alert>
          <a className="sp-btn block ghost" href={`/sports/entry/#${saved.token}`}>内容を確認・変更・キャンセル</a>
        </div>
      )}

      {!done && !ev.accepting && <Alert kind="info">{ev.reason_message ?? 'この回は現在、申し込みできません。'}</Alert>}

      {!done && ev.accepting && !open && (
        <button type="button" className="sp-btn lg block" onClick={() => setOpen(true)}>
          {saved ? 'もう1件 申し込む' : 'この回に申し込む'}
        </button>
      )}

      {!done && ev.accepting && open && (
        <form onSubmit={submit} noValidate>
          {err && <Alert kind="error">{err}</Alert>}
          <label className="sp-field">
            <span className="sp-label">お名前（代表者）<span className="sp-small" style={{ color: 'var(--sp-red)' }}> 必須</span></span>
            <input className="sp-input" name="name" autoComplete="name" enterKeyHint="done" maxLength={40} value={name} onChange={e => setName(e.target.value)} placeholder="例）山田 太郎" required />
          </label>
          <div className="sp-field">
            <span className="sp-label">参加人数（ご自身を含む）</span>
            <Stepper value={n} min={1} max={maxCount} onChange={setCount} label="参加人数" />
          </div>
          <div className="sp-total" aria-live="polite">
            <div className="calc">{ev.fee === 0 ? '参加費は無料です' : `1人${yen(ev.fee)} × ${n}人`}</div>
            <div className="sum">{yen(total)}</div>
          </div>
          <p className="sp-cash">参加費は当日、現金にてお支払いください。</p>
          <div className="sp-notice" role="group" aria-label="申し込み前の注意事項">
            <h3 className="sp-h3">申し込む前にお読みください</h3>
            <ul className="sp-bullets">
              {NOTICE_FORM_POINTS.map(p => <li key={p}>{p}</li>)}
            </ul>
            <a className="sp-link" href={`${GUIDE_PATH}#notice`} target="_blank" rel="noopener noreferrer">くわしい注意事項を見る（新しいタブで開きます）</a>
            <label className={`sp-check sp-agree${agreeErr && !agreed ? ' err' : ''}`}>
              <input ref={agreeRef} type="checkbox" checked={agreed} onChange={e => { setAgreed(e.target.checked); if (e.target.checked) { setAgreeErr(false); setErr('') } }} aria-invalid={agreeErr && !agreed} />
              <span><b>注意事項を確認しました</b></span>
            </label>
            {agreeErr && !agreed && <p className="sp-field-error" role="alert">申し込むには、チェックを入れてください。</p>}
          </div>
          <button type="submit" className="sp-btn lg block" disabled={busy}>{busy ? '送信中…' : 'この内容で申し込む'}</button>
          <button type="button" className="sp-link" style={{ width: '100%' }} onClick={() => setOpen(false)}>やめる</button>
        </form>
      )}
    </section>
  )
}
