// ルール説明用の図（すべてSVG/HTMLで描画。画像ファイルは使わない）
// 色は sports.css の .gd-* クラスで指定する。

/** コート図。variant="names" は各部の名前、"serve" はサーブの打つ向き */
export function CourtDiagram({ variant }: { variant: 'names' | 'serve' }) {
  // 1フィート = 10px。幅20ft(6.10m) × 長さ44ft(13.41m)
  const X = 70, Y = 40, W = 200, H = 440
  const netY = Y + H / 2 // 260
  const kTop = netY - 70 // キッチン(7ft)の端
  const kBot = netY + 70
  const midX = X + W / 2
  const names = variant === 'names'
  return (
    <svg className="gd-svg" viewBox="0 0 340 520" role="img" aria-labelledby={`court-${variant}-t`}>
      <title id={`court-${variant}-t`}>
        {names
          ? 'コートを上から見た図。真ん中にネット。ネットの両側2.13mがキッチン。その外側が左右2つのサービスエリア。'
          : 'サーブを上から見た図。サーブは、自分の右側から、ネットをこえて、ななめ向かいのサービスエリアへ打つ。'}
      </title>
      {/* コート全体 */}
      <rect className="gd-court" x={X} y={Y} width={W} height={H} />
      {/* キッチン */}
      <rect className="gd-kitchen" x={X} y={kTop} width={W} height={70} />
      <rect className="gd-kitchen" x={X} y={netY} width={W} height={70} />
      {/* サービスエリアの色 */}
      {names && (
        <>
          <rect className="gd-service" x={X} y={Y} width={W / 2} height={kTop - Y} />
          <rect className="gd-service alt" x={midX} y={Y} width={W / 2} height={kTop - Y} />
          <rect className="gd-service alt" x={X} y={kBot} width={W / 2} height={Y + H - kBot} />
          <rect className="gd-service" x={midX} y={kBot} width={W / 2} height={Y + H - kBot} />
        </>
      )}
      {!names && (
        <>
          <rect className="gd-target" x={X} y={Y} width={W / 2} height={kTop - Y} />
          <rect className="gd-from" x={midX} y={kBot} width={W / 2} height={Y + H - kBot} />
        </>
      )}
      {/* ライン */}
      <rect className="gd-line" x={X} y={Y} width={W} height={H} fill="none" />
      <line className="gd-line" x1={X} y1={kTop} x2={X + W} y2={kTop} />
      <line className="gd-line" x1={X} y1={kBot} x2={X + W} y2={kBot} />
      <line className="gd-line" x1={midX} y1={Y} x2={midX} y2={kTop} />
      <line className="gd-line" x1={midX} y1={kBot} x2={midX} y2={Y + H} />
      {/* ネット */}
      <line className="gd-net" x1={X - 14} y1={netY} x2={X + W + 14} y2={netY} />
      <text className="gd-label net" x={X + W + 18} y={netY + 4}>ネット</text>

      {names ? (
        <>
          <text className="gd-label" x={midX} y={Y - 12} textAnchor="middle">ベースライン（奥のライン）</text>
          <text className="gd-label" x={midX} y={Y + H + 24} textAnchor="middle">ベースライン</text>
          <text className="gd-label strong" x={midX} y={netY - 30} textAnchor="middle">キッチン</text>
          <text className="gd-label small" x={midX} y={netY - 14} textAnchor="middle">（ボレー禁止ゾーン）</text>
          <text className="gd-label strong" x={midX} y={netY + 40} textAnchor="middle">キッチン</text>
          <text className="gd-label strong" x={X + W / 4} y={Y + 105} textAnchor="middle">サービス</text>
          <text className="gd-label strong" x={X + W / 4} y={Y + 123} textAnchor="middle">エリア</text>
          <text className="gd-label strong" x={X + (W * 3) / 4} y={Y + 105} textAnchor="middle">サービス</text>
          <text className="gd-label strong" x={X + (W * 3) / 4} y={Y + 123} textAnchor="middle">エリア</text>
          <text className="gd-label strong" x={X + W / 4} y={Y + H - 105} textAnchor="middle">サービス</text>
          <text className="gd-label strong" x={X + W / 4} y={Y + H - 87} textAnchor="middle">エリア</text>
          <text className="gd-label strong" x={X + (W * 3) / 4} y={Y + H - 105} textAnchor="middle">サービス</text>
          <text className="gd-label strong" x={X + (W * 3) / 4} y={Y + H - 87} textAnchor="middle">エリア</text>
          {/* 寸法 */}
          <line className="gd-dim" x1={X} y1={Y + H + 38} x2={X + W} y2={Y + H + 38} />
          <text className="gd-label small" x={midX} y={Y + H + 54} textAnchor="middle">横 6.1m</text>
          <line className="gd-dim" x1={X - 22} y1={Y} x2={X - 22} y2={Y + H} />
          <text className="gd-label small" x={X - 30} y={netY} textAnchor="middle" transform={`rotate(-90 ${X - 30} ${netY})`}>たて 13.4m</text>
          <line className="gd-dim" x1={X + W + 20} y1={kTop} x2={X + W + 20} y2={netY} />
          <text className="gd-label small" x={X + W + 26} y={kTop + 38}>2.13m</text>
        </>
      ) : (
        <>
          <text className="gd-label strong" x={X + (W * 3) / 4} y={Y + H - 75} textAnchor="middle">打つ人</text>
          <text className="gd-label small" x={X + (W * 3) / 4} y={Y + H - 58} textAnchor="middle">（右側から）</text>
          <text className="gd-label strong" x={X + W / 4} y={Y + 100} textAnchor="middle">ここに</text>
          <text className="gd-label strong" x={X + W / 4} y={Y + 118} textAnchor="middle">入れる</text>
          <text className="gd-label small" x={midX} y={netY - 30} textAnchor="middle">キッチンには入れない</text>
          <defs>
            <marker id="gd-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0 0 L10 5 L0 10 z" className="gd-arrowhead" />
            </marker>
          </defs>
          <path className="gd-path" d={`M ${X + (W * 3) / 4} ${Y + H - 100} Q ${midX} ${netY + 10} ${X + W / 4 + 8} ${Y + 150}`} markerEnd="url(#gd-arrow)" />
        </>
      )}
    </svg>
  )
}

