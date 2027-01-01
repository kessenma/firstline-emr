import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { headingId } from './headings';

// The table of contents of an article: its `##` headings, read from the .mdx file at build time
// (the site is a static export). The h2 component in mdx-components.tsx gives each heading the
// same id from its rendered text (lib/headings.ts).

export type TocItem = { id: string; title: string };

/** Markdown heading text as it renders: no emphasis marks, code ticks or link targets. */
function plain(markdown: string): string {
  return markdown
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`]/g, '')
    .trim();
}

/**
 * The article's h2 headings, and whether the article asks for a contents list (`<Contents />`
 * in its MDX). Articles without it get no list, so older articles stay as they were.
 */
export function tocOf(slug: string): { items: TocItem[]; wanted: boolean } {
  const source = readFileSync(join(process.cwd(), 'content', `${slug}.mdx`), 'utf8');
  const items: TocItem[] = [];
  let inFence = false;
  for (const line of source.split('\n')) {
    if (line.startsWith('```')) inFence = !inFence;
    if (inFence) continue;
    const m = /^## (.+)$/.exec(line);
    if (m) {
      const title = plain(m[1]);
      items.push({ id: headingId(title), title });
    }
  }
  return { items, wanted: /^<Contents\s*\/>/m.test(source) };
}
