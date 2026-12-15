import { wrap, json, getDb } from '../../../_lib/sports/util.js'
import { getSession, isInitialPassword } from '../../../_lib/sports/auth.js'

export const onRequestGet = wrap(async (ctx) => {
  const db = getDb(ctx)
  const session = await getSession(db, ctx.request)
  if (!session) return json({ ok: true, authenticated: false })
  return json({ ok: true, authenticated: true, initial_password: await isInitialPassword(db) })
})
