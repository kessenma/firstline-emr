// packages/shared/scripts/notice-kinds-doc.ts
// Writes the kind table of the developer page from the notice catalog:
//   pnpm --filter @firstline/shared docs:notices
// src/notifications/docsTable.test.ts fails until the page holds the table this writes.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DOCS_PAGE, withCurrentTable } from '../src/notifications/docsTable';

const file = join(import.meta.dir, '..', '..', '..', DOCS_PAGE);
const before = readFileSync(file, 'utf8');
const after = withCurrentTable(before);
if (after === before) {
  console.log(`${DOCS_PAGE}: the kind table is current.`);
} else {
  writeFileSync(file, after);
  console.log(`${DOCS_PAGE}: kind table written.`);
}
