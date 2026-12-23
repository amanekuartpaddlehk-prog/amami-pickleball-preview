// 実行: node --test tests/sports/
import test from 'node:test'
import assert from 'node:assert/strict'
import { migratedD1, createApp, createClient } from './harness.mjs'
import { jstParts, addDays } from '../../functions/_lib/sports/util.js'

const PW = 'ci-only-test-password' // テスト専用（本番のパスワードとは無関係）
const today = jstParts().date
const day = n => addDays(today, n)
const uuid = () => crypto.randomUUID()
const ADMIN = { admin: true }

async function setup({ withPassword = true } = {}) {
  const db = migratedD1()
  const env = { DB: db, ...(withPassword ? { SPORTS_ADMIN_PASSWORD: PW } : {}) }
  const app = await createApp(env)
  const pub = createClient(app, { ip: '198.51.100.7' })
  const adm = createClient(app, { ip: '203.0.113.9' })
  if (withPassword) {
    const r = await adm.post('/api/sports/auth/login', { password: PW })
    assert.equal(r.status, 200)
  }
  return { db, env, app, pub, adm }
}

async function mkEvent(adm, over = {}) {
  const wanted = over.status || 'open'
  const createStatus = ['draft', 'open'].includes(wanted) ? wanted : 'open'
  const r = await adm.post('/api/sports/admin/events', {
    title: '卓球練習', event_date: day(3), start_time: '19:00', end_time: '21:00', location: '市民体育館',
    fee: 300, capacity: null, note: '', ...over, status: createStatus,
  }, ADMIN)
  assert.equal(r.status, 201, JSON.stringify(r.json))
  if (createStatus === wanted) return r.json.event
  const p = await adm.patch(`/api/sports/admin/events/${r.json.event.id}`, { status: wanted }, ADMIN)
  assert.equal(p.status, 200, JSON.stringify(p.json))
  return p.json.event
}
const apply = (pub, ev, name, n, rid = uuid()) => pub.post('/api/sports/register', { event_id: ev.id, name, party_size: n, request_id: rid })
const detail = async (adm, ev) => (await adm.get(`/api/sports/admin/events/${ev.id}`)).json
const regOf = (d, name) => d.registrations.find(r => r.name === name)
const patchReg = (adm, id, body) => adm.patch(`/api/sports/admin/registrations/${id}`, body, ADMIN)
const addWalkin = (adm, ev, name, n) => adm.post(`/api/sports/admin/events/${ev.id}/registrations`, { name, party_size: n, source: 'walkin' }, ADMIN)

// ================= 参加者側 =================
test('1人での申し込み: 参加費の合計・変更URL・公開画面に氏名が出ない', async () => {
  const { pub, adm } = await setup()
  const ev = await mkEvent(adm)
  const r = await apply(pub, ev, '山田 太郎', 1)
  assert.equal(r.status, 200)
  assert.equal(r.json.registration.total, 300)
  assert.match(r.json.token, /^[0-9a-f]{64}$/)
  assert.equal(r.json.entry_path, `/sports/entry/#${r.json.token}`)
  const list = await pub.get('/api/sports/events')
  assert.equal(list.json.events[0].registered, 1)
  assert.ok(!list.text.includes('山田'), '公開APIに氏名を出してはいけない')
  assert.ok(!/paid|attended|due/.test(list.text), '公開APIに支払い・出欠を出してはいけない')
})

test('複数人での申し込み: 1人300円 × 3人 = 900円', async () => {
  const { pub, adm } = await setup()
  const ev = await mkEvent(adm)
  const r = await apply(pub, ev, '鈴木 家', 3)
  assert.equal(r.json.registration.party_size, 3)
  assert.equal(r.json.registration.total, 900)
  assert.equal((await pub.get('/api/sports/events')).json.events[0].registered, 3)
})

test('二重送信（同じrequest_id）は1件のまま・同じ変更URLを返す', async () => {
  const { pub, adm, db } = await setup()
  const ev = await mkEvent(adm)
  const rid = uuid()
  const a = await apply(pub, ev, '二重 太郎', 2, rid)
  const b = await apply(pub, ev, '二重 太郎', 2, rid)
  assert.equal(b.status, 200)
  assert.equal(b.json.duplicate_submit, true)
  assert.equal(a.json.token, b.json.token)
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM sports_registrations').first()).n, 1)
  // 同時に2回届いても1件
  const rid2 = uuid()
  const both = await Promise.all([apply(pub, ev, '同時 次郎', 1, rid2), apply(pub, ev, '同時 次郎', 1, rid2)])
  assert.ok(both.every(x => x.status === 200))
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM sports_registrations WHERE name = '同時 次郎'").first()).n, 1)
})

test('同じ名前の重複申し込みは断る（全角半角・大文字小文字・空白の違いも同一扱い）', async () => {
  const { pub, adm } = await setup()
  const ev = await mkEvent(adm)
  assert.equal((await apply(pub, ev, 'Taro Yamada', 1)).status, 200)
  const dup = await apply(pub, ev, 'ＴＡＲＯ　ＹＡＭＡＤＡ', 1)
  assert.equal(dup.status, 409)
  assert.equal(dup.json.code, 'duplicate')
  assert.equal((await apply(pub, ev, 'Taro Yamada(2)', 1)).status, 200)
})

test('定員: 超過は断り、残り人数を案内。満員後は受付終了', async () => {
  const { pub, adm } = await setup()
  const ev = await mkEvent(adm, { capacity: 5 })
  assert.equal((await apply(pub, ev, 'A', 3)).status, 200)
  const over = await apply(pub, ev, 'B', 3)
  assert.equal(over.status, 409)
  assert.equal(over.json.code, 'over_capacity')
  assert.match(over.json.error, /残り2名/)
  assert.equal((await apply(pub, ev, 'B', 2)).status, 200)
  const full = await apply(pub, ev, 'C', 1)
  assert.equal(full.status, 409)
  assert.equal(full.json.code, 'full')
  const e = (await pub.get('/api/sports/events')).json.events[0]
  assert.equal(e.accepting, false)
  assert.equal(e.remaining, 0)
})

test('同時申し込みでも定員を超えない（10人が同時に定員5へ）', async () => {
  const { pub, adm, db } = await setup()
  const ev = await mkEvent(adm, { capacity: 5 })
  const results = await Promise.all(Array.from({ length: 10 }, (_, i) => apply(pub, ev, `同時${i}`, 1)))
  assert.equal(results.filter(r => r.status === 200).length, 5)
  assert.equal(results.filter(r => r.status === 409).length, 5)
  assert.equal((await db.prepare("SELECT SUM(party_size) n FROM sports_registrations WHERE status = 'active'").first()).n, 5)
})

