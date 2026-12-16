'use client'

import { useCallback, useEffect, useState } from 'react'
import { api, ApiError, fmtDate, removeEntryByToken, saveEntry, STATUS_LABEL, yen, type PublicEvent } from '../_lib/api'
import { Alert, Stepper } from '../_components/ui'

interface EntryRes {
  registration: { name: string; party_size: number; status: 'active' | 'cancelled' }
  event: PublicEvent
  total: number
  can_modify: boolean
  can_cancel: boolean
  message: string | null
  remaining_for_change: number | null
}

export default function EntryClient() {
  const [token, setToken] = useState<string | null>(null)
  const [data, setData] = useState<EntryRes | null>(null)
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [count, setCount] = useState(1)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [confirmCancel, setConfirmCancel] = useState(false)

  const apply = (r: EntryRes) => {
    setData(r)
    setName(r.registration.name)
    setCount(r.registration.party_size)
  }

  const load = useCallback(async (t: string) => {
    try {
      apply(await api<EntryRes>('/api/sports/entry', { token: t }))
      setError('')
    } catch (e) {
      setError(e instanceof ApiError && e.status === 404 ? 'この申し込みが見つかりません。リンクが正しいかご確認ください。' : e instanceof ApiError ? e.message : '読み込めませんでした。')
    }
  }, [])

  useEffect(() => {
    const t = window.location.hash.replace(/^#/, '')
    setToken(t)
    if (!/^[0-9a-f]{64}$/.test(t)) { setError('リンクが正しくありません。申し込み完了時にお知らせしたリンクをご利用ください。'); return }
    load(t)
  }, [load])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!token || busy || !data) return
    setBusy(true); setNotice(''); setError('')
    try {
      const r = await api<EntryRes>('/api/sports/entry', { method: 'PATCH', token, body: { name: name.trim(), party_size: count } })
      apply(r)
      saveEntry(r.event.id, { token, name: r.registration.name, party_size: r.registration.party_size })
      setNotice('変更しました。')
    } catch (e2) {
      setError(e2 instanceof ApiError ? e2.message : '変更できませんでした。')
      if (e2 instanceof ApiError && e2.status === 409) load(token)
    } finally { setBusy(false) }
  }

  async function cancel() {
    if (!token || busy) return
    setBusy(true); setNotice(''); setError('')
    try {
      const r = await api<EntryRes>('/api/sports/entry', { method: 'DELETE', token })
      apply(r)
      removeEntryByToken(token)
      setConfirmCancel(false)
      setNotice('キャンセルしました。')
    } catch (e2) {
      setError(e2 instanceof ApiError ? e2.message : 'キャンセルできませんでした。')
    } finally { setBusy(false) }
  }

  if (error && !data) {
    return (
      <main className="sp-main">
        <Alert kind="error">{error}</Alert>
        <a className="sp-btn block ghost" href="/sports/">参加申し込みページへ</a>
      </main>
    )
  }
  if (!data) return <main className="sp-main"><div className="sp-spinner">読み込み中…</div></main>

  const ev = data.event
  const cancelled = data.registration.status === 'cancelled'
  const maxCount = Math.max(1, Math.min(20, data.remaining_for_change ?? 20))
  const changed = name.trim() !== data.registration.name || count !== data.registration.party_size

  return (
    <main className="sp-main">
      <h1 className="sp-h2">申し込み内容の確認・変更</h1>
      {notice && <Alert kind="ok">{notice}</Alert>}
      {error && <Alert kind="error">{error}</Alert>}

      <section className="sp-card">
        <div className="sp-row between">
          <span className={`sp-badge ${ev.status}`}>{STATUS_LABEL[ev.status]}</span>
          {cancelled && <span className="sp-badge cancelled">キャンセル済み</span>}
        </div>
        <h2 className="sp-event-title">{ev.title}</h2>
        <ul className="sp-meta">
          <li><span className="k">日時</span><span><b>{fmtDate(ev.event_date, true)}</b> {ev.start_time}〜{ev.end_time}</span></li>
          <li><span className="k">場所</span><span>{ev.location}</span></li>
          <li><span className="k">お名前</span><span><b>{data.registration.name}</b> さん</span></li>
          <li><span className="k">人数</span><span><b>{data.registration.party_size}</b>人</span></li>
          <li><span className="k">参加費</span><span>{ev.fee === 0 ? '無料' : `${yen(ev.fee)} × ${data.registration.party_size}人 = ${yen(data.total)}`}（当日現金払い）</span></li>
        </ul>
        {data.message && !cancelled && <Alert kind="info">{data.message}</Alert>}
        {ev.note && <p className="sp-note">{ev.note}</p>}
      </section>

      {data.can_modify && (
        <form className="sp-card" onSubmit={save} noValidate>
          <h3 className="sp-h3">内容を変更する</h3>
          <label className="sp-field">
            <span className="sp-label">お名前（代表者）</span>
            <input className="sp-input" autoComplete="name" maxLength={40} value={name} onChange={e => setName(e.target.value)} />
          </label>
          <div className="sp-field">
            <span className="sp-label">参加人数（ご自身を含む）</span>
            <Stepper value={count} min={1} max={maxCount} onChange={setCount} label="参加人数" />
          </div>
          <div className="sp-total"><div className="calc">{ev.fee === 0 ? '参加費は無料です' : `1人${yen(ev.fee)} × ${count}人`}</div><div className="sum">{yen(ev.fee * count)}</div></div>
          <button type="submit" className="sp-btn lg block" disabled={busy || !changed || !name.trim()}>{busy ? '送信中…' : '変更を保存する'}</button>
        </form>
      )}

      {data.can_cancel && (
        <section className="sp-card">
          <h3 className="sp-h3">キャンセルする</h3>
          {!confirmCancel ? (
            <button type="button" className="sp-btn block danger" onClick={() => setConfirmCancel(true)}>この申し込みをキャンセルする</button>
          ) : (
            <div className="sp-stack">
              <Alert kind="error">本当にキャンセルしますか？（{data.registration.name} さん／{data.registration.party_size}人）</Alert>
              <button type="button" className="sp-btn block danger-solid" onClick={cancel} disabled={busy}>{busy ? '処理中…' : 'はい、キャンセルします'}</button>
              <button type="button" className="sp-btn block ghost" onClick={() => setConfirmCancel(false)}>やめる</button>
            </div>
          )}
        </section>
      )}

      <a className="sp-guide-banner" style={{ marginTop: 14 }} href="/sports/guide/#rules">
        <span className="ico" aria-hidden="true">📖</span>
        <span><b>ルール・マナー・注意事項</b><br />当日までにご確認ください</span>
        <span className="arrow" aria-hidden="true">›</span>
      </a>
      <a className="sp-btn block ghost" style={{ marginTop: 14 }} href="/sports/">参加申し込みページへ</a>
    </main>
  )
}
