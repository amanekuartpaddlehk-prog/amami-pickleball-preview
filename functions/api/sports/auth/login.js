import { wrap, json, getDb, readJson } from '../../../_lib/sports/util.js'
import { login, sessionCookie } from '../../../_lib/sports/auth.js'

export const onRequestPost = wrap(async (ctx) => {
  const body = await readJson(ctx.request, 2000)
  const { token, initial, maxAgeSec } = await login(ctx, body.password)
  const secure = new URL(ctx.request.url).protocol === 'https:'
  return json({ ok: true, initial_password: initial }, 200, { 'Set-Cookie': sessionCookie(token, maxAgeSec, secure) })
})