test('受付できない状態: 締切後 / 募集終了 / 準備中 / 開催中止 / 過去日', async () => {
  const { pub, adm } = await setup()
  const dl = await mkEvent(adm, { event_date: day(1), deadline_at: `${today}T00:00` })
  const d1 = await apply(pub, dl, 'X', 1)
  assert.equal(d1.status, 409); assert.equal(d1.json.code, 'deadline')
  const closed = await mkEvent(adm, { status: 'closed' })
  const d2 = await apply(pub, closed, 'X', 1)
  assert.equal(d2.status, 409); assert.equal(d2.json.code, 'closed')
  const draft = await mkEvent(adm, { status: 'draft' })
  assert.equal((await apply(pub, draft, 'X', 1)).status, 404)
  const cancelled = await mkEvent(adm)
  await adm.patch(`/api/sports/admin/events/${cancelled.id}`, { status: 'cancelled' }, ADMIN)
  const d3 = await apply(pub, cancelled, 'X', 1)
  assert.equal(d3.status, 409); assert.equal(d3.json.code, 'cancelled')
  const past = await mkEvent(adm, { event_date: day(-2) })
  const d4 = await apply(pub, past, 'X', 1)
  assert.equal(d4.status, 409); assert.equal(d4.json.code, 'past')
})

test('参加者画面の表示: 準備中は非表示、中止/募集終了は状態つきで表示、開催日順', async () => {
  const { pub, adm } = await setup()
  await mkEvent(adm, { title: '後の回', event_date: day(10) })
  await mkEvent(adm, { title: '準備中の回', status: 'draft' })
  await mkEvent(adm, { title: '中止の回', event_date: day(5), status: 'open' }).then(e => adm.patch(`/api/sports/admin/events/${e.id}`, { status: 'cancelled' }, ADMIN))
  await mkEvent(adm, { title: '先の回', event_date: day(1) })
  await mkEvent(adm, { title: '過去の回', event_date: day(-3) })
  const evs = (await pub.get('/api/sports/events')).json.events
  assert.deepEqual(evs.map(e => e.title), ['先の回', '中止の回', '後の回'], '準備中・過去は出ず、開催日順')
  assert.deepEqual(evs.map(e => e.event_date), [...evs.map(e => e.event_date)].sort())
  const c = evs.find(e => e.title === '中止の回')
  assert.equal(c.accepting, false); assert.equal(c.reason, 'cancelled'); assert.match(c.reason_message, /中止/)
})

test('入力検証: 名前・人数・request_id・存在しない開催', async () => {
  const { pub, adm } = await setup()
  const ev = await mkEvent(adm)
  for (const bad of [
    { name: '', party_size: 1 }, { name: '   ', party_size: 1 }, { name: 'あ'.repeat(41), party_size: 1 },
    { name: 'A', party_size: 0 }, { name: 'A', party_size: 21 }, { name: 'A', party_size: 1.5 }, { name: 'A', party_size: '１' },
    { name: 'A', party_size: -1 }, { name: 'A' }, { name: ['A'], party_size: 1 },
  ]) {
    const r = await pub.post('/api/sports/register', { event_id: ev.id, request_id: uuid(), ...bad })
    assert.equal(r.status, 400, JSON.stringify(bad))
  }
  assert.equal((await pub.post('/api/sports/register', { event_id: ev.id, name: 'A', party_size: 1 })).status, 400)
  assert.equal((await pub.post('/api/sports/register', { event_id: ev.id, name: 'A', party_size: 1, request_id: 'short' })).status, 400)
  assert.equal((await apply(pub, { id: 99999 }, 'A', 1)).status, 404)
  assert.equal((await pub.post('/api/sports/register', 'not json', { raw: true })).status, 400)
})

test('XSS・SQLインジェクション文字列は「ただの文字」として保存され、表は壊れない', async () => {
  const { pub, adm, db } = await setup()
  const ev = await mkEvent(adm)
  const evil = `<img src=x onerror=alert(1)>'); DROP TABLE sports_events;--`
  const r = await apply(pub, ev, evil.slice(0, 40), 1)
  assert.equal(r.status, 200)
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM sports_events').first()).n, 1)
  const d = await detail(adm, ev)
  assert.equal(d.registrations[0].name, evil.slice(0, 40)) // JSONの文字列。画面側はReactが自動エスケープ
})

test('本人の変更URL: 人数変更・名前変更・キャンセル。他人のURLや誤トークンでは操作できない', async () => {
  const { pub, adm } = await setup()
  const ev = await mkEvent(adm, { capacity: 6 })
  const a = await apply(pub, ev, '本人A', 3)
  const b = await apply(pub, ev, '本人B', 2)
  const get = t => pub.get('/api/sports/entry', { headers: { 'X-Entry-Token': t } })
  assert.equal((await get(a.json.token)).json.registration.name, '本人A')
  // 人数変更 3→2
  let r = await pub.patch('/api/sports/entry', { party_size: 2 }, { headers: { 'X-Entry-Token': a.json.token } })
  assert.equal(r.status, 200); assert.equal(r.json.total, 600); assert.equal(r.json.registration.party_size, 2)
  // 定員超え(残り: 6-2-2=2 → 自分は2人まで)
  r = await pub.patch('/api/sports/entry', { party_size: 5 }, { headers: { 'X-Entry-Token': a.json.token } })
  assert.equal(r.status, 409); assert.equal(r.json.code, 'over_capacity')
  // 名前変更
  r = await pub.patch('/api/sports/entry', { name: '本人A改' }, { headers: { 'X-Entry-Token': a.json.token } })
  assert.equal(r.json.registration.name, '本人A改')
  // 他人名への重複変更は拒否
  r = await pub.patch('/api/sports/entry', { name: '本人B' }, { headers: { 'X-Entry-Token': a.json.token } })
  assert.equal(r.status, 409)
  // 不正・他人のトークン
  for (const t of ['', 'zzz', '0'.repeat(64), a.json.token.toUpperCase()]) assert.equal((await get(t)).status, 404, t)
  // キャンセル → 公開人数が減る / 二重キャンセルは不可
  r = await pub.del('/api/sports/entry', { headers: { 'X-Entry-Token': b.json.token } })
  assert.equal(r.status, 200); assert.equal(r.json.registration.status, 'cancelled')
  assert.equal((await pub.get('/api/sports/events')).json.events[0].registered, 2)
  assert.equal((await pub.del('/api/sports/entry', { headers: { 'X-Entry-Token': b.json.token } })).status, 409)
  // キャンセル後に空いた枠へ別の人が申込できる
  assert.equal((await apply(pub, ev, '新規C', 4)).status, 200)
})

test('受付済み・入金済みの申込は、本人からは変更できない', async () => {
  const { pub, adm } = await setup()
  const ev = await mkEvent(adm)
  const a = await apply(pub, ev, '受付済み', 2)
  const d = await detail(adm, ev)
  await patchReg(adm, regOf(d, '受付済み').id, { action: 'mark_present' })
  const h = { headers: { 'X-Entry-Token': a.json.token } }
  assert.equal((await pub.patch('/api/sports/entry', { party_size: 1 }, h)).status, 409)
  assert.equal((await pub.del('/api/sports/entry', h)).status, 409)
  const v = await pub.get('/api/sports/entry', h)
  assert.equal(v.json.can_modify, false); assert.equal(v.json.can_cancel, false)
})

test('募集終了後は人数変更不可でもキャンセルは可能', async () => {
  const { pub, adm } = await setup()
  const ev = await mkEvent(adm)
  const a = await apply(pub, ev, '終了後', 2)
  await adm.patch(`/api/sports/admin/events/${ev.id}`, { status: 'closed' }, ADMIN)
  const h = { headers: { 'X-Entry-Token': a.json.token } }
  assert.equal((await pub.patch('/api/sports/entry', { party_size: 1 }, h)).status, 409)
  assert.equal((await pub.del('/api/sports/entry', h)).status, 200)
})

