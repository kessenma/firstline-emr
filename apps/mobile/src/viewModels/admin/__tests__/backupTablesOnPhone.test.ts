// The phone's backup (useBackupViewModel) reads every table of the backup lists from the local
// database; a table the phone's schema doesn't declare can't be read ("Couldn't read" on the
// Backups screen). P3B (docs/features/admin-api-fixes/README.md) declared the five tables admins'
// phones now receive. jest can't load @powersync/react-native, so the schema is built with a
// stand-in that keeps table names, columns and the localOnly option (as uploadRoutes.test.ts).
import { FULL_MIGRATION_TABLES } from '@firstline/shared/admin';
import { uploadRouteFor } from '../../../services/powersync/uploadRoutes';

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

const tables = powerSyncSchema.tables as unknown as { name: string; localOnly: boolean; columns: string[] }[];
const synced = tables.filter(t => !t.localOnly).map(t => t.name);

const P3B_TABLES = [
  'legal_documents',
  'legal_document_versions',
  'user_agreements',
  'patient_consents',
  'mission_requests',
];

/** Backup tables the phone doesn't declare yet: no admin's phone receives them (see report). */
const NOT_DECLARED = ['organization_profile'];

describe('backup tables on an admin phone', () => {
  it('declares every table of the backup lists but the named ones', () => {
    const missing = FULL_MIGRATION_TABLES.filter(t => !synced.includes(t));
    expect(missing.sort()).toEqual([...NOT_DECLARED].sort());
  });

  it('declares the P3B tables as synced, read-only tables', () => {
    for (const table of P3B_TABLES) {
      expect(synced).toContain(table);
      expect({ table, kind: uploadRouteFor(table)?.kind }).toEqual({ table, kind: 'serverWrittenOnly' });
    }
  });

  it('declares no id column (PowerSync adds it) and leaves out the intake link token', () => {
    for (const table of P3B_TABLES) {
      const columns = tables.find(t => t.name === table)!.columns;
      expect({ table, id: columns.includes('id') }).toEqual({ table, id: false });
    }
    expect(tables.find(t => t.name === 'patient_consents')!.columns).not.toContain('intake_token_id');
  });
});
