// F9 guard: every synced table has an upload entry, and the sync rules name only declared
// tables. A table added to powerSyncSchema without an entry in uploadRoutes.ts fails here, so
// a phone write can't be skipped silently.
// jest can't load @powersync/react-native (native module), and the repo's jest config doesn't
// transform the ESM-only @powersync/common, so the schema file is built with a small stand-in
// for column/Table/Schema that keeps what this test reads: table names (the record keys, as in
// the real Schema) and the localOnly option.
import * as fs from 'fs';
import * as path from 'path';
import { ANESTHESIA_TABLE_ORDER } from '@firstline/shared/anesthesia';
import { groupChangesByTable, UPLOAD_ROUTES, uploadRouteFor } from '../uploadRoutes';

jest.mock('@powersync/react-native', () => {
  class Table {
    options: { localOnly?: boolean };
    constructor(_columns: Record<string, string>, options: { localOnly?: boolean } = {}) {
      this.options = options;
    }
  }
  class Schema {
    tables: { name: string; localOnly: boolean }[];
    constructor(tables: Record<string, Table>) {
      this.tables = Object.entries(tables).map(([name, t]) => ({
        name,
        localOnly: t.options.localOnly === true,
      }));
    }
  }
  return { column: { text: 'TEXT', integer: 'INTEGER', real: 'REAL' }, Table, Schema };
});
import { powerSyncSchema } from '../../../db/powerSyncSchema';

const SYNC_RULES = path.resolve(__dirname, '../../../../../powersync-server/config/sync-rules.yaml');

/**
 * Schema tables no sync rule fills today (known gap, reported, not a failure). A table that
 * gets a rule can leave this list; a new table without a rule fails until it is added here.
 */
const KNOWN_WITHOUT_SYNC_RULE = ['notification_recipients', 'notifications'];

/**
 * Tables the sync rules already send that this app's schema does not declare yet: the server
 * side of the anesthesia record landed first (docs/features/anesthesia/contract.md, "What the
 * phone changes"). PowerSync keeps rows of an undeclared table aside and no screen reads them.
 * A table the phone declares must leave this list: the test below fails otherwise.
 */
const SYNCED_AHEAD_OF_THE_PHONE: readonly string[] = ANESTHESIA_TABLE_ORDER;

/**
 * Client table names the sync rules' data queries write to: the alias after `AS`, else the
 * source table without its schema (PowerSync's BaseSqlDataQuery.getOutputName). Parameter
 * queries are left out: they choose buckets and fill no table.
 */
