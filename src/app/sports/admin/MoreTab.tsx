'use client'

import { useCallback, useEffect, useState } from 'react'
import { api, copyText, yen } from '../_lib/api'
import { Alert } from '../_components/ui'
import { useAdmin, errMessage } from './AdminContext'

interface AuditEntry { id: number; at: string; actor: string; action: string; summary: string }

const ACTOR: Record<string, string> = { admin: '管理者', participant: '参加者', system: 'システム' }
const jst = (iso: string) => new Date(iso).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })

export default function MoreTab({ onPasswordChanged, onLogout }: { onPasswordChanged: () => void; onLogout: () => void }) {
  return (
    <div className="sp-stack">
      <h1 className="sp-h2">設定</h1>
      <LinkCard />
      <GuideLinkCard />
      <OpeningBalance />
      <PasswordCard onChanged={onPasswordChanged} />
      <AuditCard />
      <BackupCard />
      <section className="sp-card">
        <button type="button" className="sp-btn block ghost" onClick={async () => { try { await api('/api/sports/auth/logout', { method: 'POST', body: {} }) } finally { onLogout() } }}>ログアウト</button>
      </section>
    </div>
  )
}

function LinkCard() {
  const [copied, setCopied] = useState(false)
  const url = typeof window !== 'undefined' ? `${window.location.origin}/sports/` : '/sports/'
  return (
    <section className="sp-card">
      <h3 className="sp-h3">参加申し込みリンク</h3>
      <p className="sp-muted sp-small" style={{ marginTop: 0 }}>ホームページには載せていません。このリンクを参加者に共有してください（LINEなど）。開催が変わっても、リンクはずっと同じです。受付中の回が自動で表示されます。</p>
      <div className="sp-url">{url}</div>
      <div className="sp-row" style={{ marginTop: 10 }}>
        <button type="button" className="sp-btn sm" onClick={async () => { setCopied(await copyText(url)); setTimeout(() => setCopied(false), 2000) }}>{copied ? 'コピーしました' : 'リンクをコピー'}</button>
        <a className="sp-btn sm ghost" href="/sports/" target="_blank" rel="noopener noreferrer">開いて確認</a>
      </div>
    </section>
  )
}

function GuideLinkCard() {
  const [copied, setCopied] = useState(false)
  const url = typeof window !== 'undefined' ? `${window.location.origin}/sports/guide/` : '/sports/guide/'
  return (
    <section className="sp-card">
      <h3 className="sp-h3">ご案内ページ（ルール・マナー・注意事項）</h3>
      <p className="sp-muted sp-small" style={{ marginTop: 0 }}>ピックルボールとは、ルールの図解、参加のマナー、注意事項（無断参加NG・お子さま参加など）をまとめたページです。申し込み画面からもリンクしています。申し込みの締切後も、いつでも見られます。参加者への共有にも使えます。</p>
      <div className="sp-url">{url}</div>
      <div className="sp-row" style={{ marginTop: 10 }}>
        <button type="button" className="sp-btn sm" onClick={async () => { setCopied(await copyText(url)); setTimeout(() => setCopied(false), 2000) }}>{copied ? 'コピーしました' : 'リンクをコピー'}</button>
        <a className="sp-btn sm ghost" href="/sports/guide/" target="_blank" rel="noopener noreferrer">開いて確認</a>
      </div>
    </section>
  )
}

function OpeningBalance() {
  const { call, toast } = useAdmin()
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')
  useEffect(() => { call<{ opening_balance: number; opening_balance_note: string }>('/api/sports/admin/settings').then(r => { setAmount(String(r.opening_balance)); setNote(r.opening_balance_note) }).catch(e => setErr(errMessage(e))) }, [call])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setErr('')
    try { await call('/api/sports/admin/settings', { method: 'PATCH', body: { opening_balance: amount.trim(), opening_balance_note: note } }); toast('初期繰越金を保存しました') } catch (e2) { setErr(errMessage(e2)) }
  }
  return (
    <form className="sp-card" onSubmit={save} noValidate>
      <h3 className="sp-h3">初期繰越金</h3>
      {err && <Alert kind="error">{err}</Alert>}
      <label className="sp-field"><span className="sp-label">金額（円）</span><input className="sp-input num" inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9-]/g, ''))} /></label>
      <label className="sp-field"><span className="sp-label">メモ（任意）</span><input className="sp-input" value={note} onChange={e => setNote(e.target.value)} maxLength={100} placeholder="例）前年度からの繰越" /></label>
      <button type="submit" className="sp-btn block">保存する</button>
      <p className="sp-muted sp-small" style={{ marginBottom: 0 }}>現在の設定：{amount === '' || isNaN(Number(amount)) ? '—' : yen(Number(amount))}</p>
    </form>
  )
}