test('CSRF: 他サイトからのOriginでの書き込みは拒否', async () => {
  const { pub, adm } = await setup()
  const ev = await mkEvent(adm)
  const r = await pub.post('/api/sports/register', { event_id: ev.id, name: 'A', party_size: 1, request_id: uuid() }, { origin: 'https://evil.example' })
  assert.equal(r.status, 403)
  const r2 = await adm.post('/api/sports/admin/events', { title: 'x' }, { ...ADMIN, origin: 'https://evil.example' })
  assert.equal(r2.status, 403)
})

test('申し込みの連続送信は制限される（1時間20回まで）', async () => {
  const { pub, adm } = await setup()
  const ev = await mkEvent(adm)
  let last
  for (let i = 0; i < 21; i++) last = await apply(pub, ev, `連投${i}`, 1)
  assert.equal(last.status, 429)
})

// ================= 管理者認証 =================
const ADMIN_ROUTES = [
  ['GET', '/api/sports/admin/dashboard'], ['GET', '/api/sports/admin/events'], ['POST', '/api/sports/admin/events'],
  ['GET', '/api/sports/admin/events/1'], ['PATCH', '/api/sports/admin/events/1'], ['DELETE', '/api/sports/admin/events/1'],
  ['POST', '/api/sports/admin/events/1/copy'], ['POST', '/api/sports/admin/events/1/registrations'], ['POST', '/api/sports/admin/events/1/bulk'],
  ['PATCH', '/api/sports/admin/registrations/1'], ['GET', '/api/sports/admin/expenses'], ['POST', '/api/sports/admin/expenses'],
  ['PATCH', '/api/sports/admin/expenses/1'], ['DELETE', '/api/sports/admin/expenses/1'], ['GET', '/api/sports/admin/reports'],
  ['GET', '/api/sports/admin/export?type=events'], ['GET', '/api/sports/admin/settings'], ['PATCH', '/api/sports/admin/settings'],
  ['POST', '/api/sports/admin/password'], ['GET', '/api/sports/admin/audit'], ['GET', '/api/sports/admin/backup'], ['POST', '/api/sports/admin/restore'],
  ['GET', '/api/sports/admin/anything-else'],
]

test('未認証では管理APIの全ルートが401（Cookieなし／でたらめなCookie）', async () => {
  const { app, adm } = await setup()
  await mkEvent(adm)
  const anon = createClient(app, { ip: '192.0.2.50' })
  const call = async (client, m, p, cookie) => {
    const headers = cookie ? { Cookie: cookie } : {}
    const fn = { GET: client.get, POST: (u, o) => client.post(u, {}, o), PATCH: (u, o) => client.patch(u, {}, o), DELETE: client.del }[m]
    return fn(p, { headers, ...ADMIN })
  }
  for (const [m, p] of ADMIN_ROUTES) {
    assert.equal((await call(anon, m, p)).status, 401, `${m} ${p}`)
    assert.equal((await call(anon, m, p, 'sports_admin=' + 'a'.repeat(64))).status, 401, `fake ${m} ${p}`)
  }
})

test('ログイン: 成功でHttpOnly+SameSite=Strictのクッキー、ログアウトで無効化', async () => {
  const { app } = await setup({ withPassword: true })
  const c = createClient(app, { ip: '192.0.2.60' })
  assert.equal((await c.post('/api/sports/auth/login', { password: 'wrong' })).status, 401)
  const ok = await c.post('/api/sports/auth/login', { password: PW })
  assert.equal(ok.status, 200)
  assert.equal(ok.json.initial_password, true)
  const cookie = ok.headers.get('Set-Cookie')
  assert.match(cookie, /HttpOnly/); assert.match(cookie, /SameSite=Strict/); assert.match(cookie, /Secure/); assert.match(cookie, /Path=\/api\/sports/)
  assert.ok(!cookie.includes(PW))
  assert.equal((await c.get('/api/sports/auth/session')).json.authenticated, true)
  assert.equal((await c.get('/api/sports/admin/dashboard')).status, 200)
  const stolen = c.jar.sports_admin
  await c.post('/api/sports/auth/logout', {})
  assert.equal((await c.get('/api/sports/auth/session')).json.authenticated, false)
  // ログアウト後は、盗まれたトークンでも入れない
  const thief = createClient(app, { ip: '192.0.2.61' })
  assert.equal((await thief.get('/api/sports/admin/dashboard', { headers: { Cookie: `sports_admin=${stolen}` } })).status, 401)
})

test('ログイン連続失敗でロック（5回/15分）。正しいパスワードでもロック中は入れない・他の端末は影響なし', async () => {
  const { app } = await setup()
  const bad = createClient(app, { ip: '192.0.2.70' })
  for (let i = 0; i < 5; i++) assert.equal((await bad.post('/api/sports/auth/login', { password: `x${i}` })).status, 401)
  const locked = await bad.post('/api/sports/auth/login', { password: PW })
  assert.equal(locked.status, 429); assert.equal(locked.json.code, 'locked')
  assert.ok(locked.headers.get('Retry-After'))
  const other = createClient(app, { ip: '192.0.2.71' })
  assert.equal((await other.post('/api/sports/auth/login', { password: PW })).status, 200)
})

test('パスワード未設定ならログイン不可（既定値で入れてしまわない）', async () => {
  const { app } = await setup({ withPassword: false })
  const c = createClient(app, { ip: '192.0.2.80' })
  for (const pw of ['0000', '1234', '', 'admin', 'password']) assert.notEqual((await c.post('/api/sports/auth/login', { password: pw })).status, 200)
})

test('パスワード変更: 現在のパスワード必須・変更後は旧パスワード不可・他端末はログアウト', async () => {
  const { app, adm } = await setup()
  const other = createClient(app, { ip: '192.0.2.90' })
  await other.post('/api/sports/auth/login', { password: PW })
  assert.equal((await other.get('/api/sports/admin/dashboard')).status, 200)
  assert.equal((await adm.post('/api/sports/admin/password', { current: 'wrong', next: 'new-password-1' }, ADMIN)).status, 403)
  assert.equal((await adm.post('/api/sports/admin/password', { current: PW, next: '12' }, ADMIN)).status, 400)
  assert.equal((await adm.post('/api/sports/admin/password', { current: PW, next: PW }, ADMIN)).status, 400)
  const r = await adm.post('/api/sports/admin/password', { current: PW, next: 'new-password-1' }, ADMIN)
  assert.equal(r.status, 200); assert.equal(r.json.weak, false)
  assert.equal((await adm.post('/api/sports/admin/password', { current: 'new-password-1', next: 'abcd' }, ADMIN)).json.weak, true)
  await adm.post('/api/sports/admin/password', { current: 'abcd', next: 'new-password-1' }, ADMIN)
  assert.equal((await adm.get('/api/sports/admin/dashboard')).status, 200, '変更した端末はログイン継続')
  assert.equal((await other.get('/api/sports/admin/dashboard')).status, 401, '他の端末はログアウト')
  const c = createClient(app, { ip: '192.0.2.91' })
  assert.equal((await c.post('/api/sports/auth/login', { password: PW })).status, 401, '旧パスワード不可')
  const ok = await c.post('/api/sports/auth/login', { password: 'new-password-1' })
  assert.equal(ok.status, 200); assert.equal(ok.json.initial_password, false)
})

