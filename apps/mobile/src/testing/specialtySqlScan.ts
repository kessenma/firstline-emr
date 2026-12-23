// apps/mobile/src/testing/specialtySqlScan.ts
// Finds, in a source file, the local SQL that reaches the three specialty columns:
// `users.doctor_specialty`, `patients.specialties` and `patient_list.specialties` (plan
// docs/features/specialties-and-demo-entry, phase G6). The guard test
// (src/db/__tests__/specialtySql.guard.test.ts) runs it over apps/mobile/src: only
// src/db/specialtySql.ts may name these columns in SQL, because the cutover replaces them with
// four tables and must change one file.
//
// It reads a file the way the "Clinician" guard does (clinicianWordScan.ts): string literals
// and template strings, found with the TypeScript parser, so comments, names of variables,
// object keys and types are never looked at. Module paths and what is passed to console.* are
// left alone.
//
// Four kinds of finding:
//   column        SQL text that names `doctor_specialty` or `specialties`. A text counts as SQL
//                 when it holds an SQL keyword in capitals or a `?` placeholder; a text that
//                 names `doctor_specialty` counts whatever else it holds (nobody reads that
//                 word on a screen).
//   star          `SELECT *` (or `alias.*`) over `users`, `patients` or `patient_list`: the
//                 query takes the column without naming it. After the cutover `*` no longer
//                 carries a row's specialties, so such a query either takes its select list
//                 from the module or is on the guard's list with the reason its rows'
//                 specialties are never read.
//   list-builder  an import of `patientListRowsSql` or `patientListSelectSql` from
//                 @firstline/shared/patient-dashboard. Their SQL names `specialties`; the
//                 phone takes them through the module (`patientListRows`, `patientListSelect`).
//   name          the column's name as a value, outside SQL: a string that is exactly
//                 `doctor_specialty` or `specialties` (a list of columns, as the upload path
//                 keeps), and a column of that name in the local schema (`name: column.text`).
//                 The finding's text says where: `users.doctor_specialty`.
//
// What it cannot see:
//   - a column name that reaches SQL from an object key (`Object.keys(data).join(', ')`). The
//     one such write of a patient's specialties is listed in src/db/specialtySql.ts, "Writes";
//   - a result row's key being read (`row.specialties`): it is the same word as the patient
//     model's field, and the module keeps the keys at the cutover.
//
// `sqlTextsIn` gives a file's SQL as it will run, for the tests that compare a moved query with
// the SQL that stood there before: `${TABLES.USERS}` filled in, and a call to a function of the
// module filled in by calling it (the test passes the module).
import ts from 'typescript';

export type SpecialtySqlKind = 'column' | 'star' | 'list-builder' | 'name';

export interface SpecialtySqlFinding {
  file: string;
  line: number;
  kind: SpecialtySqlKind;
  text: string;
}

/** The three tables, as SQL names them and as `TABLES` names them. */
const TABLE_CONSTANTS: Record<string, string> = {
  USERS: 'users',
  PATIENTS: 'patients',
  PATIENT_LIST: 'patient_list',
};
const SPECIALTY_TABLES = 'users|patients|patient_list';

const COLUMN = /\b(doctor_specialty|specialties)\b/;
const USER_COLUMN = /\bdoctor_specialty\b/;
// An SQL keyword in capitals, or a placeholder. Screen texts ("Select specialties") have neither.
const SQLISH =
  /\b(SELECT|FROM|WHERE|UPDATE|INSERT|DELETE|JOIN|LIKE|SET|VALUES|AND|OR|IS NULL|IS NOT NULL|ORDER BY|GROUP BY)\b|\?/;
const NAME = /^(doctor_specialty|specialties)$/;
const LIST_BUILDERS = new Set(['patientListRowsSql', 'patientListSelectSql']);

function isConsoleArgument(node: ts.Node): boolean {
  for (let n: ts.Node | undefined = node.parent; n; n = n.parent) {
    if (ts.isCallExpression(n) && /^console\.\w+$/.test(n.expression.getText())) return true;
    if (ts.isFunctionLike(n)) return false;
  }
  return false;
}

function isModulePathOrType(node: ts.Node): boolean {
  const parent = node.parent;
  if (!parent) return false;
  if (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent)) return true;
  if (ts.isExternalModuleReference(parent)) return true;
  if (ts.isCallExpression(parent) && /^(require|import)$/.test(parent.expression.getText())) return true;
  for (let n: ts.Node | undefined = parent; n; n = n.parent) {
    if (ts.isTypeNode(n)) return true;
    if (ts.isStatement(n)) return false;
  }
  return false;
}

/** Functions a template may call, by name: the module's, when a test wants the SQL as it runs. */
export type SqlFunctions = Record<string, unknown>;

/** A call's arguments when every one is a string, or a list of strings; else null. */
function literalArguments(call: ts.CallExpression): unknown[] | null {
  const out: unknown[] = [];
  for (const argument of call.arguments) {
    if (ts.isStringLiteral(argument) || ts.isNoSubstitutionTemplateLiteral(argument)) {
      out.push(argument.text);
    } else if (ts.isArrayLiteralExpression(argument) && argument.elements.every(ts.isStringLiteral)) {
      out.push(argument.elements.map((element) => (element as ts.StringLiteral).text));
    } else {
      return null;
    }
  }
  return out;
}

/** What a call to one of `functions` returns, when it can be called here; else null. */
function callResult(expression: ts.Expression, functions: SqlFunctions | undefined): string | null {
  if (!functions || !ts.isCallExpression(expression) || !ts.isIdentifier(expression.expression)) return null;
  const fn = functions[expression.expression.text];
  const args = literalArguments(expression);
  if (typeof fn !== 'function' || !args) return null;
  const result = fn(...args);
  return typeof result === 'string' ? result : null;
}

