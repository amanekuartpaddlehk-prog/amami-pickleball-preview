import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: '協会について | あまねくアートパドル協会',
  description:
    '一般社団法人アチーブエイト / あまねくアートパドル協会のご紹介。「アートとスポーツで、島から世界へ。」奄美大島を拠点に、アートパドル（ピックルボール）の普及と地域コミュニティづくりに取り組んでいます。',
}

export default function AboutLayout({ children }: { children: React.ReactNode }) {
  return children
}
