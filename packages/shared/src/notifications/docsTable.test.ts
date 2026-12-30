// packages/shared/src/notifications/docsTable.test.ts
// The developer page's kind table is the catalog's: run
// `pnpm --filter @firstline/shared docs:notices` when this fails.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NOTICE_KIND_IDS } from './catalog';
import { DOCS_PAGE, TABLE_END, TABLE_START, noticeKindsTable, withCurrentTable } from './docsTable';

const page = readFileSync(join(import.meta.dir, '..', '..', '..', '..', DOCS_PAGE), 'utf8');

describe('the developer page lists every notice kind', () => {
  test('its table is the one the catalog makes (pnpm --filter @firstline/shared docs:notices)', () => {
    expect(page).toContain(TABLE_START);
    expect(page).toContain(TABLE_END);
    expect(withCurrentTable(page) === page).toBe(true);
  });

  test('one row per kind', () => {
    const rows = noticeKindsTable().split('\n').slice(2);
    expect(rows.length).toBe(NOTICE_KIND_IDS.length);
    for (const id of NOTICE_KIND_IDS) expect(rows.some((r) => r.startsWith(`| \`${id}\` |`))).toBe(true);
  });

  test('a changed catalog makes a different page', () => {
    const stale = page.replace(/\| `admin\.new_signup` \|[^\n]*/, '| `admin.new_signup` | old row |');
    expect(stale).not.toBe(page);
    expect(withCurrentTable(stale)).toBe(page);
  });
});
