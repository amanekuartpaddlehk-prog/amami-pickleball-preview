import type { Metadata } from 'next'
import './sports.css'

// HPからはリンクせず、URLを知っている人だけが使うページ。検索結果にも出さない。
export const metadata: Metadata = {
  title: '定期スポーツ活動 | あまねくアートパドル協会',
  description: '定期スポーツ活動の参加申し込み',
  robots: { index: false, follow: false, nocache: true },
}

export default function SportsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="sp-root">
      <header className="sp-header">
        <img src="/assets/images/logo.jpg" alt="" width={40} height={40} className="sp-logo" />
        <div className="sp-brand">
          <span className="sp-brand-sub">あまねくアートパドル協会</span>
          <span className="sp-brand-main">定期スポーツ活動</span>
        </div>
        <a className="sp-header-link" href="/sports/guide/">📖 ご案内</a>
      </header>
      {children}
    </div>
  )
}
