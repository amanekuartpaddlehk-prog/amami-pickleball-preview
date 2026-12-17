import type { ReactNode } from 'react'

// 点数の数え方（ダブルス）の図解。A4の印刷物と同じ作り（ABCDの4人・赤チーム/青チーム）。
// 画像ファイルは使わず、SVG/HTMLで描画する。色は sports.css の .cn-* クラスと下の定数で指定する。

const G = '#1a6b5a'
const GOLD = '#d4a857'
const LG = '#b7dbb1'
const RED = '#bd3e36'
const BLUE = '#1664aa'
const DARK = '#103832'

export type Who = 'A' | 'B' | 'C' | 'D'
export type Side = 'R' | 'L'
export type Pos = Record<Who, Side>
const START: Pos = { A: 'R', B: 'L', C: 'R', D: 'L' }
const WHO: Who[] = ['A', 'B', 'C', 'D']

/** 横向きのコート。赤チーム(A,B)が左、青チーム(C,D)が右。R/L は、それぞれのチームから見た右・左 */
export function CourtH({ pos, server, label, swap = false }: { pos: Pos; server: Who; label: string; swap?: boolean }) {
  const X = 20, Y = 16, W = 420, H = 170
  const half = W / 2, k = (half * 7) / 22, nx = X + half, midy = Y + H / 2, r = 19
  const xy = (p: Who): [number, number] =>
    p === 'A' || p === 'B'
      ? [X + half * 0.16, Y + H * (pos[p] === 'R' ? 0.75 : 0.25)]
      : [X + W - half * 0.16, Y + H * (pos[p] === 'R' ? 0.25 : 0.75)]
  return (
    <svg className="cn-court" viewBox="0 0 460 202" role="img" aria-label={label}>
      <title>{label}</title>
      <rect x={X} y={Y} width={W} height={H} rx={6} fill={LG} />
      <rect x={nx - k} y={Y} width={k} height={H} fill="#edc15e" />
      <rect x={nx} y={Y} width={k} height={H} fill="#edc15e" />
      <rect x={X} y={Y} width={W} height={H} rx={6} fill="none" stroke={G} strokeWidth={4} />
      <path d={`M${nx - k} ${Y}V${Y + H}M${nx + k} ${Y}V${Y + H}M${X} ${midy}H${nx - k}M${nx + k} ${midy}H${X + W}`} fill="none" stroke={G} strokeWidth={4} />
      <path d={`M${nx} ${Y - 8}V${Y + H + 8}`} stroke={DARK} strokeWidth={7} strokeLinecap="round" />
      {swap && (() => {
        const ax = X + half * 0.16 + 66, y1 = Y + H * 0.25, y2 = Y + H * 0.75
        return <path d={`M${ax} ${y1}V${y2}M${ax - 10} ${y1 + 12}L${ax} ${y1}L${ax + 10} ${y1 + 12}M${ax - 10} ${y2 - 12}L${ax} ${y2}L${ax + 10} ${y2 - 12}`} fill="none" stroke={GOLD} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
      })()}
      {WHO.map(p => {
        const [px, py] = xy(p)
        const red = p === 'A' || p === 'B'
        return (
          <g key={p}>
            {p === server && <circle cx={px} cy={py} r={r + 7} fill="none" stroke={GOLD} strokeWidth={6} />}
            <circle cx={px} cy={py} r={r} fill={red ? RED : BLUE} stroke="#fff" strokeWidth={3} />
            <text x={px} y={py + 7} textAnchor="middle" fontSize={21} fontWeight={800} fill="#fff">{p}</text>
            {p === server && <circle cx={px + (red ? r + 17 : -(r + 17))} cy={py} r={8} fill={GOLD} stroke={DARK} strokeWidth={3} />}
          </g>
        )
      })}
    </svg>
  )
}

