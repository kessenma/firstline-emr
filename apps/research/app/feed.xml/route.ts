import { newestFirst } from '@/content/articles';
import { rssDate } from '@/lib/dates';
import { RESEARCH_URL } from '@/lib/links';

// RSS 2.0 feed, written once at build time to out/feed.xml.
export const dynamic = 'force-static';

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function GET() {
  const items = newestFirst()
    .map((a) => {
      const url = `${RESEARCH_URL}/${a.slug}/`;
      return [
        '    <item>',
        `      <title>${escape(a.title)}</title>`,
        `      <link>${url}</link>`,
        `      <guid isPermaLink="true">${url}</guid>`,
        `      <description>${escape(a.standfirst)}</description>`,
        `      <pubDate>${rssDate(a.updated)}</pubDate>`,
        `      <dc:creator>${escape(a.author)}</dc:creator>`,
        '    </item>',
      ].join('\n');
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>Firstline Research</title>
    <link>${RESEARCH_URL}/</link>
    <atom:link href="${RESEARCH_URL}/feed.xml" rel="self" type="application/rss+xml" />
    <description>Notes from building Firstline, an open-source EMR.</description>
    <language>en</language>
${items}
  </channel>
</rss>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
}
