import { wrap, json, getDb, readJson, toInt, cleanText, nowIso, auditStmt } from '../../../_lib/sports/util.js'
import { getOpeningBalance, setSetting } from '../../../_lib/sports/queries.js'
import { isInitialPassword } from '../../../_lib/sports/auth.js'

export const onRequestGet = wrap(async (ctx) => {
  const db = getDb(ctx)
  const ob = await getOpeningBalance(db)
  return json({ ok: true, opening_balance: ob.amount, opening_balance_note: ob.note, initial_password: await isInitialPassword(db) })
})

export const onRequestPatch = wrap(async (ctx) => {
  const db = getDb(ctx)
  const body = await readJson(ctx.request, 2000)
  const before = await getOpeningBalance(db)
  const amount = toInt(body.opening_balance, { field: '初期繰越金', min: -10000000, max: 10000000 })
  const note = cleanText(body.opening_balance_note, { field: 'メモ', max: 100, required: false })
  const ts = nowIso()
  await setSetting(db, 'opening_balance', amount, ts)
  await setSetting(db, 'opening_balance_note', note, ts)
  await auditStmt(db, {
    action: 'opening_balance', entityType: 'setting', summary: `初期繰越金を ${before.amount.toLocaleString('ja-JP')}円 → ${amount.toLocaleString('ja-JP')}円 に変更`,
    before, after: { amount, note },
  }).run()
  return json({ ok: true, opening_balance: amount, opening_balance_note: note })
})
