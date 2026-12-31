import type { MetadataRoute } from 'next';
import { articles } from '@/content/articles';
import { isoDate } from '@/lib/dates';
import { RESEARCH_URL } from '@/lib/links';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  const newest = articles.map((a) => a.updated).sort().at(-1);
  return [
    { url: `${RESEARCH_URL}/`, lastModified: newest ? isoDate(newest) : undefined },
    ...articles.map((a) => ({ url: `${RESEARCH_URL}/${a.slug}/`, lastModified: isoDate(a.updated) })),
  ];
}
