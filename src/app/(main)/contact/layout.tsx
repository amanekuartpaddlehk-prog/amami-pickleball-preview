import type { Metadata } from 'next'

// お問い合わせは外部ページ（achieve8.jp）へ移動するだけのページ。検索結果には出さない。
export const metadata: Metadata = {
  title: 'お問い合わせ | あまねくアートパドル協会',
  description: 'あまねくアートパドル協会へのお問い合わせ・体験のお申し込みはこちら。',
  robots: { index: false, follow: true },
}

export default function ContactLayout({ children }: { children: React.ReactNode }) {
  return children
}