/** サーブ側のコート（縦向き）。サーブを打つ場所（右/左）を示す */
export function HalfCourt({ dot }: { dot: 'right' | 'left' }) {
  const x = 10, y = 14, w = 120, h = 136, k = (h * 30) / 170
  const px = x + w * (dot === 'right' ? 0.75 : 0.25)
  return (
    <svg className="cn-half" viewBox="0 0 140 164" role="img" aria-label={`コートの${dot === 'right' ? '右' : '左'}側から、サーブを打ちます。`}>
      <rect x={x} y={y} width={w} height={h} rx={5} fill={LG} />
      <rect x={x} y={y} width={w} height={k} fill="#edc15e" />
      <rect x={x} y={y} width={w} height={h} rx={5} fill="none" stroke={G} strokeWidth={4} />
      <path d={`M${x} ${y + k}H${x + w}M${x + w / 2} ${y + k}V${y + h}`} fill="none" stroke={G} strokeWidth={4} />
      <path d={`M${x - 5} ${y - 6}H${x + w + 5}`} stroke={DARK} strokeWidth={7} strokeLinecap="round" />
      <circle cx={px} cy={y + h - 28} r={14} fill={RED} stroke="#fff" strokeWidth={3} />
      <text x={px} y={y + h - 22} textAnchor="middle" fontSize={17} fontWeight={800} fill="#fff">A</text>
    </svg>
  )
}

/** 得点板（赤−青の順）。serving のチームに太い枠とボール */
export function Board({ red, blue, serving }: { red: number; blue: number; serving: 'red' | 'blue' | null }) {
  return (
    <div className="cn-board" role="group" aria-label={`得点板 赤${red}点、青${blue}点`}>
      <div className={`t red${serving === 'red' ? ' serving' : ''}`}><i aria-hidden="true">●</i><b>{red}</b>{serving === 'red' && <em>サーブ</em>}</div>
      <div className={`t blue${serving === 'blue' ? ' serving' : ''}`}><i aria-hidden="true">▲</i><b>{blue}</b>{serving === 'blue' && <em>サーブ</em>}</div>
    </div>
  )
}

/** サーブ前に言う点数（3つの数字）。first/second は色（赤・青）、third は黒 */
export function Call({ nums, first }: { nums: [number, number, number]; first: 'red' | 'blue' }) {
  const second = first === 'red' ? 'blue' : 'red'
  return (
    <div className="cn-call" role="group" aria-label={`サーブ前に言う点数 ${nums.join('、')}`}>
      <span className={first}>{nums[0]}</span><i aria-hidden="true">−</i>
      <span className={second}>{nums[1]}</span><i aria-hidden="true">−</i>
      <span className="dark">{nums[2]}</span>
    </div>
  )
}

/* ---------- まずはこれだけ（かんたん版） ---------- */
export function CountEasy() {
  return (
    <div className="cn-easy">
      {/* ① 点数を声に出す */}
      <section className="cn-step">
        <h3 className="cn-head"><span className="cn-no">1</span>サーブの前に、点数を声に出して言う</h3>
        <CourtH pos={START} server="A" label="赤チームのAさんとBさん、青チームのCさんとDさん。Aさんがボールを持ってサーブします。" />
        <p className="cn-legend"><b className="r">赤チーム＝A・B</b>　<b className="b">青チーム＝C・D</b>　金の丸＝サーブする人（ボール）</p>
        <div className="cn-digits">
          <div className="d red"><div className="box">0</div><div className="c1">赤チームの点</div><div className="c2">いま 0点</div></div>
          <i aria-hidden="true">−</i>
          <div className="d blue"><div className="box">0</div><div className="c1">青チームの点</div><div className="c2">いま 0点</div></div>
          <i aria-hidden="true">−</i>
          <div className="d dark"><div className="box">2</div><div className="c1">サーブの順番</div><div className="c2">＝2人目</div></div>
        </div>
        <p className="cn-pill">Aさんが「0-0-2」と言ってサーブ</p>
        <ul className="cn-defs">
          <li><b>1人目</b>＝サーブ権が来て、最初に打つ人</li>
          <li><b>2人目</b>＝そのパートナー</li>
          <li><b>「2」の理由</b>：ゲーム最初のサーブだけ、Aさん1人でサーブするので「2人目」扱い。負けたら、すぐ相手チームのサーブになります。</li>
        </ul>
      </section>

      {/* ② ラリーのあと */}
      <section className="cn-step">
        <h3 className="cn-head"><span className="cn-no">2</span>ラリーが終わったら、どちらか</h3>
        <div className="cn-two">
          <div className="cn-card win">
            <div className="band"><span className="mark" aria-hidden="true">＋</span>サーブ側が勝った</div>
            <p className="big">1点入る</p>
            <CourtH pos={{ A: 'L', B: 'R', C: 'R', D: 'L' }} server="A" label="Aさんが左、Bさんが右に入れかわり、Aさんがもう一度サーブします。" swap />
            <p className="txt">AさんとBさんが左右を入れかわり、<br />Aさんがもう一度サーブ</p>
            <div className="ex"><span className="lab">言う点数の例</span><b>0-0-2 → 1-0-2</b></div>
          </div>
          <div className="cn-card lose">
            <div className="band"><span className="mark" aria-hidden="true">×</span>サーブ側が負けた</div>
            <p className="big">点は入らない</p>
            <div className="chain" role="group" aria-label="サーブの順番。Cさん（1人目）、Dさん（2人目）、そのあと赤チーム。">
              <div><span className="c blue">C</span><small>1人目</small></div>
              <i aria-hidden="true">→</i>
              <div><span className="c blue">D</span><small>2人目</small></div>
              <i aria-hidden="true">→</i>
              <div><span className="c red2"><b>A</b><b>B</b></span><small>赤チーム</small></div>
            </div>
            <p className="txt"><b>サーブが次の人へ移ります</b><br />1人目が負けたら2人目、<br />2人目も負けたら相手チームのサーブ</p>
            <div className="compare">
              <p className="t">得点板は「赤−青」。言うときは、サーブ側が先</p>
              <div className="row">
                <div><Board red={2} blue={0} serving="blue" /><small>得点板（青がサーブ）</small></div>
                <span className="arr" aria-hidden="true">→</span>
                <div><Call nums={[0, 2, 1]} first="blue" /><small>言う点数（青の点が先）</small></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ③ 右か左か */}
      <section className="cn-step">
        <h3 className="cn-head"><span className="cn-no">3</span>サーブを打つ場所は、点数で決まる</h3>
        <div className="cn-two">
          <div className="cn-side">
            <HalfCourt dot="right" />
            <div><small>サーブ側の点数が</small><b className="big">偶数 → 右</b><small>（0・2・4・6…）</small></div>
          </div>
          <div className="cn-side">
            <HalfCourt dot="left" />
            <div><small>サーブ側の点数が</small><b className="big">奇数 → 左</b><small>（1・3・5・7…）</small></div>
          </div>
        </div>
      </section>
    </div>
  )
}

