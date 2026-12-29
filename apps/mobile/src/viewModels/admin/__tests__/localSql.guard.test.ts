// Guard: every local SQL statement of the phone's admin screens compiles against the client
// schema (src/db/powerSyncSchema.ts and the schemas it spreads in), so a query that names a
// table or column the phone doesn't have fails here instead of on an admin's phone.
//
// Method (firstline-mobile-verify, references/local-sql-audit.md): the schema is loaded with a
// stand-in for @powersync/react-native, each table is created in Node's own SQLite with its
// columns, and each statement is prepared there. Preparing compiles without running: an
// unknown table or column fails exactly as it would on the phone. The statements are read from
// the source with the TypeScript parser (src/testing/specialtySqlScan.ts `sqlTextsIn`): string
// literals and template strings that start a statement, with `${TABLES.X}` and the calls to the
// SQL helper modules filled in.
//
// What it cannot see: SQL built from variables at run time (useBackupViewModel counts and reads
// each table of a list by name; a table it can't read shows an error on the screen). It checks
// the client schema, not the sync rules: a column the schema has but no rule sends is always
// NULL (see the audit reference for that check).
import fs from 'fs';
import path from 'path';

jest.mock('@powersync/react-native', () => {
  class Table {
    columns: Record<string, string>;
    options: Record<string, unknown>;
    constructor(columns: Record<string, string>, options: Record<string, unknown> = {}) {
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
  return { Table, Schema, column: { text: 'TEXT', integer: 'INTEGER', real: 'REAL' } };
});

import { powerSyncSchema, TABLES } from '../../../db/powerSyncSchema';
import * as accountTypeSql from '../../../db/accountTypeSql';
import * as specialtySql from '../../../db/specialtySql';
import { sqlTextsIn } from '../../../testing/specialtySqlScan';

type Row = Record<string, unknown>;
interface Db {
  exec(sql: string): void;
  prepare(sql: string): { all(...params: unknown[]): Row[] };
}

const SRC = path.join(__dirname, '../../..');
/** The admin screens: view models, their sections, and the admin helpers they read SQL from. */
const DIRS = ['viewModels/admin', 'components/admin', 'utils/admin'];

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== '__tests__') out.push(...sourceFiles(full));
    } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function clientDatabase(): Db {
  const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (file: string) => Db };
  const db = new DatabaseSync(':memory:');
  const tables = (powerSyncSchema as unknown as { tables: Record<string, { columns: Record<string, string> }> })
    .tables;
  for (const [name, table] of Object.entries(tables)) {
    const columns = Object.keys(table.columns).filter((c) => c !== 'id');
    db.exec(`CREATE TABLE "${name}" (id TEXT PRIMARY KEY${columns.map((c) => `, "${c}"`).join('')})`);
  }
  return db;
}

const TABLE_NAMES = TABLES as unknown as Record<string, string>;
const FUNCTIONS = { ...accountTypeSql, ...specialtySql };

/**
 * Pieces of SQL a screen builds at run time, written as the text they become, so the statement
 * around them can be checked. Each is an exact piece of source; add one only with its reason.
 */
const RUN_TIME_PIECES: ReadonlyArray<{ file: string; piece: string; becomes: string; why: string }> = [
  {
    file: 'components/admin/sections/userFeedback/UserFeedbackView.tsx',
    piece: "${feedbackUserIds.map(() => '?').join(',')}",
    becomes: '?',
    why: 'one placeholder per user id of the listed feedback',
  },
];

/**
 * The source with `${NAME}` filled in for each constant of the file that is a plain template
 * or string (no `${}` of its own): `const WHERE_CLAUSE = \`...\``.
 */
function withConstantsFilled(file: string, source: string): string {
  let out = source;
  const relative = path.relative(SRC, file);
  for (const r of RUN_TIME_PIECES) {
    if (r.file === relative) out = out.split(r.piece).join(r.becomes);
  }
  const constants = /\bconst ([A-Z][A-Z0-9_]*) = (?:`([^`$]*)`|'([^'\n]*)');/g;
  for (let m = constants.exec(source); m; m = constants.exec(source)) {
    out = out.split('${' + m[1] + '}').join(m[2] ?? m[3]);
  }
  return out;
}

interface Statement {
  file: string;
  sql: string;
}

function statements(): Statement[] {
  const out: Statement[] = [];
  for (const dir of DIRS) {
    for (const file of sourceFiles(path.join(SRC, dir))) {
      const source = withConstantsFilled(file, fs.readFileSync(file, 'utf8'));
      for (const text of sqlTextsIn(file, source, FUNCTIONS)) {
        // A lone keyword is an HTTP method ('DELETE'), not a statement.
        if (!/\s/.test(text)) continue;
        const sql = text.replace(/\$\{TABLES\.([A-Z_0-9]+)\}/g, (whole, key: string) => TABLE_NAMES[key] ?? whole);
        out.push({ file: path.relative(SRC, file), sql });
      }
    }
  }
  return out;
}

/** Why the phone's SQLite would refuse this statement, or null. */
function compileProblem(db: Db, sql: string): string | null {
  if (sql.includes('${')) return 'part of it is built at run time and cannot be checked here';
  // A double-quoted "" is an identifier to SQLite; it reads as text only through a fallback
  // that op-sqlite's performance mode turns off. Text goes in single quotes.
  if (sql.includes('"')) return 'double quotes: write text in single quotes';
  try {
    db.prepare(sql);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

describe('local SQL of the admin screens', () => {
  const db = clientDatabase();
  const found = statements();

  it('finds the statements (sanity)', () => {
    expect(found.length).toBeGreaterThan(15);
    expect(found.some((s) => /FROM med_orders\b/.test(s.sql))).toBe(true);
    expect(found.some((s) => /'newSignups'/.test(s.sql))).toBe(true);
    // Every run-time piece is still where it is listed.
    for (const r of RUN_TIME_PIECES) {
      expect([r.file, fs.readFileSync(path.join(SRC, r.file), 'utf8').includes(r.piece)]).toEqual([r.file, true]);
    }
  });

  it('every statement compiles against the client schema', () => {
    const problems = found
      .map((s) => ({ ...s, problem: compileProblem(db, s.sql) }))
      .filter((s) => s.problem !== null)
      .map((s) => `${s.file}: ${s.problem}\n  ${s.sql}`);
    expect(problems).toEqual([]);
  });

  it('catches the old Medical Orders query (a table the phone does not have)', () => {
    const old = `SELECT mo.*, p.first_name || ' ' || p.last_name as patient_name,
        u.first_name || ' ' || u.last_name as doctor_name
      FROM medical_orders mo LEFT JOIN patients p ON mo.patient_id = p.id
      LEFT JOIN users u ON mo.doctor_id = u.id ORDER BY mo.ordered_at DESC`;
    expect(compileProblem(db, old)).toMatch(/no such table: medical_orders/);
    // Renamed to med_orders it still names columns the phone never receives.
    expect(compileProblem(db, old.replace('medical_orders', 'med_orders'))).toMatch(/no such column/);
  });

  it('catches the old Statistics text quoting', () => {
    expect(compileProblem(db, `SELECT COUNT(*) FROM users WHERE denial_date = ""`)).toMatch(/double quotes/);
  });
});