function PasswordCard({ onChanged }: { onChanged: () => void }) {
  const { call, toast } = useAdmin()
  const [cur, setCur] = useState('')
  const [next, setNext] = useState('')
  const [next2, setNext2] = useState('')
  const [err, setErr] = useState('')
  const [weak, setWeak] = useState(false)
  const [busy, setBusy] = useState(false)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setErr(''); setWeak(false)
    if (next !== next2) { setErr('新しいパスワードが一致しません。'); return }
    setBusy(true)
    try {
      const r = await call<{ weak: boolean }>('/api/sports/admin/password', { method: 'POST', body: { current: cur, next } })
      setWeak(r.weak); setCur(''); setNext(''); setNext2('')
      toast('パスワードを変更しました')
      onChanged()
    } catch (e2) { setErr(errMessage(e2)) } finally { setBusy(false) }
  }
  return (
    <form className="sp-card" onSubmit={save} noValidate>
      <h3 className="sp-h3">パスワードの変更</h3>
      {err && <Alert kind="error">{err}</Alert>}
      {weak && <Alert kind="info">パスワードが短めです。8文字以上にすると安全です。</Alert>}
      <label className="sp-field"><span className="sp-label">現在のパスワード</span><input className="sp-input" type="password" autoComplete="current-password" value={cur} onChange={e => setCur(e.target.value)} /></label>
      <label className="sp-field"><span className="sp-label">新しいパスワード（8文字以上を推奨）</span><input className="sp-input" type="password" autoComplete="new-password" value={next} onChange={e => setNext(e.target.value)} /></label>
      <label className="sp-field"><span className="sp-label">新しいパスワード（確認）</span><input className="sp-input" type="password" autoComplete="new-password" value={next2} onChange={e => setNext2(e.target.value)} /></label>
      <button type="submit" className="sp-btn block" disabled={busy || !cur || !next}>{busy ? '変更中…' : 'パスワードを変更する'}</button>
      <p className="sp-muted sp-small" style={{ marginBottom: 0 }}>変更すると、他の端末のログインは自動的に解除されます。</p>
    </form>
  )
}

function AuditCard() {
  const { call } = useAdmin()
  const [entries, setEntries] = useState<AuditEntry[] | null>(null)
  const [next, setNext] = useState<number | null>(null)
  const [open, setOpen] = useState(false)

  const load = useCallback(async (before?: number) => {
    const r = await call<{ entries: AuditEntry[]; next_before_id: number | null }>(`/api/sports/admin/audit?limit=30${before ? `&before_id=${before}` : ''}`)
    setEntries(prev => (before && prev ? [...prev, ...r.entries] : r.entries))
    setNext(r.next_before_id)
  }, [call])

  return (
    <section className="sp-card">
      <h3 className="sp-h3">変更履歴（出欠・入金・登録の記録）</h3>
      {!open ? (
        <button type="button" className="sp-btn block ghost" onClick={() => { setOpen(true); load().catch(() => undefined) }}>履歴を表示する</button>
      ) : (
        <>
          {entries?.length === 0 && <div className="sp-empty">まだ履歴がありません。</div>}
          {entries?.map(e => (
            <div className="sp-list-item" key={e.id} style={{ alignItems: 'flex-start' }}>
              <div className="sp-grow"><div style={{ fontSize: '.92rem' }}>{e.summary}</div><div className="sp-muted sp-small">{jst(e.at)}・{ACTOR[e.actor] ?? e.actor}</div></div>
            </div>
          ))}
          {next && <button type="button" className="sp-btn sm ghost" style={{ marginTop: 8 }} onClick={() => load(next).catch(() => undefined)}>さらに表示</button>}
        </>
      )}
    </section>
  )
}

function BackupCard() {
  const { call, toast } = useAdmin()
  const [file, setFile] = useState<File | null>(null)
  const [word, setWord] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function restore() {
    if (!file) return
    setErr(''); setBusy(true)
    try {
      const backup = JSON.parse(await file.text())
      const r = await call<{ restored: number }>('/api/sports/admin/restore', { method: 'POST', body: { confirm: 'RESTORE', backup } })
      toast(`${r.restored}件のデータを復元しました`)
      setFile(null); setWord('')
    } catch (e) { setErr(e instanceof SyntaxError ? 'ファイルを読み取れませんでした。バックアップのJSONファイルを選んでください。' : errMessage(e)) } finally { setBusy(false) }
  }

  return (
    <section className="sp-card">
      <h3 className="sp-h3">バックアップと復元</h3>
      <p className="sp-muted sp-small" style={{ marginTop: 0 }}>すべてのデータ（開催・申込・出欠・入金・支出・履歴）を1つのファイルに保存できます。大きな変更の前や、月に1回ほどの保存がおすすめです。</p>
      <a className="sp-btn block" href="/api/sports/admin/backup" download>バックアップをダウンロード</a>
      <hr style={{ border: 0, borderTop: '1px solid var(--sp-line)', margin: '16px 0' }} />
      <h3 className="sp-h3">バックアップから復元</h3>
      <Alert kind="error">復元すると、現在のデータはバックアップの内容に<b>置き換わります</b>。先に現在のバックアップを保存しておいてください。</Alert>
      {err && <Alert kind="error">{err}</Alert>}
      <label className="sp-field"><span className="sp-label">バックアップファイル（.json）</span><input className="sp-input" type="file" accept="application/json,.json" onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>
      <label className="sp-field"><span className="sp-label">確認のため「復元」と入力</span><input className="sp-input" value={word} onChange={e => setWord(e.target.value)} placeholder="復元" /></label>
      <button type="button" className="sp-btn block danger-solid" disabled={!file || word.trim() !== '復元' || busy} onClick={restore}>{busy ? '復元中…' : 'この内容で復元する'}</button>
    </section>
  )
}
