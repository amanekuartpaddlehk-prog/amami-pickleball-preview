import type { MetadataRoute } from 'next'
import { getAllEvents } from '@/lib/microcms'

export const dynamic = 'force-static'

const SITE = 'https://artpaddle.achieve8.jp'

// 検索エンジン向けのページ一覧（sitemap.xml）。イベントの個別ページは microCMS から取得する。
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages = ['/', '/about-pickleball/', '/about/', '/events/']
  const events = await getAllEvents(100)
  return [
    ...pages.map(p => ({ url: `${SITE}${p}`, lastModified: new Date() })),
    ...events.map(e => ({ url: `${SITE}/events/${e.id}/`, lastModified: new Date(e.publishedAt) })),
  ]
}
