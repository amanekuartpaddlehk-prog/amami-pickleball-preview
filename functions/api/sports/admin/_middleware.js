// /api/sports/admin/* は全て認証必須（既定で拒否）。書き込みは専用ヘッダも必要。
import { wrap, fail, getDb } from '../../../_lib/sports/util.js'
import { getSession } from '../../../_lib/sports/auth.js'

export const onRequest = wrap(async (ctx) => {
  const db = getDb(ctx)
  const session = await getSession(db, ctx.request)
  if (!session) fail(401, 'ログインが必要です。', 'unauthorized')
  if (!['GET', 'HEAD'].includes(ctx.request.method) && ctx.request.headers.get('X-Requested-With') !== 'sports-admin') {
    fail(403, '不正なリクエストです。', 'forbidden')
  }
  ctx.data.session = session
  return ctx.next()
})
