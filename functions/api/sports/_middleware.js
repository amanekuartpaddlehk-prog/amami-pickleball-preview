// /api/sports/* 共通: 書き込みの送信元チェック(CSRF) / DB接続確認 / キャッシュ・検索除外ヘッダ
import { wrap, getDb } from '../../_lib/sports/util.js'
import { assertSameOrigin } from '../../_lib/sports/auth.js'

export const onRequest = wrap(async (ctx) => {
  assertSameOrigin(ctx.request)
  getDb(ctx)
  const res = await ctx.next()
  const headers = new Headers(res.headers)
  headers.set('Cache-Control', 'no-store')
  headers.set('X-Robots-Tag', 'noindex, nofollow')
  headers.set('X-Content-Type-Options', 'nosniff')
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
})
