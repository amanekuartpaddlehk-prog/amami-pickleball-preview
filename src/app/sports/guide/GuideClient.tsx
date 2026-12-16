'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { NOTICE_BLOCKS, type GuideTabId } from '../_lib/guideContent'
import { CourtDiagram, KitchenDiagram, TwoBounceDiagram } from './diagrams'

const TABS: { id: GuideTabId; label: string; icon: string }[] = [
  { id: 'about', label: 'はじめに', icon: '🏓' },
  { id: 'rules', label: 'ルール', icon: '📏' },
  { id: 'manner', label: 'マナー', icon: '🤝' },
  { id: 'notice', label: '注意事項', icon: '⚠️' },
]

const isTab = (v: string): v is GuideTabId => TABS.some(t => t.id === v)

export default function GuideClient() {
  const [tab, setTab] = useState<GuideTabId>('about')
  const listRef = useRef<HTMLDivElement>(null)

  // URLの #rules などで、開くタブを指定できる（申し込み画面からのリンク用）
  useEffect(() => {
    const read = () => {
      const h = window.location.hash.replace(/^#/, '')
      if (isTab(h)) setTab(h)
    }
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])

  const select = useCallback((id: GuideTabId, focus = false) => {
    setTab(id)
    try { window.history.replaceState(null, '', `#${id}`) } catch { /* ignore */ }
    window.scrollTo({ top: 0 })
    if (focus) listRef.current?.querySelector<HTMLButtonElement>(`#guide-tab-${id}`)?.focus()
  }, [])

  const onKey = (e: React.KeyboardEvent) => {
    const i = TABS.findIndex(t => t.id === tab)
    if (e.key === 'ArrowRight') { e.preventDefault(); select(TABS[(i + 1) % TABS.length].id, true) }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); select(TABS[(i + TABS.length - 1) % TABS.length].id, true) }
    else if (e.key === 'Home') { e.preventDefault(); select(TABS[0].id, true) }
    else if (e.key === 'End') { e.preventDefault(); select(TABS[TABS.length - 1].id, true) }
  }

  return (
    <>
      <div className="sp-guide-tabs" role="tablist" aria-label="案内の項目" ref={listRef} onKeyDown={onKey}>
        {TABS.map(t => (
          <button
            key={t.id}
            id={`guide-tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-controls={`guide-panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            className="sp-guide-tab"
            onClick={() => select(t.id)}
          >
            <span className="ico" aria-hidden="true">{t.icon}</span>
            {t.label}
          </button>
        ))}
      </div>

      <main className="sp-main sp-guide">
        <div id={`guide-panel-${tab}`} role="tabpanel" aria-labelledby={`guide-tab-${tab}`} tabIndex={0}>
          {tab === 'about' && <AboutPanel go={select} />}
          {tab === 'rules' && <RulesPanel />}
          {tab === 'manner' && <MannerPanel />}
          {tab === 'notice' && <NoticePanel />}
        </div>

        <nav className="sp-guide-foot" aria-label="ほかの項目">
          {TABS.filter(t => t.id !== tab).map(t => (
            <button key={t.id} type="button" className="sp-btn sm ghost" onClick={() => select(t.id)}>
              {t.icon} {t.label}
            </button>
          ))}
        </nav>
        <a className="sp-btn lg block" href="/sports/" style={{ marginTop: 16 }}>参加申し込みページへ</a>
      </main>
    </>
  )
}

/* ---------- はじめに ---------- */
function AboutPanel({ go }: { go: (id: GuideTabId) => void }) {
  return (
    <div className="sp-stack">
      <h1 className="sp-h2">ピックルボールとは？</h1>
      <section className="sp-card">
        <p className="sp-lead">
          ピックルボールは、テニス・卓球・バドミントンを合わせたような、ラケットスポーツです。
          コートが小さく、ボールもゆっくり飛ぶので、はじめての方でもすぐに楽しめます。
          年齢や運動の経験に関係なく、みんなで一緒に遊べます。
        </p>
      </section>

      <section className="sp-card">
        <h2 className="sp-h3">3つのとくちょう</h2>
        <ul className="sp-feature">
          <li><span className="ico" aria-hidden="true">📐</span><div><b>コートが小さい</b><br />バドミントンと同じくらいの広さ。あまり走らなくても、ボールに届きます。</div></li>
          <li><span className="ico" aria-hidden="true">🟡</span><div><b>ボールがゆっくり</b><br />穴のあいた軽いプラスチックのボール。速すぎないので、目で追いやすいです。</div></li>
          <li><span className="ico" aria-hidden="true">👥</span><div><b>4人で楽しむ</b><br />ふつうは2対2（ダブルス）。仲間と声をかけ合って遊びます。</div></li>
        </ul>
      </section>

      <section className="sp-card">
        <h2 className="sp-h3">使うもの</h2>
        <ul className="sp-bullets">
          <li><b>パドル</b>：板のような形のラケット。ガットは張っていません。</li>
          <li><b>ボール</b>：穴のあいたプラスチック製。</li>
          <li><b>ネット</b>：コートの真ん中に張ります。</li>
        </ul>
        <p className="sp-muted sp-small" style={{ marginBottom: 0 }}>
          服装は、動きやすい服と、運動用のシューズでおいでください。飲み物とタオルもあると安心です。
          会場のきまりや、パドルの貸し出しについては、各回の案内に従ってください。
        </p>
      </section>

      <section className="sp-card sp-start">
        <h2 className="sp-h3">まずはこの3つだけ覚えましょう</h2>
        <ol className="sp-steps">
          <li><b>サーブは下から打つ</b>（ななめ向かいへ）</li>
          <li><b>最初の2回は、バウンドさせてから打つ</b>（2バウンドルール）</li>
          <li><b>ネットの近くの「キッチン」では、ノーバウンドで打たない</b></li>
        </ol>
        <button type="button" className="sp-btn block" onClick={() => go('rules')}>図でくわしく見る →</button>
      </section>
    </div>
  )
}