function syncRuleClientTables(yaml: string): string[] {
  const entries: string[] = [];
  let section: 'parameters' | 'data' | null = null;
  let current: string[] | null = null;
  const close = () => {
    if (current && section === 'data') entries.push(current.join(' '));
    current = null;
  };
  for (const raw of yaml.split('\n')) {
    const line = raw.replace(/\s+#.*$/, '');
    if (line.trim() === '' || line.trim().startsWith('#')) continue;
    const item = /^\s*-\s+(.*)$/.exec(line);
    const key = /^\s*([A-Za-z_]+):\s*(.*)$/.exec(line);
    if (item) {
      close();
      current = [item[1]];
    } else if (key) {
      close();
      section = key[1] === 'parameters' || key[1] === 'data' ? key[1] : null;
    } else if (current) {
      current.push(line.trim());
    }
  }
  close();

  const names = new Set<string>();
  for (const sql of entries) {
    const m = /\bFROM\s+([\w.]+)(?:\s+AS\s+(\w+))?/i.exec(sql);
    if (!m) throw new Error(`no FROM in sync rule: ${sql.slice(0, 80)}`);
    names.add(m[2] ?? m[1].split('.').pop()!);
  }
  return [...names].sort();
}

const schemaTables = powerSyncSchema.tables;
const syncedTables = schemaTables.filter(t => !t.localOnly).map(t => t.name).sort();
const localOnlyTables = schemaTables.filter(t => t.localOnly).map(t => t.name).sort();

describe('upload registry (F9)', () => {
  it('reads the schema', () => {
    expect(syncedTables.length).toBeGreaterThan(20);
    expect(syncedTables).toContain('patient_list_items');
    expect(localOnlyTables).toContain('patient_drafts');
  });

  it('has an entry for every synced table in powerSyncSchema', () => {
    const missing = syncedTables.filter(t => !uploadRouteFor(t));
    expect(missing).toEqual([]);
  });

  it('names only synced schema tables', () => {
    const extra = Object.keys(UPLOAD_ROUTES).filter(t => !syncedTables.includes(t));
    expect(extra).toEqual([]);
  });

  it('gives a reason for every server-written table', () => {
    for (const [table, route] of Object.entries(UPLOAD_ROUTES)) {
      if (route.kind === 'serverWrittenOnly') {
        expect({ table, reason: route.reason.trim().length > 0 }).toEqual({ table, reason: true });
      }
    }
  });

  it('routes the tables the phone writes', () => {
    expect(uploadRouteFor('patients')).toEqual({ kind: 'route', endpoint: '/patient' });
    expect(uploadRouteFor('users')).toEqual({ kind: 'route', endpoint: '/user' });
    for (const t of [
      'notes',
      'patient_care_team',
      'telegram_link_codes',
      'patient_list_items',
      'patient_encounters',
      'patient_observations',
    ]) {
      expect(uploadRouteFor(t)).toMatchObject({ kind: 'special', handler: t });
    }
    expect(uploadRouteFor('care_team_conflicts')?.kind).toBe('serverWrittenOnly');
    expect(uploadRouteFor('user_profile_update_requests')?.kind).toBe('serverWrittenOnly');
    expect(uploadRouteFor('no_such_table')).toBeUndefined();
  });
});

describe('sync rules vs schema', () => {
  const ruleTables = syncRuleClientTables(fs.readFileSync(SYNC_RULES, 'utf8'));

  it('parses aliases and schema-qualified names', () => {
    expect(
      syncRuleClientTables(
        [
          'bucket_definitions:',
          '  b:',
          '    parameters:',
          '      - SELECT id as user_id FROM users WHERE id = request.user_id()',
          '    data:',
          '      # a comment',
          '      - SELECT *',
          '        FROM powersync_views.care_team_patients AS patients',
          '        WHERE care_team_user_id = bucket.user_id',
          '      - SELECT id FROM notes WHERE x = bucket.user_id',
        ].join('\n'),
      ),
    ).toEqual(['notes', 'patients']);
  });

  it('declares every client table the sync rules fill', () => {
    expect(ruleTables).toContain('patient_list_items');
    // Aliased view queries land in the real tables
    expect(ruleTables).toEqual(expect.arrayContaining(['patients', 'rx_orders', 'care_team_conflicts']));
    expect(ruleTables).not.toContain('care_team_patients');
    const undeclared = ruleTables.filter(
      t => !syncedTables.includes(t) && !SYNCED_AHEAD_OF_THE_PHONE.includes(t),
    );
    expect(undeclared).toEqual([]);
  });

  it('lists the tables synced ahead of the phone only while it does not declare them', () => {
    expect(SYNCED_AHEAD_OF_THE_PHONE.filter(t => !ruleTables.includes(t))).toEqual([]);
    expect(SYNCED_AHEAD_OF_THE_PHONE.filter(t => schemaTables.some(s => s.name === t))).toEqual([]);
  });

  it('reports synced schema tables with no sync rule (known gap)', () => {
    const withoutRule = syncedTables.filter(t => !ruleTables.includes(t));
    if (withoutRule.length > 0) {
      console.info(`Synced tables with no sync rule (known): ${withoutRule.join(', ')}`);
    }
    expect(withoutRule.filter(t => !KNOWN_WITHOUT_SYNC_RULE.includes(t))).toEqual([]);
  });
});

describe('groupChangesByTable', () => {
  const PATIENT = 'p-new';
  const c = (table: string, id: string, op = 'PUT') => ({ table, id, op });

  it('keeps first-seen table order and each table’s own order', () => {
    const grouped = groupChangesByTable([
      c('patients', PATIENT),
      c('patient_list_items', 'i1'),
      c('notes', 'n1'),
      c('patient_list_items', 'i2', 'PATCH'),
    ]);
    expect([...grouped.keys()]).toEqual(['patients', 'patient_list_items', 'notes']);
    expect(grouped.get('patient_list_items')!.map(x => `${x.op}:${x.id}`)).toEqual([
      'PUT:i1',
      'PATCH:i2',
    ]);
  });

  it('puts list items after patients even when an item came first', () => {
    // An item for an existing patient, then a new patient, then an item for the new one.
    const grouped = groupChangesByTable([
      c('patient_list_items', 'i-existing'),
      c('notes', 'n1'),
      c('patients', PATIENT),
      c('patient_list_items', 'i-new'),
    ]);
    expect([...grouped.keys()]).toEqual(['patients', 'notes', 'patient_list_items']);
  });

  it('puts a visit after its patient and its vitals after the visit (P4-E)', () => {
    const grouped = groupChangesByTable([
      c('patient_observations', 'o1'),
      c('patient_encounters', 'v1'),
      c('patients', PATIENT),
      c('patient_observations', 'o2', 'PATCH'),
    ]);
    expect([...grouped.keys()]).toEqual(['patients', 'patient_encounters', 'patient_observations']);
    expect(grouped.get('patient_observations')!.map(x => x.id)).toEqual(['o1', 'o2']);
  });

  it('puts a note after the visit it points at (Q110)', () => {
    // A note saved with a visit made offline: the server links it only if it has the visit.
    const grouped = groupChangesByTable([
      c('notes', 'n1'),
      c('patient_encounters', 'v1'),
      c('patients', PATIENT),
      c('notes', 'n1', 'PATCH'),
    ]);
    expect([...grouped.keys()]).toEqual(['patients', 'patient_encounters', 'notes']);
    expect(grouped.get('notes')!.map(x => x.op)).toEqual(['PUT', 'PATCH']);
  });

  it('leaves other tables in first-seen order', () => {
    const grouped = groupChangesByTable([
      c('patient_care_team', 't1'),
      c('patients', 'p'),
      c('users', 'u'),
    ]);
    expect([...grouped.keys()]).toEqual(['patient_care_team', 'patients', 'users']);
  });
});