/**
 * `${TABLES.USERS}` reads as `users`, a call to one of `functions` as what it returns, a
 * table name of the other tables as `${TABLES.NAME}`, and any other `${…}` as `${}`.
 */
function spanText(expression: ts.Expression, sf: ts.SourceFile, functions?: SqlFunctions): string {
  const source = expression.getText(sf);
  const table = /^TABLES\.([A-Z_]+)$/.exec(source);
  if (table) return TABLE_CONSTANTS[table[1]] ?? (functions ? '${' + source + '}' : '${}');
  return callResult(expression, functions) ?? '${}';
}

/** The table a schema column belongs to: `const users = new Table({ … })`. */
function schemaTable(node: ts.Node): string | null {
  for (let n: ts.Node | undefined = node.parent; n; n = n.parent) {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name)) return n.name.text;
  }
  return null;
}

/** The key a listed column name sits under: `patients: ['phone', 'specialties']`. */
function listOwner(node: ts.Node): string | null {
  for (let n: ts.Node | undefined = node.parent; n; n = n.parent) {
    if (ts.isPropertyAssignment(n)) return n.name.getText().replace(/['"]/g, '');
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name)) return n.name.text;
    if (ts.isStatement(n)) return null;
  }
  return null;
}

/** Does this SQL take every column of one of the three tables? */
export function takesWholeSpecialtyRow(sql: string): boolean {
  if (!/\bSELECT\b/.test(sql)) return false;
  const from = new RegExp(`\\b(?:FROM|JOIN)\\s+(${SPECIALTY_TABLES})\\b(?:\\s+(?:AS\\s+)?([A-Za-z_]\\w*))?`, 'g');
  const aliases = new Set<string>();
  let touches = false;
  for (let m = from.exec(sql); m; m = from.exec(sql)) {
    touches = true;
    aliases.add(m[1]);
    if (m[2] && !/^(WHERE|ORDER|GROUP|LIMIT|LEFT|INNER|JOIN|ON|UNION|AS)$/i.test(m[2])) aliases.add(m[2]);
  }
  if (!touches) return false;
  // `SELECT *`, `SELECT DISTINCT *`, `, *`: every column of every table in the query.
  if (/\bSELECT\s+(?:DISTINCT\s+)?\*/.test(sql) || /,\s*\*\s*(?:,|\bFROM\b)/.test(sql)) return true;
  // `u.*` where `u` is one of the three tables.
  const qualified = /\b([A-Za-z_]\w*)\.\*/g;
  for (let m = qualified.exec(sql); m; m = qualified.exec(sql)) {
    if (aliases.has(m[1])) return true;
  }
  return false;
}

export function specialtySqlIn(file: string, source: string): SpecialtySqlFinding[] {
  const out: SpecialtySqlFinding[] = [];
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const lineOf = (node: ts.Node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
  const report = (node: ts.Node, raw: string) => {
    const text = raw.replace(/\s+/g, ' ').trim();
    if (!text || isModulePathOrType(node) || isConsoleArgument(node)) return;
    if (USER_COLUMN.test(text) || (COLUMN.test(text) && SQLISH.test(text))) {
      out.push({ file, line: lineOf(node), kind: 'column', text });
    }
    if (takesWholeSpecialtyRow(text)) {
      out.push({ file, line: lineOf(node), kind: 'star', text });
    }
  };
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) {
      const named = node.importClause?.namedBindings;
      if (named && ts.isNamedImports(named)) {
        for (const element of named.elements) {
          const name = (element.propertyName ?? element.name).text;
          if (LIST_BUILDERS.has(name)) {
            out.push({ file, line: lineOf(element), kind: 'list-builder', text: name });
          }
        }
      }
      return;
    }
    // A column of that name in the local schema.
    if (
      ts.isPropertyAssignment(node) &&
      NAME.test(node.name.getText(sf)) &&
      node.initializer.getText(sf) === 'column.text'
    ) {
      const table = schemaTable(node) ?? '?';
      out.push({ file, line: lineOf(node), kind: 'name', text: `${table}.${node.name.getText(sf)}` });
    }
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      // The column's name as a value.
      if (NAME.test(node.text) && !isModulePathOrType(node) && !isConsoleArgument(node)) {
        out.push({ file, line: lineOf(node), kind: 'name', text: `${listOwner(node) ?? '?'}: ${node.text}` });
      }
      report(node, node.text);
    } else if (ts.isTemplateExpression(node)) {
      report(
        node,
        node.head.text + node.templateSpans.map((s) => spanText(s.expression, sf) + s.literal.text).join(''),
      );
      for (const span of node.templateSpans) visit(span.expression);
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

/**
 * Every SQL text of a file as it runs: one line of text each, with table names and the calls
 * to `functions` filled in. A text counts as SQL when it starts a statement (SELECT, INSERT,
 * UPDATE, DELETE).
 */
export function sqlTextsIn(file: string, source: string, functions: SqlFunctions): string[] {
  const out: string[] = [];
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const keep = (raw: string) => {
    const text = raw.replace(/\s+/g, ' ').trim();
    if (/^(SELECT|INSERT|UPDATE|DELETE)\b/.test(text)) out.push(text);
  };
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      keep(node.text);
    } else if (ts.isTemplateExpression(node)) {
      keep(
        node.head.text +
          node.templateSpans.map((s) => spanText(s.expression, sf, functions) + s.literal.text).join(''),
      );
      for (const span of node.templateSpans) visit(span.expression);
      return;
    } else if (ts.isCallExpression(node)) {
      // A whole query taken from the module: `patientChartRuleRowSql()`.
      const whole = callResult(node, functions);
      if (whole) keep(whole);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}
