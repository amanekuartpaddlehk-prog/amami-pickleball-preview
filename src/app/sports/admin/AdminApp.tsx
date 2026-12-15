'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, ApiError } from '../_lib/api'
import { Alert, useToast } from '../_components/ui'
import { AdminContext, errMessage, type AdminCtx, type CallOpts, type Tab } from './AdminContext'
import Dashboard from './Dashboard'
import Reception from './Reception'
import EventsTab from './EventsTab'
import MoneyTab from './MoneyTab'
import MoreTab from './MoreTab'

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'home', label: 'ホーム', icon: '🏠' },
  { id: 'reception', label: '当日受付', icon: '✅' },
  { id: 'events', label: '開催', icon: '📅' },
  { id: 'money', label: '会計', icon: '💴' },
  { id: 'more', label: '設定', icon: '⚙️' },
]

export default function AdminApp() {
  const [auth, setAuth] = useState<'loading' | 'out' | 'in'>('loading')
  const [initialPw, setInitialPw] = useState(false)
  const [tab, setTab] = useState<Tab>('home')
  const [receptionEventId, setReceptionEventId] = useState<number | null>(null)
  const toast = useToast()

  useEffect(() => {
    api<{ authenticated: boolean; initial_password?: boolean }>('/api/sports/auth/session')
      .then(r => { setAuth(r.authenticated ? 'in' : 'out'); setInitialPw(!!r.initial_password) })
      .catch(() => setAuth('out'))
  }, [])

  const call = useCallback(async <T,>(path: string, opts?: CallOpts): Promise<T> => {
    try {
      return await api<T>(path, opts)
    } catch (e) {
      if (e instanceof ApiError && e.status === 401 && path.startsWith('/api/sports/admin')) {
        setAuth('out')
        throw new ApiError(401, 'ログインの有効期限が切れました。もう一度ログインしてください。', 'unauthorized')
      }
      throw e
    }
  }, [])

  const ctx: AdminCtx = useMemo(() => ({
    call,
    toast: toast.show,
    goTab: setTab,
    goReception: (id: number) => { setReceptionEventId(id); setTab('reception') },
  }), [call, toast.show])

  if (auth === 'loading') return <main className="sp-main"><div className="sp-spinner">読み込み中…</div></main>
  if (auth === 'out') return <Login onDone={initial => { setInitialPw(initial); setAuth('in'); setTab('home') }} />

  return (
    <AdminContext.Provider value={ctx}>
      <main className="sp-main wide has-tabbar">
        {initialPw && (
          <Alert kind="info">
            初期パスワードのままです。
            <button type="button" className="sp-link" onClick={() => setTab('more')}>「設定」でパスワードを変更する</button>
          </Alert>
        )}
        {tab === 'home' && <Dashboard />}
        {tab === 'reception' && <Reception eventId={receptionEventId} setEventId={setReceptionEventId} />}
        {tab === 'events' && <EventsTab />}
        {tab === 'money' && <MoneyTab />}
        {tab === 'more' && <MoreTab onPasswordChanged={() => setInitialPw(false)} onLogout={() => setAuth('out')} />}
      </main>
      <nav className="sp-tabbar" aria-label="管理メニュー">
        {TABS.map(t => (
          <button key={t.id} type="button" className="sp-tab" aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
            <span className="ico" aria-hidden="true">{t.icon}</span>
            {t.label}
          </button>
        ))}
      </nav>
      {toast.node}
    </AdminContext.Provider>
  )
}

function Login({ onDone }: { onDone: (initialPassword: boolean) => void }) {
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy || !pw) return
    setBusy(true)
    setErr('')
    try {
      const r = await api<{ initial_password: boolean }>('/api/sports/auth/login', { method: 'POST', body: { password: pw } })
      onDone(r.initial_password)
    } catch (e2) {
      setErr(errMessage(e2))
      setPw('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="sp-main">
      <form className="sp-card" onSubmit={submit}>
        <h1 className="sp-h2">管理者ログイン</h1>
        {err && <Alert kind="error">{err}</Alert>}
        <label className="sp-field">
          <span className="sp-label">パスワード</span>
          <input className="sp-input" type="password" name="password" autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} autoFocus />
        </label>
        <button type="submit" className="sp-btn lg block" disabled={busy || !pw}>{busy ? '確認中…' : 'ログイン'}</button>
      </form>
    </main>
  )
}