/* ---------- ルール ---------- */
function RulesPanel() {
  return (
    <div className="sp-stack">
      <h1 className="sp-h2">ルールと数え方</h1>
      <Alert>
        ここに書いたのは、基本のルールです。当日の進め方（何点で終わるか、メンバーの交代など）は、その日のスタッフの案内に従ってください。
      </Alert>

      <section className="sp-card">
        <h2 className="sp-h3">① コートの名前</h2>
        <div className="sp-fig"><CourtDiagram variant="names" /></div>
        <ul className="sp-bullets">
          <li><b>キッチン</b>（ノンボレーゾーン）：ネットから2.13mの場所。ここではノーバウンドで打てません。</li>
          <li><b>サービスエリア</b>：サーブを入れる場所。真ん中の線で、左右に分かれています。</li>
          <li>ライン（線）の上に落ちたボールは<b>「イン」</b>です。</li>
        </ul>
      </section>

      <section className="sp-card">
        <h2 className="sp-h3">② サーブのしかた</h2>
        <div className="sp-fig"><CourtDiagram variant="serve" /></div>
        <ul className="sp-bullets">
          <li>ボールを<b>下から</b>（アンダーハンド）、<b>腰より低い位置</b>で打ちます。</li>
          <li>自分の<b>右側から</b>、ネットをこえて、<b>ななめ向かい</b>のサービスエリアへ入れます。</li>
          <li>キッチン（ラインをふくむ）に落ちたら、ミスです。</li>
          <li>サーブは<b>1回だけ</b>。失敗したら、サーブ権が移ります。</li>
        </ul>
      </section>

      <section className="sp-card">
        <h2 className="sp-h3">③ 2バウンドルール</h2>
        <div className="sp-fig"><TwoBounceDiagram /></div>
        <ol className="sp-steps">
          <li><b>1球目</b>（サーブ）：レシーブ側のコートで<b>1回バウンド</b>させます。</li>
          <li><b>2球目</b>（リターン）：レシーブ側は、サーブを<b>1回バウンドさせてから</b>打ち返します。</li>
          <li><b>3球目</b>：サーブ側も、返ってきたボールを<b>1回バウンドさせてから</b>打ちます。</li>
          <li><b>4球目から</b>：バウンドさせても、<b>ノーバウンド</b>（ボレー）で打ってもOKです。</li>
        </ol>
      </section>

      <section className="sp-card">
        <h2 className="sp-h3">④ キッチンのルール</h2>
        <div className="sp-fig two">
          <KitchenDiagram kind="ng" />
          <KitchenDiagram kind="ok" />
        </div>
        <ul className="sp-bullets">
          <li>ノーバウンドで打つ（ボレー）とき、<b>足がキッチンやその線にふれてはいけません</b>。打ったあとの勢いで入っても、ミスです。</li>
          <li>ボールが<b>1回バウンドしたあと</b>なら、キッチンに入って打っても大丈夫です。</li>
          <li>キッチンに立っているだけなら、ミスではありません。</li>
        </ul>
      </section>

      <section className="sp-card">
        <h2 className="sp-h3">⑤ 点数の数え方</h2>
        <ScoreDiagram />
        <ul className="sp-bullets">
          <li><b>点が入るのは、サーブ側だけ</b>です。サーブ側がラリーに勝つと1点。そのまま同じ人が、左右を替えてサーブを続けます。</li>
          <li>サーブ側がラリーに負けたら、点は入りません。<b>1人目</b>の人が負けたら<b>2人目</b>の人へ。<b>2人目</b>の人が負けたら、<b>相手のチームにサーブ権</b>が移ります。</li>
          <li><b>11点を先に取ったチームの勝ち</b>です。ただし、<b>2点差</b>がつくまで続けます。</li>
          <li>サーブ側の<b>点数が偶数</b>（0・2・4…）なら<b>右</b>から、<b>奇数</b>（1・3・5…）なら<b>左</b>からサーブします。</li>
          <li>ゲームのはじめだけ、最初のサーブ側は「2人目」から始まります（1回負けたら、すぐ相手のサーブ）。</li>
        </ul>
      </section>

      <section className="sp-card">
        <h2 className="sp-h3">ミス（フォールト）になるとき</h2>
        <ul className="sp-bullets">
          <li>ボールが、ネットにかかる・ラインの外に落ちる</li>
          <li>2バウンドルールを守らず、ノーバウンドで打つ</li>
          <li>キッチンの中で、ノーバウンドで打つ</li>
          <li>自分のコートで、2回バウンドする</li>
          <li>ボールが、体やふくに当たる</li>
          <li>サーブが、ななめ向かいのサービスエリアに入らない</li>
        </ul>
      </section>
    </div>
  )
}

