import type { Metadata } from 'next'
import Script from 'next/script'
import { LanguageProvider } from '@/context/LanguageContext'

export const metadata: Metadata = {
  metadataBase: new URL('https://artpaddle.achieve8.jp'),
  title: 'あまねくアートパドル協会',
  description: '一般社団法人アチーブエイト / あまねくアートパドル協会の公式サイト',
  // シェアしたときの画像は、このフォルダの opengraph-image.jpg / twitter-image.jpg が自動で使われる
  openGraph: {
    type: 'website',
    siteName: 'あまねくアートパドル協会',
    locale: 'ja_JP',
    title: 'あまねくアートパドル協会 | 奄美大島でアートパドルを楽しもう',
    description: 'アートとスポーツで、島から世界へ。奄美大島を拠点に、年齢・体力を問わず楽しめるアートパドル（ピックルボール）の普及活動をしています。',
  },
  twitter: { card: 'summary_large_image' },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;700;900&family=Noto+Serif+JP:wght@400;700&family=Noto+Sans+JP:wght@400;500;700&display=swap"
          rel="stylesheet"
        />
        <link rel="icon" href="/assets/images/logo.jpg" type="image/jpeg" />
        <link rel="apple-touch-icon" href="/assets/images/logo.jpg" />
        <link rel="stylesheet" href="/style.css" />
        <link rel="stylesheet" href="/animations.css" />
      </head>
      <body>
        <LanguageProvider>
          {children}
        </LanguageProvider>
        <Script src="/main.js" strategy="afterInteractive" />
      </body>
    </html>
  )
}
