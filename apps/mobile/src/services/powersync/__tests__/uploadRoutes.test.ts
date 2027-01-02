// F9 guard: every synced table has an upload entry, and the sync rules name only declared
// tables. A table added to powerSyncSchema without an entry in uploadRoutes.ts fails here, so
// a phone write can't be skipped silently.
// jest can't load @powersync/react-native (native module), and the repo's jest config doesn't
// transform the ESM-only @powersync/common, so the schema file is built with a small stand-in
// for column/Table/Schema that keeps what this test reads: table names (the record keys, as in
// the real Schema) and the localOnly option.
import * as fs from 'fs';
import * as path from 'path';
import { groupChangesByTable, UPLOAD_ROUTES, uploadRouteFor } from '../uploadRoutes';

jest.mock('@powersync/react-native', () => {
  class Table {
    options: { localOnly?: boolean };
    columnNames: string[];
    constructor(columns: Record<string, string>, options: { localOnly?: boolean } = {}) {
      this.options = options;
      this.columnNames = Object.keys(columns);
    }
  }
  class Schema {
    tables: { name: string; localOnly: boolean; columns: string[] }[];
    constructor(tables: Record<string, Table>) {
      this.tables = Object.entries(tables).map(([name, t]) => ({
        name,
        localOnly: t.options.localOnly === true,
        columns: t.columnNames,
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
 * Client table names the sync rules' data queries write to: the alias after `AS`, else the
 * source table without its schema (PowerSync's BaseSqlDataQuery.getOutputName). Parameter
 * queries are left out: they choose buckets and fill no table.
 */
function syncRuleClientTables(yaml: string): string[] {
  const names = new Set<string>();
  for (const { table } of syncRuleDataQueries(yaml)) names.add(table);
  return [...names].sort();
}

/**
 * Every data query: its bucket, the client table it fills and its column list ('*' for
 * SELECT *), lower-cased and sorted.
 */
function syncRuleDataQueries(yaml: string): { bucket: string; table: string; columns: string[] }[] {
  const entries: { bucket: string; sql: string }[] = [];
  let bucket = '';
  let section: 'parameters' | 'data' | null = null;
  let current: string[] | null = null;
  const close = () => {
    if (current && section === 'data') entries.push({ bucket, sql: current.join(' ') });
    current = null;
  };
  for (const raw of yaml.split('\n')) {
    const line = raw.replace(/\s+#.*$/, '');
    if (line.trim() === '' || line.trim().startsWith('#')) continue;
    const item = /^\s*-\s+(.*)$/.exec(line);
    const key = /^(\s*)([A-Za-z_]+):\s*(.*)$/.exec(line);
    if (item) {
      close();
      current = [item[1]];
    } else if (key) {
      close();
      if (key[1].length === 2) bucket = key[2];
      section = key[2] === 'parameters' || key[2] === 'data' ? key[2] : null;
    } else if (current) {
      current.push(line.trim());
    }
  }
  close();

  return entries.map(({ bucket: b, sql }) => {
    const m = /\bFROM\s+([\w.]+)(?:\s+AS\s+(\w+))?/i.exec(sql);
    if (!m) throw new Error(`no FROM in sync rule: ${sql.slice(0, 80)}`);
    const select = /^\s*SELECT\s+([\s\S]*?)\s+FROM\s/i.exec(sql);
    // Split on commas outside parentheses; an expression `… AS name` counts as `name`.
    const parts: string[] = [];
    let depth = 0;
    let cur = '';
    for (const ch of select?.[1] ?? '') {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) {
        parts.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    parts.push(cur);
    const columns = parts
      .map(c => c.trim().toLowerCase())
      .map(c => /\sas\s+(\w+)$/.exec(c)?.[1] ?? c)
      .filter(Boolean)
      .sort();
    return { bucket: b, table: m[2] ?? m[1].split('.').pop()!, columns };
  });
}

const schemaTables = powerSyncSchema.tables;
const syncedTables = schemaTables.filter(t => !t.localOnly).map(t => t.name).sort();
const localOnlyTables = schemaTables.filter(t => t.localOnly).map(t => t.name).sort();
/** Column names of a schema table (the stand-in above keeps them as strings). */
const declaredColumns = (table: string): string[] =>
  ((schemaTables.find(t => t.name === table) as unknown as { columns?: string[] })?.columns ?? []);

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
    const undeclared = ruleTables.filter(t => !syncedTables.includes(t));
    expect(undeclared).toEqual([]);
  });

  it('declares the twelve tables of the anesthesia record, each with an upload entry', () => {
    const anesthesia = [
      'surgical_cases', 'case_staff', 'case_events', 'case_doses', 'case_fluids', 'case_readings',
      'case_checklist', 'case_controlled_drugs', 'anesthesia_assessments', 'case_templates',
      'drug_list', 'la_limit_tables',
    ];
    for (const table of anesthesia) {
      expect(syncedTables).toContain(table);
      expect(ruleTables).toContain(table);
      expect(uploadRouteFor(table)).toBeDefined();
    }
    // The phone writes the case and its entries; the organization's lists are the server's.
    for (const table of anesthesia.slice(0, 9)) {
      expect(uploadRouteFor(table)).toMatchObject({ kind: 'special', handler: 'anesthesia' });
    }
    for (const table of anesthesia.slice(9)) {
      expect(uploadRouteFor(table)).toMatchObject({ kind: 'serverWrittenOnly' });
    }
    // The held refusals never leave the phone, and no prototype table is left.
    expect(schemaTables.find(s => s.name === 'anesthesia_unsent')).toMatchObject({ localOnly: true });
    expect(schemaTables.filter(s => s.name.startsWith('proto_'))).toEqual([]);
  });

  it("declares the five tables of anesthesia round 2: the two entry tables upload like the record, the drugs sheet through its own handler, the other two never", () => {
    const entries = ['case_infusion_steps', 'case_handoffs'];
    const readOnly = ['anesthesia_requests', 'mission_anesthesia_settings'];
    const sheet = 'mission_drug_sheet_rows';
    for (const table of [...entries, ...readOnly, sheet]) {
      expect(syncedTables).toContain(table);
      expect(ruleTables).toContain(table);
    }
    // A drip's steps and the handoff are charted on the phone: they go through the record's own
    // uploader (anesthesiaUpload.ts), which keeps a refusal and never deletes.
    for (const table of entries) {
      expect(uploadRouteFor(table)).toMatchObject({ kind: 'special', handler: 'anesthesia' });
    }
    // A request and the mission's settings change through their routes, online.
    for (const table of readOnly) {
      expect(uploadRouteFor(table)).toMatchObject({ kind: 'serverWrittenOnly' });
    }
    // The drugs sheet (drugs-on-a-mission, DR3): a keeper changes a row offline, and it goes to
    // the sheet's own route part by part (drugSheetUpload.ts). Never through the record's
    // uploader, and the two tables the phone keeps beside it are local only.
    expect(uploadRouteFor(sheet)).toEqual({ kind: 'special', handler: 'mission_drug_sheet_rows' });
    for (const table of ['drug_sheet_typed', 'drug_sheet_said']) {
      expect(schemaTables.find(s => s.name === table)).toMatchObject({ localOnly: true });
      expect(ruleTables).not.toContain(table);
      expect(uploadRouteFor(table)).toBeUndefined();
    }
    // The histories stay on the server: no rule fills them and the phone declares none.
    for (const table of ['anesthesia_request_events', 'anesthesia_list_changes', 'mission_drug_sheet_changes']) {
      expect(ruleTables).not.toContain(table);
      expect(schemaTables.map(s => s.name)).not.toContain(table);
    }
    // The new columns on tables that were there.
    expect(declaredColumns('surgical_cases')).toEqual(expect.arrayContaining(['kind', 'short_kind']));
    expect(declaredColumns('patient_media')).toContain('case_id');
  });

  it('reports synced schema tables with no sync rule (known gap)', () => {
    const withoutRule = syncedTables.filter(t => !ruleTables.includes(t));
    if (withoutRule.length > 0) {
      console.info(`Synced tables with no sync rule (known): ${withoutRule.join(', ')}`);
    }
    expect(withoutRule.filter(t => !KNOWN_WITHOUT_SYNC_RULE.includes(t))).toEqual([]);
  });
});

describe('sync rules: columns (DB-3, DB-9)', () => {
  const queries = syncRuleDataQueries(fs.readFileSync(SYNC_RULES, 'utf8'));

  it('reads the buckets and their column lists', () => {
    const userData = queries.find(q => q.bucket === 'user_data' && q.table === 'users');
    expect(userData?.columns).toContain('approval_date');
    expect(new Set(queries.map(q => q.bucket))).toEqual(
      new Set(['user_data', 'user_care_team', 'global', 'reference_data', 'medication_orders',
        'user_internal_messaging', 'user_telegram_messaging', 'staff_directory', 'chart_media',
        'clinical_lists', 'anesthesia_record', 'org_reference', 'chart',
        // My cases (docs/features/my-cases/contract.md, Sync).
        'case_list', 'case_drafts', 'case_drafts_admin',
        // Round 2: a mission's list to its members, planners and leads; every mission to admins.
        'case_list_mission', 'case_list_admin',
        // Anesthesia round 2 (docs/features/anesthesia/round-2/contract.md, Sync): a mission's
        // requests for anesthesia and its drugs sheet, to its current members and to admins.
        'anesthesia_mission', 'anesthesia_mission_admin',
        // Demo servers only: a visitor's own space (docs/features/demo-per-visitor.md).
        'demo_case_list', 'demo_space', 'demo_space_admin', 'demo_admin', 'demo_org']),
    );
    expect(queries.some(q => q.bucket === 'reference_data' && q.table === 'notes')).toBe(true);
  });

  // A row several buckets send is not merged on the phone: the copy with the newest
  // operation wins whole, so a bucket with fewer columns blanks the others' columns.
  it('sends the same columns for a table in every bucket that sends it', () => {
    const byTable = new Map<string, Map<string, string>>();
    for (const q of queries) {
      const lists = byTable.get(q.table) ?? new Map<string, string>();
      lists.set(q.bucket, q.columns.join(','));
      byTable.set(q.table, lists);
    }
    const differing: Record<string, Record<string, string>> = {};
    for (const [table, lists] of byTable) {
      if (new Set(lists.values()).size > 1) differing[table] = Object.fromEntries(lists);
    }
    expect(differing).toEqual({});
  });

  it('every listed column is one the phone declares', () => {
    const missing: string[] = [];
    for (const q of queries) {
      if (q.columns.includes('*')) continue;
      const declared = declaredColumns(q.table);
      for (const c of q.columns) {
        if (c !== 'id' && !declared.includes(c)) missing.push(`${q.bucket}.${q.table}.${c}`);
      }
    }
    expect(missing).toEqual([]);
  });

  // DB-8: a phone column no rule sends is always empty; code reading it reads nothing.
  it('the phone declares no users / patients column the rules do not send', () => {
    for (const table of ['users', 'patients', 'patient_media']) {
      const sent = new Set(queries.filter(q => q.table === table).flatMap(q => q.columns));
      expect(declaredColumns(table).filter(c => !sent.has(c))).toEqual([]);
    }
  });

  it('sends patients by name, without the Telegram access hash or the old history columns', () => {
    const patientQueries = queries.filter(q => q.table === 'patients');
    expect(patientQueries.length).toBeGreaterThan(0);
    for (const q of patientQueries) {
      expect(q.columns).not.toContain('*');
      for (const c of ['telegram_access_hash', 'pmhx', 'pshx', 'famhx', 'allergies', 'current_meds', 'prev_meds']) {
        expect(q.columns).not.toContain(c);
      }
    }
    const declared = declaredColumns('patients');
    expect(declared).not.toContain('telegram_access_hash');
  });

  it('sends chart photos with the chart: every chart for triage and admins, a doctor per chart', () => {
    expect(queries.filter(q => q.table === 'patient_media').map(q => q.bucket)).toEqual(['chart_media', 'chart']);
  });

  it('sends the patient list (list columns and has_telegram) to every approved account', () => {
    const list = queries.filter(q => q.table === 'patient_list');
    // org_reference on every server; demo_space carries a demo visitor's own list instead.
    expect(list.map(q => q.bucket)).toEqual(['org_reference', 'demo_space']);
    for (const q of list) {
      expect(q.columns).toContain('has_telegram');
      expect([...q.columns].sort()).toEqual([...declaredColumns('patient_list')].sort());
      for (const c of ['email', 'phone', 'telegram_chat_id', 'diagnosis', 'dob']) {
        expect(q.columns).not.toContain(c);
      }
    }
  });

  it('routes list-row edits like a patient update', () => {
    expect(uploadRouteFor('patient_list')).toEqual({ kind: 'route', endpoint: '/patient' });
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
