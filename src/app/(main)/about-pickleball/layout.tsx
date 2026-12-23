import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'ピックルボールとは | あまねくアートパドル協会',
  description:
    'ピックルボールは、テニス・卓球・バドミントンを組み合わせた新感覚のラケットスポーツ。小さなコートでルールも覚えやすく、年齢や体力を問わず楽しめます。6つの特長と、奄美大島での体験のご案内。',
}

export default function AboutPickleballLayout({ children }: { children: React.ReactNode }) {
  return children
}
