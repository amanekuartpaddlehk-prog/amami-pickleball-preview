import { wrap, json, getDb } from '../../../_lib/sports/util.js'
import { destroySession, sessionCookie } from '../../../_lib/sports/auth.js'

export const onRequestPost = wrap(async (ctx) => {
  await destroySession(getDb(ctx), ctx.request)
  const secure = new URL(ctx.request.url).protocol === 'https:'
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0, secure) })
})