test('書き込みの管理APIは専用ヘッダが無いと拒否（ログイン済みでも）', async () => {
  const { adm } = await setup()
  assert.equal((await adm.post('/api/sports/admin/events', { title: 'x' })).status, 403)
})

// ================= 管理者の運用 =================
test('開催予定の登録・編集・状態変更・削除ルール', async () => {
  const { adm, pub } = await setup()
  const ev = await mkEvent(adm, { status: 'draft', note: 'ラケット貸出あり', capacity: 10, deadline_at: `${day(2)}T12:00` })
  assert.equal(ev.status, 'draft'); assert.equal(ev.note, 'ラケット貸出あり')
  // 検証
  for (const bad of [
    { start_time: '21:00', end_time: '19:00' }, { event_date: '2026-02-30' }, { event_date: 'あした' }, { fee: -1 }, { fee: 100001 },
    { fee: 'abc' }, { capacity: 0 }, { title: '' }, { location: '' }, { start_time: '25:00' }, { deadline_at: `${day(9)}T10:00` }, { deadline_at: 'x' },
  ]) {
    const r = await adm.post('/api/sports/admin/events', { title: 'T', event_date: day(5), start_time: '10:00', end_time: '12:00', location: 'L', fee: 100, ...bad }, ADMIN)
    assert.equal(r.status, 400, JSON.stringify(bad))
  }
  // 募集開始 → 公開に出る
  assert.equal((await pub.get('/api/sports/events')).json.events.length, 0)
  await adm.patch(`/api/sports/admin/events/${ev.id}`, { status: 'open' }, ADMIN)
  assert.equal((await pub.get('/api/sports/events')).json.events.length, 1)
  // 編集
  const e = await adm.patch(`/api/sports/admin/events/${ev.id}`, { title: '卓球練習(改)', fee: 500, capacity: 12 }, ADMIN)
  assert.equal(e.json.event.fee, 500)
  assert.equal((await adm.patch(`/api/sports/admin/events/${ev.id}`, { status: 'bogus' }, ADMIN)).status, 400)
  // 定員は現在の申込人数より小さくできない
  await apply(pub, ev, '甲', 4)
  assert.equal((await adm.patch(`/api/sports/admin/events/${ev.id}`, { capacity: 3 }, ADMIN)).status, 409)
  // 記録のある開催は、確認なし(force無し)では削除されない
  assert.equal((await adm.del(`/api/sports/admin/events/${ev.id}`, ADMIN)).status, 409)
  // 記録のない開催は、状態に関わらず削除できる
  const spare = await mkEvent(adm, { status: 'draft' })
  assert.equal((await adm.del(`/api/sports/admin/events/${spare.id}`, ADMIN)).status, 200)
  assert.equal((await adm.get(`/api/sports/admin/events/${spare.id}`)).status, 404)
  const openEmpty = await mkEvent(adm, { status: 'open' })
  assert.equal((await adm.del(`/api/sports/admin/events/${openEmpty.id}`, ADMIN)).status, 200)
})

test('開催の削除: 記録つきは force 必須。申込・支出も一緒に消え、削除内容は履歴にスナップショットで残る', async () => {
  const { adm, pub, db } = await setup()
  const keep = await mkEvent(adm, { title: '残す回', event_date: day(10) })
  const ev = await mkEvent(adm, { title: '消す回' })
  const a = await apply(pub, ev, '削除される人', 2)
  await apply(pub, keep, '残る人', 1)
  const reg = regOf(await detail(adm, ev), '削除される人')
  await patchReg(adm, reg.id, { action: 'mark_present' }); await patchReg(adm, reg.id, { action: 'mark_paid' })
  await adm.post('/api/sports/admin/expenses', { event_id: ev.id, expense_date: ev.event_date, title: '会場', amount: 400 }, ADMIN)
  await adm.post('/api/sports/admin/expenses', { event_id: keep.id, expense_date: keep.event_date, title: '残る支出', amount: 100 }, ADMIN)

  const no = await adm.del(`/api/sports/admin/events/${ev.id}`, ADMIN)
  assert.equal(no.status, 409); assert.equal(no.json.code, 'has_data'); assert.match(no.json.error, /申込1件・支出1件/)
  assert.equal((await adm.get(`/api/sports/admin/events/${ev.id}`)).status, 200, '拒否されたら何も消えていない')

  const ok = await adm.del(`/api/sports/admin/events/${ev.id}?force=1`, ADMIN)
  assert.equal(ok.status, 200); assert.deepEqual(ok.json.deleted, { registrations: 1, expenses: 1 })
  assert.equal((await adm.get(`/api/sports/admin/events/${ev.id}`)).status, 404)
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM sports_registrations WHERE event_id = ?').bind(ev.id).first()).n, 0)
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM sports_expenses WHERE event_id = ?').bind(ev.id).first()).n, 0)
  // 他の開催には影響しない
  const k = await detail(adm, keep)
  assert.equal(k.registrations.length, 1); assert.equal(k.summary.expense_total, 100)
  // 参加者側: 一覧から消え、本人用URLも無効
  assert.deepEqual((await pub.get('/api/sports/events')).json.events.map(e => e.title), ['残す回'])
  assert.equal((await pub.get('/api/sports/entry', { headers: { 'X-Entry-Token': a.json.token } })).status, 404)
  // 集計からも消える
  assert.equal((await adm.get('/api/sports/admin/reports?group=event')).json.rows.filter(r => r.title === '消す回').length, 0)
  // 履歴にスナップショットが残る
  const row = await db.prepare("SELECT summary, before_json FROM sports_audit_log WHERE action = 'event_delete'").first()
  assert.match(row.summary, /消す回.*申込1件・受取600円・支出400円も削除/)
  const snap = JSON.parse(row.before_json)
  assert.equal(snap.event.title, '消す回'); assert.equal(snap.registrations[0].paid_amount, 600); assert.equal(snap.expenses[0].amount, 400)
  assert.equal((await adm.del('/api/sports/admin/events/99999?force=1', ADMIN)).status, 404)
})

test('前回の開催をコピーして複数週をまとめて登録（締切は開催日からの差を保つ）', async () => {
  const { adm } = await setup()
  const src = await mkEvent(adm, { event_date: day(7), deadline_at: `${day(6)}T18:00`, capacity: 20, note: '毎週木曜' })
  const r = await adm.post(`/api/sports/admin/events/${src.id}/copy`, { dates: [day(14), day(21), day(28)], status: 'open' }, ADMIN)
  assert.equal(r.status, 201); assert.equal(r.json.created.length, 3)
  const list = (await adm.get('/api/sports/admin/events?scope=upcoming')).json.events
  assert.equal(list.length, 4)
  const copy = list.find(x => x.event.event_date === day(14)).event
  assert.equal(copy.title, src.title); assert.equal(copy.capacity, 20); assert.equal(copy.note, '毎週木曜'); assert.equal(copy.status, 'open')
  assert.equal(copy.deadline_at, `${day(13)}T18:00`)
  assert.equal((await adm.post(`/api/sports/admin/events/${src.id}/copy`, { dates: [] }, ADMIN)).status, 400)
  assert.equal((await adm.post(`/api/sports/admin/events/${src.id}/copy`, { dates: ['x'] }, ADMIN)).status, 400)
})