/** 2バウンドルール：4コマ（横から見た図）。1コマ＝1球ぶん */
export function TwoBounceDiagram() {
  const gy = 84 // 地面
  const nx = 100 // ネット
  const steps: {
    n: string; cap: string; sub: string; ok: boolean
    path: string; bounce?: { x: number }; hit: { x: number; y: number }
  }[] = [
    { n: '①', cap: 'サーブ', sub: '相手のコートで、1回バウンド', ok: false, path: `M 28 38 Q 100 6 160 ${gy - 6}`, bounce: { x: 160 }, hit: { x: 28, y: 38 } },
    { n: '②', cap: 'リターン', sub: 'レシーブ側は、バウンドしてから打つ', ok: false, path: `M 172 40 Q 100 8 40 ${gy - 6}`, bounce: { x: 40 }, hit: { x: 172, y: 40 } },
    { n: '③', cap: '3球目', sub: 'サーブ側も、バウンドしてから打つ', ok: false, path: `M 40 40 Q 110 4 170 38`, hit: { x: 40, y: 40 } },
    { n: '④', cap: '4球目から', sub: 'ノーバウンドで打ってもOK', ok: true, path: `M 170 38 Q 100 4 30 40`, hit: { x: 170, y: 38 } },
  ]
  return (
    <div className="gd-bounce-grid" role="group" aria-label="2バウンドルールの図。1球目から4球目まで。">
      {steps.map((s, i) => (
        <figure key={s.n} className={`gd-bounce-step${s.ok ? ' ok' : ''}`}>
          <svg viewBox="0 0 200 120" role="img" aria-labelledby={`tb-${i}-t`}>
            <title id={`tb-${i}-t`}>{`${s.cap}。${s.sub}。`}</title>
            <defs>
              <marker id={`tb-arrow-${i}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M0 0 L10 5 L0 10 z" className={`gd-arrowhead${s.ok ? ' ok' : ''}`} />
              </marker>
            </defs>
            <line className="gd-ground" x1={6} y1={gy} x2={194} y2={gy} />
            <line className="gd-net" x1={nx} y1={gy} x2={nx} y2={gy - 26} />
            <text className="gd-label small" x={50} y={gy + 20} textAnchor="middle">サーブ側</text>
            <text className="gd-label small" x={150} y={gy + 20} textAnchor="middle">レシーブ側</text>
            <path className={`gd-path${s.ok ? ' ok' : ''}`} d={s.path} markerEnd={`url(#tb-arrow-${i})`} />
            <circle className="gd-hit" cx={s.hit.x} cy={s.hit.y} r={4} />
            {s.bounce && <circle className="gd-bounce" cx={s.bounce.x} cy={gy - 5} r={6} />}
          </svg>
          <figcaption>
            <span className="gd-bn">{s.n}</span> <b>{s.cap}</b>
            <span className="gd-bsub">{s.sub}</span>
          </figcaption>
        </figure>
      ))}
    </div>
  )
}

/** キッチン（ノンボレーゾーン）のOK/NG（横から見た図） */
export function KitchenDiagram({ kind }: { kind: 'ng' | 'ok' }) {
  const ng = kind === 'ng'
  const gy = 120
  const netX = 220
  const kx = netX - 90 // キッチンの端（ネットから2.13mぶん）
  const px = ng ? 160 : 90 // 人の位置
  return (
    <svg className="gd-svg kitchen" viewBox="0 0 300 170" role="img" aria-labelledby={`kitchen-${kind}-t`}>
      <title id={`kitchen-${kind}-t`}>
        {ng
          ? 'NGの例。ボールが地面に落ちる前に打つとき、足がキッチンの中に入っている。'
          : 'OKの例。ボールが1回バウンドしたあとなら、キッチンの中に入って打ってよい。また、キッチンの外から打つのもよい。'}
      </title>
      <rect className="gd-kitchen" x={kx} y={gy - 4} width={netX - kx} height={10} />
      <line className="gd-ground" x1={8} y1={gy + 6} x2={292} y2={gy + 6} />
      <line className="gd-net" x1={netX} y1={gy + 6} x2={netX} y2={gy - 30} />
      <text className="gd-label small" x={(kx + netX) / 2} y={gy + 24} textAnchor="middle">キッチン</text>
      {/* 人 */}
      <circle className="gd-person" cx={px} cy={gy - 52} r={8} />
      <line className="gd-person-line" x1={px} y1={gy - 44} x2={px} y2={gy - 18} />
      <line className="gd-person-line" x1={px} y1={gy - 18} x2={px - 7} y2={gy + 4} />
      <line className="gd-person-line" x1={px} y1={gy - 18} x2={px + 7} y2={gy + 4} />
      <line className="gd-person-line" x1={px} y1={gy - 38} x2={px + 20} y2={gy - 48} />
      <line className="gd-person-line" x1={px + 20} y1={gy - 48} x2={px + 26} y2={gy - 56} />
      {/* ボール */}
      <circle className="gd-ball" cx={px + 40} cy={gy - 66} r={6} />
      {ng ? (
        <>
          <text className="gd-mark ng" x={150} y={22} textAnchor="middle">× ノーバウンドで打つとき</text>
          <text className="gd-label small" x={150} y={40} textAnchor="middle">足がキッチンに入るとNG</text>
        </>
      ) : (
        <>
          <text className="gd-mark ok" x={150} y={22} textAnchor="middle">○ 外から、または、バウンド後</text>
          <text className="gd-label small" x={150} y={40} textAnchor="middle">バウンドしたら入って打ってOK</text>
        </>
      )}
    </svg>
  )
}