/* ---------- 6コマの例 ---------- */
interface Step {
  server: Who
  lead: string
  leadTeam: 'red' | 'blue' | null
  red: number
  blue: number
  call: [number, number, number]
  pos: Pos
  third: string
  text: string
}

const WALK: Step[] = [
  { server: 'A', lead: 'ゲームのはじまり', leadTeam: null, red: 0, blue: 0, call: [0, 0, 2], pos: START, third: 'Aさん＝2人目',
    text: '赤チームのAさんがサーブします。ゲーム最初のサーブだけは、Aさん1人でサーブするので、「2人目」として始めます（3つ目の数字が2）。点数は0点（偶数）なので、右から打ちます。' },
  { server: 'A', lead: '赤がラリーに勝った', leadTeam: 'red', red: 1, blue: 0, call: [1, 0, 2], pos: { A: 'L', B: 'R', C: 'R', D: 'L' }, third: 'Aさん＝2人目',
    text: 'サーブしていた赤チームが勝ったので、赤に1点。AさんとBさんが左右を入れかわって、Aさんがもう一度サーブします。1点（奇数）なので、左から。言う点数は「1-0-2」です。' },
  { server: 'A', lead: '赤がまたラリーに勝った', leadTeam: 'red', red: 2, blue: 0, call: [2, 0, 2], pos: START, third: 'Aさん＝2人目',
    text: 'また赤に1点で、2点です。2人が入れかわって、Aさんは右へ戻ります（2点＝偶数＝右）。言う点数は「2-0-2」です。' },
  { server: 'C', lead: '青がラリーに勝った', leadTeam: 'blue', red: 2, blue: 0, call: [0, 2, 1], pos: START, third: 'Cさん＝1人目',
    text: 'サーブしていたAさんが負けたので、赤に点は入りません（青にも入りません）。Aさんは「2人目」だったので、サーブは青チームに移ります（サイドアウト）。青の最初にサーブするCさんが1人目です。青は0点（偶数）なので右から。言う順番は、サーブする青の点が先なので「0-2-1」です（得点板は赤2・青0）。' },
  { server: 'D', lead: '赤がラリーに勝った', leadTeam: 'red', red: 2, blue: 0, call: [0, 2, 2], pos: { A: 'R', B: 'L', C: 'L', D: 'R' }, third: 'Dさん＝2人目',
    text: 'サーブしていた青のCさんが負けました。勝った赤にも点は入りません（サーブ側ではないため）。1人目のCさんが負けたので、パートナーのDさんが2人目としてサーブします。青はまだ0点（偶数）なので、Dさんは右から。言う点数は「0-2-2」です。' },
  { server: 'D', lead: '青がラリーに勝った', leadTeam: 'blue', red: 2, blue: 1, call: [1, 2, 2], pos: START, third: 'Dさん＝2人目',
    text: '青に1点。CさんとDさんが左右を入れかわって、Dさんは左から（1点＝奇数＝左）。言う点数は「1-2-2」です。このあとDさんも負けると、サーブは赤チームに戻ります。' },
]

