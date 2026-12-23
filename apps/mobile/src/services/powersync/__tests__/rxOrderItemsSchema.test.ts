// Q71: rx_order_items syncs to phones read-only. The phone's schema must declare every column
// the sync rule selects (a column missing on either side is dropped silently, chart CLAUDE.md),
// and the sync rule must list every column of the web's table. Read from the files themselves:
// the sync rules, apps/web/db/schema/encounters.ts and powerSyncSchema.ts (with a stand-in for
// the PowerSync classes that keeps the column names).
import * as fs from 'fs';
import * as path from 'path';
import { uploadRouteFor } from '../uploadRoutes';

jest.mock('@powersync/react-native', () => {
  class Table {
    columns: Record<string, string>;
    options: { localOnly?: boolean };
    constructor(columns: Record<string, string>, options: { localOnly?: boolean } = {}) {
      this.columns = columns;
      this.options = options;
    }
  }
  class Schema {
    tables: Record<string, Table>;
    constructor(tables: Record<string, Table>) {
      this.tables = tables;
    }
  }
  return { column: { text: 'TEXT', integer: 'INTEGER', real: 'REAL' }, Table, Schema };
});
import { powerSyncSchema, TABLES } from '../../../db/powerSyncSchema';

const ROOT = path.resolve(__dirname, '../../../../../..');
const SYNC_RULES = fs.readFileSync(path.join(ROOT, 'apps/powersync-server/config/sync-rules.yaml'), 'utf8');
const WEB_SCHEMA = fs.readFileSync(path.join(ROOT, 'apps/web/db/schema/encounters.ts'), 'utf8');

/** Column lists of every sync-rule SELECT that reads FROM `table` (without an alias). */
function syncRuleColumns(table: string): string[][] {
  const out: string[][] = [];
  const re = new RegExp(`-\\s+SELECT\\s+((?:(?!SELECT)[\\s\\S])*?)\\s+FROM\\s+${table}\\b(?!\\s+AS)`, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(SYNC_RULES))) {
    out.push(m[1].split(',').map((c) => c.replace(/#.*$/gm, '').trim()).filter(Boolean));
  }
  return out;
}

/** Column names of a pgTable in the web schema file. */
function webColumns(table: string): string[] {
  const start = WEB_SCHEMA.indexOf(`pgTable(\n  "${table}"`);
  if (start < 0) throw new Error(`no pgTable ${table}`);
  const body = WEB_SCHEMA.slice(start, WEB_SCHEMA.indexOf('\n  (table)', start));
  return [...body.matchAll(/\b(?:uuid|text|varchar|integer|timestamp|numeric|jsonb|boolean)\("([a-z_]+)"/g)].map((x) => x[1]);
}

describe('rx_order_items on the phone (Q71)', () => {
  const phone = (powerSyncSchema as unknown as { tables: Record<string, { columns: Record<string, string>; options: { localOnly?: boolean } }> }).tables
    .rx_order_items;

  it('is a synced table in the phone schema without an id column', () => {
    expect(phone).toBeDefined();
    expect(phone.options.localOnly).not.toBe(true);
    expect(Object.keys(phone.columns)).not.toContain('id');
    expect(TABLES.RX_ORDER_ITEMS).toBe('rx_order_items');
  });

  it('is synced next to rx_orders, every column listed', () => {
    // Twice: `medication_orders` (every order, triage and admins) and `chart` (a doctor's
    // charts), with the same columns.
    const rules = syncRuleColumns('rx_order_items');
    expect(rules).toHaveLength(2);
    expect(rules[1]).toEqual(rules[0]);
    expect(rules[0]).not.toContain('*');
    const web = webColumns('rx_order_items');
    expect(web.length).toBeGreaterThan(10);
    expect([...rules[0]].sort()).toEqual([...web].sort());
    // Each time in the same bucket as an rx_orders query
    let from = 0;
    for (let i = 0; i < 2; i++) {
      const orders = SYNC_RULES.indexOf('FROM rx_orders\n', from);
      const items = SYNC_RULES.indexOf('FROM rx_order_items', orders);
      expect(orders).toBeGreaterThan(-1);
      expect(SYNC_RULES.slice(orders, items)).not.toMatch(/^ {2}[a-z_]+:\s*$/m); // no bucket boundary
      from = items + 1;
    }
  });

  it('declares every synced column on the phone', () => {
    const synced = syncRuleColumns('rx_order_items')[0].filter((c) => c !== 'id');
    expect(Object.keys(phone.columns).sort()).toEqual([...synced].sort());
    expect(phone.columns.position).toBe('INTEGER');
  });

  it('is read-only on the phone', () => {
    expect(uploadRouteFor('rx_order_items')?.kind).toBe('serverWrittenOnly');
  });
});
