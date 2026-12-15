// 管理者パスワードの変更（保存はハッシュのみ。変更後は他の端末のログインを無効化）
import { wrap, json, fail, getDb, readJson, ipHash, rateLimit, auditStmt } from '../../../_lib/sports/util.js'
import { checkPassword, saveNewPassword } from '../../../_lib/sports/auth.js'

export const onRequestPost = wrap(async (ctx) => {
  const db = getDb(ctx)
  await rateLimit(db, `pw:${await ipHash(db, ctx.request)}`, 10, 3600)
  const body = await readJson(ctx.request, 2000)
  if (typeof body.current !== 'string' || typeof body.next !== 'string') fail(400, '入力内容が正しくありません。', 'invalid')
  if (!(await checkPassword(ctx.env, db, body.current)).ok) fail(403, '現在のパスワードが違います。', 'bad_password')
  if (body.next.length < 4 || body.next.length > 100) fail(400, '新しいパスワードは4〜100文字で入力してください。', 'invalid')
  if (body.next === body.current) fail(400, '現在と同じパスワードは設定できません。', 'invalid')
  await saveNewPassword(db, ctx.data.session, body.next)
  await auditStmt(db, { action: 'password_change', entityType: 'setting', summary: '管理者パスワードを変更' }).run()
  return json({ ok: true, weak: body.next.length < 8 })
})