test('当日追加参加: 出席済みで登録・参加費を自動計算・事前申込と区別', async () => {
  const { adm, pub } = await setup()
  const ev = await mkEvent(adm)
  await apply(pub, ev, '事前 花子', 2)
  const w = await addWalkin(adm, ev, '飛び込み 一郎', 3)
  assert.equal(w.status, 201)
  assert.equal(w.json.registration.source, 'walkin')
  assert.equal(w.json.registration.attended_count, 3)
  assert.equal(w.json.registration.attendance, 'present')
  assert.equal(w.json.registration.due, 900)
  assert.equal(w.json.summary.walkin_people, 3)
  assert.equal(w.json.summary.prereg_people, 2)
  assert.equal(w.json.summary.attended_people, 3)
  assert.equal(w.json.summary.registrations, 1)
  assert.equal((await addWalkin(adm, ev, '', 1)).status, 400)
  assert.equal((await addWalkin(adm, ev, 'A', 0)).status, 400)
})

test('出欠: 全員欠席 / 一部欠席 / 一括出席 / 戻す。欠席は参加費が発生しない', async () => {
  const { adm, pub } = await setup()
  const ev = await mkEvent(adm)
  for (const [n, c] of [['全員欠席', 3], ['一部欠席', 3], ['全員出席', 2], ['未確認', 1]]) await apply(pub, ev, n, c)
  let d = await detail(adm, ev)
  assert.equal(d.summary.pending_people, 9); assert.equal(d.summary.due_total, 9 * 300) // 予定

  let r = await patchReg(adm, regOf(d, '全員欠席').id, { action: 'mark_absent' })
  assert.equal(r.json.registration.attended_count, 0); assert.equal(r.json.registration.attendance, 'absent')
  assert.equal(r.json.registration.due, 0); assert.equal(r.json.registration.absent, 3); assert.equal(r.json.registration.pay_status, 'not_required')
  r = await patchReg(adm, regOf(d, '一部欠席').id, { attended_count: 2 })
  assert.equal(r.json.registration.attendance, 'partial'); assert.equal(r.json.registration.absent, 1); assert.equal(r.json.registration.due, 600)
  // 一括出席は「未確認」だけ
  const bulk = await adm.post(`/api/sports/admin/events/${ev.id}/bulk`, { action: 'attend_all' }, ADMIN)
  assert.equal(bulk.json.updated, 2)
  d = await detail(adm, ev)
  assert.equal(regOf(d, '全員欠席').attended_count, 0, '記録済みの欠席は上書きしない')
  assert.equal(regOf(d, '一部欠席').attended_count, 2)
  assert.equal(regOf(d, '全員出席').attended_count, 2)
  assert.equal(regOf(d, '未確認').attended_count, 1)
  assert.equal(d.summary.attended_people, 5); assert.equal(d.summary.absent_people, 4); assert.equal(d.summary.pending_people, 0)
  assert.equal(d.summary.due_total, 5 * 300)
  assert.equal((await adm.post(`/api/sports/admin/events/${ev.id}/bulk`, { action: 'attend_all' }, ADMIN)).json.updated, 0, '2回目は何も変えない')
  // 戻す
  r = await patchReg(adm, regOf(d, '全員欠席').id, { action: 'reset_attendance' })
  assert.equal(r.json.registration.attendance, 'pending'); assert.equal(r.json.registration.due, 900)
  // 参加人数が申込人数を超える/当日追加の欠席化は不可
  assert.equal((await patchReg(adm, regOf(d, '全員出席').id, { attended_count: 3 })).status, 400)
  const w = await addWalkin(adm, ev, '当日さん', 1)
  assert.equal((await patchReg(adm, w.json.registration.id, { action: 'mark_absent' })).status, 400)
})

test('集金: 支払済み(全額) / 一部支払い / 未払い管理 / 支払い不要 と集計', async () => {
  const { adm, pub } = await setup()
  const ev = await mkEvent(adm) // 300円
  await apply(pub, ev, '全額', 2); await apply(pub, ev, '一部', 3); await apply(pub, ev, '未払', 1); await apply(pub, ev, '免除', 2)
  let d = await detail(adm, ev)
  for (const n of ['全額', '一部', '未払', '免除']) await patchReg(adm, regOf(d, n).id, { action: 'mark_present' })
  d = await detail(adm, ev)
  assert.equal(d.summary.due_total, 8 * 300); assert.equal(d.summary.unpaid_total, 2400); assert.equal(d.summary.paid_total, 0)

  let r = await patchReg(adm, regOf(d, '全額').id, { action: 'mark_paid' })
  assert.equal(r.json.registration.paid_amount, 600); assert.equal(r.json.registration.pay_status, 'paid')
  r = await patchReg(adm, regOf(d, '一部').id, { paid_amount: 500 })
  assert.equal(r.json.registration.pay_status, 'partial'); assert.equal(r.json.registration.diff, -400)
  r = await patchReg(adm, regOf(d, '免除').id, { waived: true })
  assert.equal(r.json.registration.pay_status, 'not_required'); assert.equal(r.json.registration.due, 0)
  assert.equal(regOf(await detail(adm, ev), '未払').pay_status, 'unpaid')

  d = await detail(adm, ev)
  assert.equal(d.summary.due_total, 6 * 300)        // 1800（免除2人を除く）
  assert.equal(d.summary.paid_total, 600 + 500)     // 1100
  assert.equal(d.summary.unpaid_total, 400 + 300)   // 一部の不足400 + 未払300
  // 受取金額の入力検証
  for (const bad of [-1, 10000001, 1.5, 'abc']) assert.equal((await patchReg(adm, regOf(d, '一部').id, { paid_amount: bad })).status, 400)
  // 支払済みを取り消す
  r = await patchReg(adm, regOf(d, '全額').id, { action: 'mark_unpaid' })
  assert.equal(r.json.registration.paid_amount, 0); assert.equal(r.json.registration.pay_status, 'unpaid')
})

test('支払い後に人数を変えても受取済み金額は勝手に変わらず、過不足を明示する', async () => {
  const { adm, pub } = await setup()
  const ev = await mkEvent(adm)
  await apply(pub, ev, '家族', 3)
  let d = await detail(adm, ev)
  const id = regOf(d, '家族').id
  await patchReg(adm, id, { action: 'mark_paid' }) // 予定どおり3人分 900円
  assert.equal(regOf(await detail(adm, ev), '家族').paid_amount, 900)
  // 当日は2人だった → 請求は600円、受取は900円のまま → 300円の過払い
  let r = await patchReg(adm, id, { attended_count: 2 })
  assert.equal(r.json.registration.paid_amount, 900, '受取金額は変わらない')
  assert.equal(r.json.registration.due, 600); assert.equal(r.json.registration.diff, 300)
  assert.equal(r.json.registration.pay_status, 'overpaid')
  assert.equal(r.json.summary.overpaid_total, 300)
  assert.equal(r.json.summary.paid_total, 900); assert.equal(r.json.summary.unpaid_total, 0)
  // 全員欠席にしても入金は残る（返金が必要と表示される）
  r = await patchReg(adm, id, { action: 'mark_absent' })
  assert.equal(r.json.registration.paid_amount, 900); assert.equal(r.json.registration.diff, 900); assert.equal(r.json.registration.pay_status, 'overpaid')
  // 返金したら管理者が受取金額を直す
  r = await patchReg(adm, id, { paid_amount: 0 })
  assert.equal(r.json.registration.pay_status, 'not_required'); assert.equal(r.json.summary.overpaid_total, 0)
  // 増えた場合は不足が出る
  await patchReg(adm, id, { action: 'reset_attendance' })
  await patchReg(adm, id, { paid_amount: 300, attended_count: 3 })
  r = await patchReg(adm, id, { party_size: 4, attended_count: 4 })
  assert.equal(r.json.registration.due, 1200); assert.equal(r.json.registration.diff, -900); assert.equal(r.json.registration.pay_status, 'partial')
})

