// microCMS で記事を公開・更新したとき、サイトを作り直す（GitHub Actions を起動する）入口。
//
// 【合言葉（WEBHOOK_SECRET）】
//   Cloudflare の環境変数 WEBHOOK_SECRET を設定すると、合言葉のない通知は 401 で断る。
//   microCMS 側の設定（どちらか一方でよい）:
//     ・カスタムヘッダー  X-Webhook-Secret : <合言葉>
//     ・署名（シークレット）に同じ合言葉を設定 → X-MICROCMS-Signature で確認
//   WEBHOOK_SECRET が未設定のときは、従来どおり誰からの通知でも受け付ける（設定前の移行期間用）。

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

// 長さや中身の違いが、処理時間に出ないように比べる
function safeEqual(a, b) {
  const x = new TextEncoder().encode(String(a))
  const y = new TextEncoder().encode(String(b))
  let diff = x.length ^ y.length
  const n = Math.max(x.length, y.length)
  for (let i = 0; i < n; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0)
  return diff === 0
}

async function hmacHex(secret, text) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text))
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('')
}

export async function onRequestPost({ request, env }) {
  const secret = env.WEBHOOK_SECRET
  if (secret) {
    const header = request.headers.get('x-webhook-secret') ?? ''
    const signature = (request.headers.get('x-microcms-signature') ?? '').toLowerCase()
    let ok = header !== '' && safeEqual(header, secret)
    if (!ok && signature) {
      const body = await request.clone().text()
      ok = safeEqual(signature, await hmacHex(secret, body))
    }
    if (!ok) return json({ ok: false, error: 'unauthorized' }, 401)
  }

  const pat = env.GITHUB_PAT
  if (!pat) return json({ ok: false, error: 'GITHUB_PAT not set' }, 500)

  const res = await fetch(
    'https://api.github.com/repos/amanekuartpaddlehk-prog/amami-pickleball-preview/dispatches',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${pat}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
        'User-Agent': 'amami-pickleball-webhook',
      },
      body: JSON.stringify({ event_type: 'microcms-update' }),
    }
  )

  if (res.status === 204) return json({ ok: true })
  // GitHub の応答の中身は、外に出さない
  return json({ ok: false, error: 'dispatch failed', status: res.status }, 500)
}