export function ScoreWalk() {
  return (
    <ol className="cn-walk">
      {WALK.map((s, i) => {
        const red = s.server === 'A' || s.server === 'B'
        return (
          <li key={i} className="cn-walk-step">
            <h3 className={`h ${s.leadTeam ?? ''}`}><span className="n">{i + 1}</span>{s.lead}</h3>
            <CourtH pos={s.pos} server={s.server} label={`${s.server}さんがサーブします。`} />
            <div className="rows">
              <div><small>得点板（赤−青の順）</small><Board red={s.red} blue={s.blue} serving={red ? 'red' : 'blue'} /></div>
              <div><small className={red ? 'red' : 'blue'}>{red ? '赤' : '青'}のサーブ → {red ? '赤' : '青'}の点が先に</small><Call nums={s.call} first={red ? 'red' : 'blue'} /><small className="third">3つ目：{s.third}</small></div>
            </div>
            <p className="txt">{s.text}</p>
          </li>
        )
      })}
    </ol>
  )
}

/* ---------- 用語・よくある疑問 ---------- */
export function Glossary() {
  const items: [string, string][] = [
    ['ラリー', 'サーブから、ミスが出るまでの打ち合いです。'],
    ['サーブ側／相手側', 'サーブをしているチーム／サーブを受けるチームです。'],
    ['フォールト', 'ミスのことです。'],
    ['サイドアウト', 'サーブ権が、相手チームに移ることです。'],
  ]
  return (
    <dl className="cn-gloss">
      {items.map(([t, d]) => (<div key={t}><dt>{t}</dt><dd>{d}</dd></div>))}
    </dl>
  )
}

export function Faq() {
  const qa: [string, ReactNode][] = [
    ['得点板の点数と、言う点数が違うのはなぜ？', <>得点板は「赤−青」の順に書きますが、声に出すときは<b>サーブしている側の点を先に</b>言うルールだからです。赤がサーブなら同じ順、青がサーブなら青の点が先になります。数字は同じで、並べ方が変わるだけです。最後の数字（1か2）は、言うときに足します。</>],
    ['ゲームのはじめが「0-0-2」なのは？', <>最後の「2」は、「2人目」という意味です。ゲーム最初のサーブだけは、1人しかサーブしないので、「2人目」として始めます。そのため、最初のサーブ側が負けたら、すぐ相手チームのサーブになります。</>],
    ['1人目・2人目は、どうやって決まる？', <>サーブ権が回ってきたとき、最初にサーブを打つ人が<b>1人目</b>、そのパートナーが<b>2人目</b>です。1人目が負けたら2人目に交代します。試合の中で迷ったら、点数のコールを聞いて、全員で確認します。</>],
    ['右・左は、どうやって決まる？', <>サーブ側の点数で決まります。<b>偶数（0・2・4…）なら右、奇数（1・3・5…）なら左</b>から打ちます。点が入ったときは、サーブした人とパートナーが、左右を入れかわります。</>],
    ['サーブ側が負けたとき、点数は変わる？', <>変わりません。点が入るのは、サーブしているチームがラリーに勝ったときだけです。負けたときは、サーブが次の人（または相手チーム）に移ります。</>],
    ['わからなくなったら？', <>遠慮せずに、プレーを止めて、みんなで確認して大丈夫です。点数を声に出して言うのは、4人全員で、いまの点数とサーブの順番をそろえるためです。</>],
    ['シングルスは？', <>ここまでは、ダブルスの説明です。シングルスは、サーブの順番がないので、言う点数は2つの数字（サーブ側の点 − 相手側の点）になります。</>],
    ['何点で、試合は終わる？', <>11点を先に取ったチームの勝ちです。ただし、2点差がつくまで続けます（11対10なら続行、12対10で勝ち）。当日の進め方は、スタッフの案内に従ってください。</>],
  ]
  return (
    <div className="cn-faq">
      {qa.map(([q, a]) => (
        <details key={q}>
          <summary>{q}</summary>
          <p>{a}</p>
        </details>
      ))}
    </div>
  )
}