test('管理者によるキャンセル: 人数・集計から除外。入金済みなら要返金として残る。取り消しも可能', async () => {
  const { adm, pub } = await setup()
  const ev = await mkEvent(adm, { capacity: 5 })
  await apply(pub, ev, '予約', 2); await apply(pub, ev, 'あと', 3)
  let d = await detail(adm, ev)
  const id = regOf(d, '予約').id
  await patchReg(adm, id, { action: 'mark_paid' })
  const r = await patchReg(adm, id, { action: 'cancel' })
  assert.equal(r.json.registration.status, 'cancelled'); assert.equal(r.json.registration.cancelled_by, 'admin'); assert.equal(r.json.registration.due, 0)
  assert.equal(r.json.registration.pay_status, 'overpaid')
  assert.equal(r.json.summary.active_people, 3); assert.equal(r.json.summary.cancelled_count, 1); assert.equal(r.json.summary.overpaid_total, 600)
  assert.equal((await apply(pub, ev, '空き枠', 2)).status, 200, '空いた枠に申込できる')
  const back = await patchReg(adm, id, { action: 'restore' })
  assert.equal(back.json.registration.status, 'active')
})

test('同時編集: 古い画面からの更新は拒否（上書きしない）', async () => {
  const { adm, pub } = await setup()
  const ev = await mkEvent(adm)
  await apply(pub, ev, '競合', 2)
  const reg = regOf(await detail(adm, ev), '競合')
  const first = await patchReg(adm, reg.id, { attended_count: 1, expected_updated_at: reg.updated_at })
  assert.equal(first.status, 200)
  const stale = await patchReg(adm, reg.id, { attended_count: 2, expected_updated_at: reg.updated_at })
  assert.equal(stale.status, 409); assert.equal(stale.json.code, 'conflict')
  assert.equal(regOf(await detail(adm, ev), '競合').attended_count, 1)
})

test('支出・収支: 開催別/開催外の支出、編集・削除、収支 = 集金済み - 支出', async () => {
  const { adm, pub } = await setup()
  const ev = await mkEvent(adm)
  await apply(pub, ev, '会計', 4)
  const reg = regOf(await detail(adm, ev), '会計')
  await patchReg(adm, reg.id, { action: 'mark_present' }); await patchReg(adm, reg.id, { action: 'mark_paid' }) // 1200円
  const x1 = await adm.post('/api/sports/admin/expenses', { event_id: ev.id, expense_date: ev.event_date, title: '体育館利用料', amount: 500, note: '2時間' }, ADMIN)
  assert.equal(x1.status, 201)
  await adm.post('/api/sports/admin/expenses', { event_id: ev.id, expense_date: ev.event_date, title: 'シャトル', amount: 300 }, ADMIN)
  const loose = await adm.post('/api/sports/admin/expenses', { event_id: null, expense_date: day(0), title: '備品(共通)', amount: 1000 }, ADMIN)
  let d = await detail(adm, ev)
  assert.equal(d.summary.expense_total, 800); assert.equal(d.summary.paid_total, 1200); assert.equal(d.summary.balance, 400)
  const list = (await adm.get(`/api/sports/admin/expenses?event_id=${ev.id}`)).json
  assert.equal(list.expenses.length, 2); assert.equal(list.total, 800)
  // 編集・削除
  assert.equal((await adm.patch(`/api/sports/admin/expenses/${x1.json.id}`, { amount: 700 }, ADMIN)).status, 200)
  assert.equal((await detail(adm, ev)).summary.expense_total, 1000)
  assert.equal((await adm.del(`/api/sports/admin/expenses/${loose.json.id}`, ADMIN)).status, 200)
  assert.equal((await adm.get('/api/sports/admin/expenses')).json.total, 1000)
  // 検証
  for (const bad of [{ amount: 0 }, { amount: -5 }, { amount: 1.2 }, { title: '' }, { expense_date: '2026-13-01' }, { event_id: 99999 }]) {
    const r = await adm.post('/api/sports/admin/expenses', { event_id: ev.id, expense_date: day(1), title: 'T', amount: 100, ...bad }, ADMIN)
    assert.ok([400, 404].includes(r.status), JSON.stringify(bad))
  }
})

test('集計: 開催日別・月別・年別、期間絞り込み、初期繰越金と累計収支、未集金', async () => {
  const { adm, pub } = await setup()
  // 過去2回(別の月・別の年) + 今後1回
  const e1 = await mkEvent(adm, { event_date: '2025-11-20', status: 'finished' })
  const e2 = await mkEvent(adm, { event_date: '2026-01-15', status: 'finished' })
  const e3 = await mkEvent(adm, { event_date: day(5) })
  const mk = async (ev, name, n, paid) => {
    const w = await addWalkin(adm, ev, name, n)
    if (paid) await patchReg(adm, w.json.registration.id, { action: 'mark_paid' })
  }
  await mk(e1, 'a', 2, true)   // 600 paid
  await mk(e1, 'b', 1, false)  // 300 unpaid
  await mk(e2, 'c', 3, true)   // 900 paid
  await adm.post('/api/sports/admin/expenses', { event_id: e1.id, expense_date: '2025-11-20', title: '会場', amount: 400 }, ADMIN)
  await adm.post('/api/sports/admin/expenses', { event_id: null, expense_date: '2026-01-31', title: '備品', amount: 250 }, ADMIN)
  await adm.patch('/api/sports/admin/settings', { opening_balance: 1000, opening_balance_note: '前年度繰越' }, ADMIN)

  const byEvent = (await adm.get('/api/sports/admin/reports?group=event')).json
  const row1 = byEvent.rows.find(r => r.event_id === e1.id)
  assert.deepEqual([row1.attended_people, row1.paid_total, row1.unpaid_total, row1.expense_total, row1.balance], [3, 600, 300, 400, 200])
  const month = (await adm.get('/api/sports/admin/reports?group=month')).json
  const expectedMonths = [...new Set([day(5).slice(0, 7), '2026-01', '2025-11'])].sort().reverse() // 新しい月が上
  assert.deepEqual(month.rows.map(r => r.key), expectedMonths)
  const jan = month.rows.find(r => r.key === '2026-01')
  assert.deepEqual([jan.paid_total, jan.expense_total, jan.balance], [900, 250, 650])
  const year = (await adm.get('/api/sports/admin/reports?group=year')).json
  assert.deepEqual([year.rows.find(r => r.key === '2025').paid_total, year.rows.find(r => r.key === '2025').balance], [600, 200])
  assert.equal(year.rows.find(r => r.key === '2026').paid_total, 900)
  // 期間絞り込み
  const ranged = (await adm.get('/api/sports/admin/reports?group=event&from=2026-01-01&to=2026-01-31')).json
  assert.equal(ranged.rows.filter(r => !r.loose).length, 1)
  assert.equal(ranged.totals.paid_total, 900)
  assert.equal((await adm.get('/api/sports/admin/reports?from=2026-02-01&to=2026-01-01')).status, 400)
  // 累計 = 繰越 + 集金済み - 支出 / 未集金は開催済みの回のみ
  const cum = month.cumulative
  assert.equal(cum.paid_total, 1500); assert.equal(cum.expense_total, 650); assert.equal(cum.opening_balance, 1000)
  assert.equal(cum.cumulative_balance, 1000 + 1500 - 650); assert.equal(cum.unpaid_total, 300)
  const dash = (await adm.get('/api/sports/admin/dashboard')).json
  assert.equal(dash.totals.cumulative_balance, 1850); assert.equal(dash.totals.unpaid_total, 300)
})

