// 定期スポーツ活動：APIクライアント・型・表示用の整形

export type EventStatus = 'draft' | 'open' | 'closed' | 'cancelled' | 'finished'
export type PayStatus = 'unpaid' | 'partial' | 'paid' | 'not_required' | 'overpaid'
export type Attendance = 'pending' | 'present' | 'partial' | 'absent' | 'cancelled'

export interface SportsEvent {
  id: number
  title: string
  event_date: string
  start_time: string
  end_time: string
  location: string
  fee: number
  capacity: number | null
  deadline_at: string | null
  note: string
  status: EventStatus
  created_at?: string
  updated_at?: string
}

export interface PublicEvent extends SportsEvent {
  registered: number
  accepting: boolean
  reason: string | null
  reason_message: string | null
  remaining: number | null
}

export interface Reg {
  id: number
  event_id: number
  name: string
  party_size: number
  attended_count: number | null
  source: 'prereg' | 'walkin'
  created_via: 'web' | 'admin'
  status: 'active' | 'cancelled'
  cancelled_by: string | null
  paid_amount: number
  waived: number
  note: string
  created_at: string
  updated_at: string
  attendance: Attendance
  billable: number
  due: number
  diff: number
  pay_status: PayStatus
  absent: number
  pending: number
}

export interface Summary {
  registrations: number
  prereg_people: number
  attended_people: number
  walkin_people: number
  absent_people: number
  pending_people: number
  active_people: number
  due_total: number
  paid_total: number
  unpaid_total: number
  overpaid_total: number
  cancelled_count: number
  expense_total: number
  balance: number
}

export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, message: string, code: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

interface Opts {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  body?: unknown
  token?: string
}

export async function api<T>(path: string, opts: Opts = {}): Promise<T> {
  const method = opts.method ?? 'GET'
  const headers: Record<string, string> = {}
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
  if (path.startsWith('/api/sports/admin') && method !== 'GET') headers['X-Requested-With'] = 'sports-admin'
  if (opts.token) headers['X-Entry-Token'] = opts.token
  let res: Response
  try {
    res = await fetch(path, {
      method,
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      credentials: 'same-origin',
      cache: 'no-store',
    })
  } catch {
    throw new ApiError(0, '通信できませんでした。電波の良い場所でもう一度お試しください。', 'network')
  }
  let data: { ok?: boolean; error?: string; code?: string } | null = null
  try {
    data = await res.json()
  } catch {
    /* JSON以外 */
  }
  if (!res.ok || !data || data.ok === false) {
    throw new ApiError(res.status, data?.error ?? 'エラーが発生しました。もう一度お試しください。', data?.code ?? 'error')
  }
  return data as T
}

// ---------- 表示用 ----------
export const yen = (n: number) => `${n < 0 ? '-' : ''}${Math.abs(n).toLocaleString('ja-JP')}円`
export const signedYen = (n: number) => `${n > 0 ? '+' : n < 0 ? '-' : ''}${Math.abs(n).toLocaleString('ja-JP')}円`

const WEEK = ['日', '月', '火', '水', '木', '金', '土']
export function weekday(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  return WEEK[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
}
export function fmtDate(date: string, withYear = false): string {
  const [y, m, d] = date.split('-').map(Number)
  return `${withYear ? `${y}年` : ''}${m}月${d}日(${weekday(date)})`
}
export function fmtDeadline(dt: string): string {
  return `${fmtDate(dt.slice(0, 10))} ${dt.slice(11, 16)}`
}

export function jstToday(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10)
}
export function addDaysStr(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

export const STATUS_LABEL: Record<EventStatus, string> = {
  draft: '準備中(非公開)',
  open: '募集中',
  closed: '募集終了',
  cancelled: '開催中止',
  finished: '開催終了',
}
export const PAY_LABEL: Record<PayStatus, string> = {
  unpaid: '未払い',
  partial: '一部支払済み',
  paid: '支払済み',
  not_required: '支払い不要',
  overpaid: '過払い(要返金)',
}
export const ATT_LABEL: Record<Attendance, string> = {
  pending: '未確認',
  present: '出席',
  partial: '一部欠席',
  absent: '欠席',
  cancelled: 'キャンセル',
}

export function newRequestId(): string {
  const c: Crypto | undefined = typeof crypto !== 'undefined' ? crypto : undefined
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  // http等で randomUUID が使えない環境向けのフォールバック
  const a = new Uint8Array(16)
  if (c) c.getRandomValues(a)
  else for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256)
  let out = ''
  for (let i = 0; i < a.length; i++) out += a[i].toString(16).padStart(2, '0')
  return out
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(ta)
      return ok
    } catch {
      return false
    }
  }
}

// 申し込み済みの記録（この端末にだけ保存。変更URLの再表示用）
const KEY = 'sports-entries-v1'
export interface SavedEntry {
  token: string
  name: string
  party_size: number
}
export function loadEntries(): Record<string, SavedEntry> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}')
  } catch {
    return {}
  }
}
export function saveEntry(eventId: number, entry: SavedEntry) {
  try {
    const all = loadEntries()
    all[String(eventId)] = entry
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    /* 保存できなくても申し込み自体は成功している */
  }
}
export function removeEntryByToken(token: string) {
  try {
    const all = loadEntries()
    for (const k of Object.keys(all)) if (all[k].token === token) delete all[k]
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    /* noop */
  }
}
