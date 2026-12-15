import { wrap, json, fail, getDb } from '../../../_lib/sports/util.js'

export const onRequestGet = wrap(async (ctx) => {
  const db = getDb(ctx)
  const q = new URL(ctx.request.url).searchParams
  const limit = Math.min(200, Math.max(1, Number(q.get('limit')) || 50))
  const where = []
  const params = []
  if (q.get('event_id')) { where.push('event_id = ?'); params.push(Number(q.get('event_id'))) }
  if (q.get('before_id')) { where.push('id < ?'); params.push(Number(q.get('before_id'))) }
  if (params.some(p => !Number.isInteger(p))) fail(400, '指定が正しくありません。', 'invalid')
  const { results } = await db
    .prepare('SELECT id, at, actor, action, entity_type, entity_id, event_id, summary FROM sports_audit_log' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY id DESC LIMIT ?')
    .bind(...params, limit).all()
  return json({ ok: true, entries: results, next_before_id: results.length === limit ? results[results.length - 1].id : null })
})
