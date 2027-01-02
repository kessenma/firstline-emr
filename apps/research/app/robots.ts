import type { MetadataRoute } from 'next';
import { RESEARCH_URL } from '@/lib/links';

export const dynamic = 'force-static';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/' },
    sitemap: `${RESEARCH_URL}/sitemap.xml`,
  };
}
