import type { Metadata } from 'next'
import GuideClient from './GuideClient'

export const metadata: Metadata = {
  title: 'ご案内（ルール・マナー・注意事項） | あまねくアートパドル協会',
  description: 'ピックルボールとは、ルール、参加するときのマナー、注意事項',
  robots: { index: false, follow: false, nocache: true },
}

export default function GuidePage() {
  return <GuideClient />
}
