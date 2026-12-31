// packages/shared/src/notifications/docsTable.ts
// The kind table of the developer page (apps/docs/content/docs/developers/notifications.mdx),
// made from the catalog. scripts/notice-kinds-doc.ts writes it between the page's markers;
// docsTable.test.ts fails when the page holds an older table. Not exported from the index:
// only the script and the test read it.
import { NOTICE_KIND_IDS, noticeKind } from './catalog';

export const DOCS_PAGE = 'apps/docs/content/docs/developers/notifications.mdx';
export const TABLE_START = '{/* notice-kinds:start (generated from packages/shared/src/notifications/catalog.ts by `pnpm --filter @firstline/shared docs:notices`; do not edit by hand) */}';
export const TABLE_END = '{/* notice-kinds:end */}';

const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
const code = (s: string | null | undefined) => (s ? `\`${cell(s)}\`` : '—');

const STORE_WORDS = { notifications: 'row', admin_notifications: 'announcement', push_only: 'no row' } as const;

/** The table, as Markdown lines (header first). */
export function noticeKindsTable(): string {
  const lines = [
    '| Kind | Sent when | Stored | Push `data.type` | Who gets it | A tap opens | Link (sample) | Module |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const id of NOTICE_KIND_IDS) {
    const k = noticeKind(id);
    const stored = k.store === 'notifications' ? code(k.rowType) : STORE_WORDS[k.store];
    const opens = k.opensForAdmins ? `${code(k.opens)} (admins: ${code(k.opensForAdmins)})` : code(k.opens);
    const link = k.link ? code(k.link(k.sample.params)) : '—';
    lines.push(`| ${code(id)} | ${cell(k.about)} | ${stored} | ${code(k.pushDataType)} | ${cell(k.recipients)} | ${opens} | ${link} | ${code(k.module)} |`);
  }
  return lines.join('\n');
}

/** The page with its table region replaced by the current table. Throws without the markers. */
export function withCurrentTable(page: string): string {
  const start = page.indexOf(TABLE_START);
  const end = page.indexOf(TABLE_END);
  if (start < 0 || end < start) throw new Error(`${DOCS_PAGE}: the notice-kinds markers are missing`);
  return `${page.slice(0, start + TABLE_START.length)}\n\n${noticeKindsTable()}\n\n${page.slice(end)}`;
}
