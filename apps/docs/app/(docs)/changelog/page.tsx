import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import Link from 'next/link';
import type { Metadata } from 'next';
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from 'fumadocs-ui/layouts/docs/page';
import { source } from '@/lib/source';

/**
 * Every page's history in one list, newest first: how Firstline has grown.
 * Not in the sidebar. Reads content/history/**.md at build time (lines "- YYYY-MM-DD: text").
 */
export const metadata: Metadata = {
  title: 'Changelog',
  description: 'Big changes across Firstline, newest first, collected from each page’s history.',
  robots: { index: false },
};

type Line = { date: string; text: string; pageUrl: string; pageTitle: string };

const HISTORY_LINE = /^- (\d{4}-\d{2}-\d{2}): (.+)$/;

function readHistory(): Line[] {
  const dir = path.join(process.cwd(), 'content/history');
  const lines: Line[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name.endsWith('.md')) {
        const slugs = path
          .relative(dir, full)
          .replace(/\.md$/, '')
          .split(path.sep)
          .filter((s) => s !== 'index');
        const page = source.getPage(slugs);
        if (!page) continue;
        for (const raw of readFileSync(full, 'utf8').split('\n')) {
          const m = HISTORY_LINE.exec(raw.trim());
          if (m) lines.push({ date: m[1], text: m[2], pageUrl: page.url, pageTitle: page.data.title });
        }
      }
    }
  };
  try {
    walk(dir);
  } catch {
    return [];
  }
  return lines.sort((a, b) => b.date.localeCompare(a.date) || a.pageTitle.localeCompare(b.pageTitle));
}

/** Inline Markdown in a history line: `code`, **bold** and (abc1234) commit hashes. */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\([0-9a-f]{7,12}\)$)/);
  return (
    <>
      {parts.map((p, i) => {
        if (p.startsWith('`') && p.endsWith('`')) return <code key={i}>{p.slice(1, -1)}</code>;
        if (p.startsWith('**') && p.endsWith('**')) return <strong key={i}>{p.slice(2, -2)}</strong>;
        const hash = /^\(([0-9a-f]{7,12})\)$/.exec(p);
        if (hash)
          return (
            <a key={i} href={`https://github.com/kessenma/firstline-emr/commit/${hash[1]}`} className="font-mono text-xs">
              ({hash[1]})
            </a>
          );
        return p;
      })}
    </>
  );
}

export default function ChangelogPage() {
  const lines = readHistory();
  const byMonth = new Map<string, Line[]>();
  for (const l of lines) {
    const month = l.date.slice(0, 7);
    byMonth.set(month, [...(byMonth.get(month) ?? []), l]);
  }
  const monthName = (ym: string) =>
    new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  return (
    <DocsPage toc={[]} full={false}>
      <DocsTitle>Changelog</DocsTitle>
      <DocsDescription className="mb-0">
        Big changes across Firstline, newest first, collected from each page’s history. {lines.length} entries.
      </DocsDescription>
      <DocsBody>
        {[...byMonth].map(([month, items]) => (
          <section key={month}>
            <h2>{monthName(month)}</h2>
            <ul>
              {items.map((l, i) => (
                <li key={i}>
                  <span className="text-fd-muted-foreground">{l.date.slice(8)}</span>{' '}
                  <Link href={`${l.pageUrl.replace(/\/$/, '')}/history/`}>{l.pageTitle}</Link>: <Inline text={l.text} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </DocsBody>
    </DocsPage>
  );
}