test('開催中止: 参加者画面に反映・申込不可・請求は発生しない。過去の履歴は残り、参加者画面には出ない', async () => {
  const { adm, pub } = await setup()
  const ev = await mkEvent(adm)
  await apply(pub, ev, '中止前', 2)
  await adm.patch(`/api/sports/admin/events/${ev.id}`, { status: 'cancelled' }, ADMIN)
  const pubEv = (await pub.get('/api/sports/events')).json.events[0]
  assert.equal(pubEv.status, 'cancelled'); assert.equal(pubEv.accepting, false); assert.match(pubEv.reason_message, /中止/)
  assert.equal((await apply(pub, ev, '中止後', 1)).status, 409)
  const d = await detail(adm, ev)
  assert.equal(d.registrations[0].due, 0); assert.equal(d.summary.due_total, 0)
  // 過去の開催履歴
  const past = await mkEvent(adm, { event_date: day(-14), title: '先々週' })
  await addWalkin(adm, past, '履歴さん', 2)
  await adm.patch(`/api/sports/admin/events/${past.id}`, { status: 'finished' }, ADMIN)
  const hist = (await adm.get('/api/sports/admin/events?scope=past')).json.events
  assert.equal(hist.length, 1); assert.equal(hist[0].event.title, '先々週'); assert.equal(hist[0].summary.attended_people, 2)
  assert.equal((await adm.get('/api/sports/admin/events?scope=upcoming')).json.events.some(e => e.event.id === past.id), false)
  assert.equal((await pub.get('/api/sports/events')).json.events.some(e => e.id === past.id), false)
  assert.equal((await adm.get('/api/sports/admin/events?scope=all')).json.events.length, 2)
  assert.equal((await adm.get('/api/sports/admin/events?scope=zzz')).status, 400)
})

test('ダッシュボード: 次回開催と各種合計', async () => {
  const { adm, pub } = await setup()
  const ev = await mkEvent(adm, { event_date: day(1) })
  await mkEvent(adm, { event_date: day(8) })
  await apply(pub, ev, '一', 2); await apply(pub, ev, '二', 3)
  const d0 = await detail(adm, ev)
  await patchReg(adm, regOf(d0, '一').id, { action: 'mark_present' }); await patchReg(adm, regOf(d0, '一').id, { action: 'mark_paid' })
  await patchReg(adm, regOf(d0, '二').id, { attended_count: 1 })
  await addWalkin(adm, ev, '当日', 2)
  await adm.post('/api/sports/admin/expenses', { event_id: ev.id, expense_date: ev.event_date, title: '会場', amount: 500 }, ADMIN)
  const dash = (await adm.get('/api/sports/admin/dashboard')).json
  const s = dash.next_event.summary
  assert.equal(dash.next_event.event.id, ev.id)
  assert.deepEqual(
    [s.registrations, s.prereg_people, s.attended_people, s.walkin_people, s.absent_people, s.due_total, s.paid_total, s.unpaid_total, s.expense_total, s.balance],
    [2, 5, 5, 2, 2, 1500, 600, 900, 500, 100]
  )
  assert.equal(dash.upcoming.length, 2); assert.equal(dash.initial_password, true)
})

test('変更履歴(監査ログ): 出欠・入金・参加者の操作が before/after つきで残る', async () => {
  const { adm, pub, db } = await setup()
  const ev = await mkEvent(adm)
  const a = await apply(pub, ev, '履歴 太郎', 2)
  await pub.patch('/api/sports/entry', { party_size: 3 }, { headers: { 'X-Entry-Token': a.json.token } })
  const reg = regOf(await detail(adm, ev), '履歴 太郎')
  await patchReg(adm, reg.id, { attended_count: 2 })
  await patchReg(adm, reg.id, { action: 'mark_paid' })
  const log = (await adm.get('/api/sports/admin/audit?limit=50')).json.entries
  const actions = log.map(e => e.action)
  for (const need of ['event_create', 'register', 'update', 'attendance', 'payment']) assert.ok(actions.includes(need), need)
  const pay = log.find(e => e.action === 'payment')
  assert.match(pay.summary, /受取金額 0円→600円/)
  const row = await db.prepare("SELECT before_json, after_json FROM sports_audit_log WHERE action = 'payment'").first()
  assert.equal(JSON.parse(row.before_json).paid_amount, 0); assert.equal(JSON.parse(row.after_json).paid_amount, 600)
  assert.ok(log.some(e => e.actor === 'participant') && log.some(e => e.actor === 'admin'))
  // 変更なしの操作は履歴を増やさない / 失敗した更新は履歴を残さない
  const before = (await db.prepare('SELECT COUNT(*) n FROM sports_audit_log').first()).n
  await patchReg(adm, reg.id, { attended_count: 2 })
  await patchReg(adm, reg.id, { attended_count: 99 })
  await patchReg(adm, reg.id, { attended_count: 1, expected_updated_at: 'stale' })
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM sports_audit_log').first()).n, before)
})