function ScoreDiagram() {
  return (
    <div className="gd-score" role="group" aria-label="得点のコールの例。4、2、1。">
      <div className="gd-score-call" aria-hidden="true">
        <div className="cell"><div className="num">4</div><div className="cap">サーブ側の<br />点数</div></div>
        <div className="sep">−</div>
        <div className="cell"><div className="num">2</div><div className="cap">レシーブ側の<br />点数</div></div>
        <div className="sep">−</div>
        <div className="cell"><div className="num">1</div><div className="cap">サーバーは<br />1人目か2人目か</div></div>
      </div>
      <p className="gd-score-note">サーブの前に、サーバーが「<b style={{ whiteSpace: 'nowrap' }}>よんー、にー、いち</b>」のように、大きな声で言います。これが「スコアコール」です。</p>
    </div>
  )
}

/* ---------- マナー ---------- */
const MANNERS: { icon: string; title: string; body: string }[] = [
  { icon: '👋', title: 'あいさつ', body: '来たときは「よろしくお願いします」。帰るときは「ありがとうございました」。ゲームの前と後は、相手とペアにもあいさつします（ネット越しにパドルを合わせる「パドルタッチ」もよく行います）。' },
  { icon: '📣', title: '声をかけ合う', body: '「ナイスショット」「ドンマイ」など、ほめる声や励ます声を大切に。ミスをした人を責めないようにします。' },
  { icon: '🗣️', title: 'スコアコール', body: 'サーブの前に、サーバーが点数を声に出して言います。相手にも味方にも、はっきり聞こえるようにします。' },
  { icon: '⚠️', title: 'ボールが転がってきたら', body: 'ほかのコートからボールが入ってきたら「ボール！」と声をかけて、いったんプレーを止めます。ボールは拾って、ていねいに返します。足もとに転がってきたボールを踏むと、転んでケガをするので気をつけましょう。' },
  { icon: '🔍', title: 'インかアウトか迷ったら', body: '自分の側に落ちたボールは、自分たちで判定します。迷ったときは「イン」にして、相手に有利にします。' },
  { icon: '🙅', title: '人に向けて強く打たない', body: 'ネットの近くで、相手の顔や体をねらって強く打つのはやめましょう。当たってしまったら、すぐに「ごめんなさい」と声をかけます。' },
  { icon: '🌱', title: '初心者にやさしく', body: '上手な人も、はじめての人も、一緒に楽しみます。アドバイスは、相手がほしがったときに、やさしく伝えます。' },
  { icon: '⏰', title: '時間とあと片づけ', body: '開始時刻に間に合うように集まります。ネットやボールなどの準備と片づけは、みんなで協力します。会場のきまりも守りましょう。' },
  { icon: '💧', title: '体調に気をつける', body: 'こまめに水分をとります。具合が悪くなったら、むりをせず、すぐに休んでスタッフに伝えます。' },
]

function MannerPanel() {
  return (
    <div className="sp-stack">
      <h1 className="sp-h2">参加するときのマナー</h1>
      <p className="sp-muted" style={{ marginTop: -6 }}>みんなが気持ちよく遊ぶための、約束ごとです。</p>
      {MANNERS.map(m => (
        <section key={m.title} className="sp-card sp-manner">
          <span className="ico" aria-hidden="true">{m.icon}</span>
          <div>
            <h2 className="sp-h3" style={{ marginBottom: 4 }}>{m.title}</h2>
            <p>{m.body}</p>
          </div>
        </section>
      ))}
    </div>
  )
}

/* ---------- 注意事項 ---------- */
function NoticePanel() {
  return (
    <div className="sp-stack">
      <h1 className="sp-h2">ご参加にあたっての注意事項</h1>
      <p className="sp-muted" style={{ marginTop: -6 }}>申し込みの前に、かならずお読みください。</p>
      {NOTICE_BLOCKS.map(b => (
        <section key={b.id} className={`sp-card sp-notice-card ${b.id}`} id={`notice-${b.id}`}>
          <h2 className="sp-h3"><span aria-hidden="true">{b.icon} </span>{b.title}</h2>
          <ul className="sp-bullets">
            {b.points.map(p => <li key={p}>{p}</li>)}
          </ul>
        </section>
      ))}
    </div>
  )
}

function Alert({ children }: { children: React.ReactNode }) {
  return <div className="sp-alert info">{children}</div>
}