test('CSV出力: BOM付き・日本語ヘッダ・数式インジェクション対策', async () => {
  const { adm, pub } = await setup()
  const ev = await mkEvent(adm)
  await addWalkin(adm, ev, '=HYPERLINK("http://evil")', 1)
  await adm.post('/api/sports/admin/expenses', { event_id: ev.id, expense_date: ev.event_date, title: '+cmd|calc', amount: 100 }, ADMIN)
  for (const type of ['events', 'registrations', 'expenses']) {
    const r = await adm.get(`/api/sports/admin/export?type=${type}`)
    assert.equal(r.status, 200)
    assert.match(r.headers.get('Content-Type'), /text\/csv/)
    assert.match(r.headers.get('Content-Disposition'), /attachment; filename="sports-/)
    assert.ok(r.text.startsWith('﻿'), 'BOM')
  }
  const regs = (await adm.get('/api/sports/admin/export?type=registrations')).text
  assert.match(regs, /代表者名/); assert.ok(!/,=HYPERLINK/.test(regs) && regs.includes(`"'=HYPERLINK(""http://evil"")"`))
  assert.ok((await adm.get('/api/sports/admin/export?type=expenses')).text.includes("'+cmd|calc"))
  assert.equal((await adm.get('/api/sports/admin/export?type=secrets')).status, 400)
  assert.equal((await adm.get('/api/sports/admin/export?type=events&from=bad')).status, 400)
})

test('バックアップ→復元: 元どおりに戻る・不正ファイルや確認なしでは何も変わらない・パスワード等は含まない', async () => {
  const { adm, pub, db } = await setup()
  const ev = await mkEvent(adm)
  const a = await apply(pub, ev, '保存 一郎', 2)
  const reg = regOf(await detail(adm, ev), '保存 一郎')
  await patchReg(adm, reg.id, { action: 'mark_present' }); await patchReg(adm, reg.id, { action: 'mark_paid' })
  await adm.post('/api/sports/admin/expenses', { event_id: ev.id, expense_date: ev.event_date, title: '会場', amount: 400 }, ADMIN)
  await adm.patch('/api/sports/admin/settings', { opening_balance: 5000, opening_balance_note: '繰越' }, ADMIN)
  await adm.post('/api/sports/admin/password', { current: PW, next: 'new-password-1' }, ADMIN)

  const bk = await adm.get('/api/sports/admin/backup')
  assert.equal(bk.status, 200); assert.match(bk.headers.get('Content-Disposition'), /sports-backup-/)
  assert.ok(!/admin_password_hash|pbkdf2|pepper|sports_admin_sessions|new-password-1/.test(bk.text), '秘密情報を含めない')
  const snapshot = JSON.parse(bk.text)
  const snap = async () => JSON.stringify([
    (await db.prepare('SELECT * FROM sports_events ORDER BY id').all()).results,
    (await db.prepare('SELECT * FROM sports_registrations ORDER BY id').all()).results,
    (await db.prepare('SELECT * FROM sports_expenses ORDER BY id').all()).results,
  ])
  const original = await snap()

  // データを壊す
  await patchReg(adm, reg.id, { action: 'cancel' })
  await adm.post('/api/sports/admin/expenses', { event_id: null, expense_date: day(0), title: '余計', amount: 999 }, ADMIN)
  await adm.patch(`/api/sports/admin/events/${ev.id}`, { status: 'cancelled' }, ADMIN)
  assert.notEqual(await snap(), original)

  // 確認なし/不正ファイルは拒否し、データは変わらない
  const damaged = await snap()
  assert.equal((await adm.post('/api/sports/admin/restore', { backup: snapshot }, ADMIN)).status, 400)
  assert.equal((await adm.post('/api/sports/admin/restore', { confirm: 'RESTORE', backup: { format: 'x' } }, ADMIN)).status, 400)
  const broken = JSON.parse(bk.text); broken.tables.registrations[0].party_size = 9999
  assert.equal((await adm.post('/api/sports/admin/restore', { confirm: 'RESTORE', backup: broken }, ADMIN)).status, 400)
  assert.equal(await snap(), damaged, '失敗した復元で、データが変わってはいけない')

  const r = await adm.post('/api/sports/admin/restore', { confirm: 'RESTORE', backup: snapshot }, ADMIN)
  assert.equal(r.status, 200)
  assert.equal(await snap(), original)
  assert.equal((await adm.get('/api/sports/admin/settings')).json.opening_balance, 5000)
  // 復元後も参加者の変更URLが有効 / 管理者のログインとパスワードは維持
  assert.equal((await pub.get('/api/sports/entry', { headers: { 'X-Entry-Token': a.json.token } })).json.registration.name, '保存 一郎')
  assert.equal((await adm.get('/api/sports/admin/dashboard')).status, 200)
  assert.ok((await adm.get('/api/sports/admin/audit')).json.entries.some(e => e.action === 'restore'))
})

test('既存サイトの機能に影響しない: 本番は素通し・旧テスト用アドレスは本番へ転送', async () => {
  const { app } = await setup()
  const web = createClient(app, { host: 'artpaddle.achieve8.jp', ip: '192.0.2.99' })
  assert.equal((await web.get('/about/')).status, 404) // 静的ファイルへ素通し（メンテナンスOFF）
  const stg = createClient(app, { host: 'amami-pickleball-preview.pages.dev', ip: '192.0.2.98' })
  const r = await stg.get('/sports/?x=1')
  assert.equal(r.status, 301, '旧テスト用アドレスは本番ドメインへ転送')
  assert.equal(r.headers.get('location'), 'https://artpaddle.achieve8.jp/sports/?x=1')
  assert.equal(r.headers.get('cache-control'), 'no-store')
  // ログイン用のIDとパスワードは廃止（ログインAPIは存在しない）
  assert.equal((await stg.post('/api/login', { user: 'amami', pass: 'pickleball2025' })).status, 301)
  assert.equal((await web.post('/api/login', { user: 'amami', pass: 'pickleball2025' })).status, 404)
})

test('更新通知(webhook): 合言葉が未設定なら従来どおり／設定済みなら合言葉なしを断る', async () => {
  const calls = []
  const realFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init }); return new Response(null, { status: 204 }) }
  try {
    // ① 合言葉なしの設定（移行期間）: 従来どおり受け付ける
    const open = createClient(await createApp({ GITHUB_PAT: 'pat-test' }), { ip: '192.0.2.50' })
    const r0 = await open.post('/api/webhook', { id: 'x' })
    assert.equal(r0.status, 200)
    assert.equal(calls.length, 1)
    assert.match(calls[0].url, /\/dispatches$/)

    // ② 合言葉あり
    calls.length = 0
    const SECRET = 'test-webhook-secret'
    const app = await createApp({ GITHUB_PAT: 'pat-test', WEBHOOK_SECRET: SECRET })
    const c = createClient(app, { ip: '192.0.2.51' })
    assert.equal((await c.post('/api/webhook', { id: 'x' })).status, 401, '合言葉なしは拒否')
    assert.equal((await c.post('/api/webhook', { id: 'x' }, { headers: { 'X-Webhook-Secret': 'wrong' } })).status, 401, '違う合言葉は拒否')
    assert.equal((await c.post('/api/webhook', { id: 'x' }, { headers: { 'X-MICROCMS-Signature': 'deadbeef' } })).status, 401, '違う署名は拒否')
    assert.equal(calls.length, 0, '拒否したときは GitHub を呼ばない')
    assert.equal((await c.post('/api/webhook', { id: 'x' }, { headers: { 'X-Webhook-Secret': SECRET } })).status, 200)
    assert.equal(calls.length, 1)

    // ③ microCMS の署名（本文のHMAC-SHA256）
    const body = JSON.stringify({ id: 'y', type: 'edit' })
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    const sig = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)))].map(b => b.toString(16).padStart(2, '0')).join('')
    const r3 = await c.post('/api/webhook', body, { raw: true, headers: { 'Content-Type': 'application/json', 'X-MICROCMS-Signature': sig } })
    assert.equal(r3.status, 200)
    assert.equal(calls.length, 2)

    // ④ GitHub がエラーを返しても、中身は外に出さない
    globalThis.fetch = async () => new Response('SECRET-DETAIL', { status: 403 })
    const r4 = await c.post('/api/webhook', { id: 'x' }, { headers: { 'X-Webhook-Secret': SECRET } })
    assert.equal(r4.status, 500)
    assert.ok(!r4.text.includes('SECRET-DETAIL'))
  } finally {
    globalThis.fetch = realFetch
  }
})
