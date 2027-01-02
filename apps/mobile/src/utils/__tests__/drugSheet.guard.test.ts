// Guards of a mission's drugs sheet on the phone (docs/features/anesthesia/drugs-on-a-mission,
// phase DR3; D13). They read the phone's source and fail when
//
//   1. any phone file of the sheet adds, subtracts, multiplies, divides or compares a sheet
//      number, sorts or orders by one, rounds or converts one, or asks the database to: the
//      phone works NOTHING out of a number. The one "short by" line is the shared `shortBy`,
//      asked in one file (utils/drugSheet/words.ts); the filter is the shared `sheetRowPasses`;
//   2. a name in those files says something else was worked out;
//   3. a file of the sheet writes a rule of who may keep it: the door is the shared
//      `mayKeepDrugSheet`, and the server decides;
//   4. anything in the anesthesia record's folders names the sheet: the record never reads it.
//
// The reader is the web guard's (apps/web/lib/anesthesia/drugSheetNumbers.guard.test.ts), which
// says the phone's screens get a guard of their own. What it cannot see: arithmetic on a number
// after it was copied into a variable whose name says nothing about it.
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import ts from 'typescript';

const SRC = join(__dirname, '..', '..');
const read = (file: string) => readFileSync(join(SRC, file), 'utf8');

/** Every phone file of the sheet: code that is not a test. */
const FILES = [
  'utils/drugSheet/rows.ts',
  'utils/drugSheet/form.ts',
  'utils/drugSheet/words.ts',
  'utils/drugSheet/answers.ts',
  'services/drugSheet.ts',
  'services/powersync/drugSheetUpload.ts',
  'hooks/useMissionDrugSheet.ts',
  'components/anesthesia-drugs/MissionDrugSheetView.tsx',
  'components/anesthesia-drugs/DrugsRow.tsx',
  'components/anesthesia-drugs/SettingsDrugsLink.tsx',
  'screens/anesthesia/MissionDrugsScreen.tsx',
  'db/drugSheetLocalSchema.ts',
];

/** A sheet number by any of its names: the stored columns, the row's fields, the form's fields. */
const NUMBER = /\b(amount|neededAmount|needed_amount|onSiteAmount|on_site_amount)\b/;

const ARITHMETIC = new Set([
  ts.SyntaxKind.PlusToken,
  ts.SyntaxKind.MinusToken,
  ts.SyntaxKind.AsteriskToken,
  ts.SyntaxKind.SlashToken,
  ts.SyntaxKind.PercentToken,
  ts.SyntaxKind.AsteriskAsteriskToken,
  ts.SyntaxKind.PlusEqualsToken,
  ts.SyntaxKind.MinusEqualsToken,
  ts.SyntaxKind.AsteriskEqualsToken,
  ts.SyntaxKind.SlashEqualsToken,
  ts.SyntaxKind.LessThanToken,
  ts.SyntaxKind.LessThanEqualsToken,
  ts.SyntaxKind.GreaterThanToken,
  ts.SyntaxKind.GreaterThanEqualsToken,
]);

/** Calls that put things in an order, fold them into one, or change a number. */
const WORKS_OUT = /^(sort|toSorted|sortBy|orderBy|asc|desc|reduce|reduceRight|max|min|round|floor|ceil|trunc|abs|toFixed|toPrecision|parseFloat|parseInt|sum|avg|total)$/;

/** SQL that adds up, averages, compares or orders by a sheet number. */
const SQL_WORKS_OUT = /\b(sum|avg|min|max|round|trunc|floor|ceil)\s*\([^)]*\b(amount|needed_amount)\b|order\s+by[^;`]*\b(amount|needed_amount)\b|\b(amount|needed_amount)\b\s*(<=|>=|<|>|\+|-|\*|\/)|(<=|>=|<|>|\+|-|\*|\/)\s*\b(amount|needed_amount)\b/i;

/** A name that says something was worked out of the sheet's numbers. `shortBy` is the shared one. */
const WORKED_OUT_NAME = /^(shortfall|isShort|short|enough|isEnough|remaining|leftOver|surplus|totalAmount|sumAmount|amountTotal|amountSum|difference|diff)$/i;

const source = (file: string, code: string) => ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);

/** Every place in this code that works something out of a sheet number. Comments never count. */
function findArithmetic(file: string, code: string): string[] {
  const sf = source(file, code);
  const out: string[] = [];
  const found = (node: ts.Node, what: string) => out.push(`${file}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}: ${what}`);
  const visit = (node: ts.Node) => {
    if (ts.isBinaryExpression(node) && ARITHMETIC.has(node.operatorToken.kind)) {
      if (NUMBER.test(node.left.getText(sf)) || NUMBER.test(node.right.getText(sf))) found(node, `${node.operatorToken.getText(sf)} on a sheet number`);
    }
    if (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) {
      const op = node.operator;
      if ((op === ts.SyntaxKind.PlusPlusToken || op === ts.SyntaxKind.MinusMinusToken || op === ts.SyntaxKind.MinusToken) && NUMBER.test(node.operand.getText(sf))) found(node, 'a sheet number counted up, down or negated');
    }
    if (ts.isCallExpression(node)) {
      const callee = ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : ts.isIdentifier(node.expression) ? node.expression.text : '';
      if (WORKS_OUT.test(callee) && NUMBER.test(node.getText(sf))) found(node, `${callee}() over a sheet number`);
    }
    if ((ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node) || ts.isStringLiteral(node)) && SQL_WORKS_OUT.test(node.getText(sf))) {
      found(node, 'SQL that works something out of a sheet number');
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

/** Every name the code gives to something or uses: identifiers only, so a comment or a sentence never counts. */
function namesIn(file: string, code: string): string[] {
  const names = new Set<string>();
  const visit = (node: ts.Node) => {
    if (ts.isIdentifier(node)) names.add(node.text);
    ts.forEachChild(node, visit);
  };
  visit(source(file, code));
  return [...names];
}

/** Every file under a folder of the phone's source, tests left out. */
function filesUnder(folder: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(join(SRC, dir))) {
      const path = `${dir}/${name}`;
      if (statSync(join(SRC, path)).isDirectory()) {
        if (name !== '__tests__') walk(path);
      } else if (/\.tsx?$/.test(name)) out.push(path);
    }
  };
  walk(folder);
  return out;
}

describe('the reader, on probe strings', () => {
  const probe = (code: string) => findArithmetic('probe.ts', code).map((line) => line.replace(/^probe\.ts:\d+: /, ''));

  it('sees a difference, a sum, a comparison, an order, a rounding, a conversion and SQL that does the same', () => {
    expect(probe('const more = row.neededAmount - row.amount;')).toEqual(['- on a sheet number']);
    expect(probe('const all = a.amount + b.amount;')).toEqual(['+ on a sheet number']);
    expect(probe('if (row.neededAmount > row.amount) mark();')).toEqual(['> on a sheet number']);
    expect(probe('rows.sort((a, b) => a.amount - b.amount);')).toEqual(['sort() over a sheet number', '- on a sheet number']);
    expect(probe('const n = rows.reduce((n, r) => n + r.amount, 0);')).toEqual(['reduce() over a sheet number', '+ on a sheet number']);
    expect(probe('const n = Math.round(row.amount);')).toEqual(['round() over a sheet number']);
    expect(probe('const boxes = row.amount / 10;')).toEqual(['/ on a sheet number']);
    expect(probe('const n = parseFloat(draft.amount);')).toEqual(['parseFloat() over a sheet number']);
    expect(probe("const q = 'SELECT * FROM mission_drug_sheet_rows ORDER BY needed_amount DESC';")).toEqual(['SQL that works something out of a sheet number']);
    expect(probe('const q = `SELECT sum(amount) FROM mission_drug_sheet_rows`;')).toEqual(['SQL that works something out of a sheet number']);
  });

  it('leaves alone a number that is stored, sent, drawn, or asked whether it is there', () => {
    expect(probe('const values = { amount: row.amount ?? null, neededAmount: input.neededAmount };')).toEqual([]);
    expect(probe("const shown = row.amount === null ? '' : String(row.amount);")).toEqual([]);
    expect(probe('const words = `${row.amount} ${row.amountUnit}`;')).toEqual([]);
    expect(probe("const q = 'UPDATE mission_drug_sheet_rows SET amount = ?, needed_amount = ? WHERE id = ?';")).toEqual([]);
    expect(probe('// row.neededAmount - row.amount\nconst note = row.amountNote;')).toEqual([]);
  });
});

describe('the phone works nothing out of a sheet number', () => {
  it('every phone file of the sheet is read, and the numbers are really in them', () => {
    for (const file of FILES) expect({ file, read: read(file).length > 0 }).toEqual({ file, read: true });
    expect(FILES.filter((file) => NUMBER.test(read(file))).length).toBeGreaterThanOrEqual(4);
    // No file of the sheet's folders is left off the list.
    const inFolders = [...filesUnder('utils/drugSheet'), ...filesUnder('components/anesthesia-drugs')];
    expect(inFolders.filter((file) => !FILES.includes(file))).toEqual([]);
  });

  it('no file adds, subtracts, compares, sorts by, rounds or converts a sheet number, in code or in SQL', () => {
    expect(FILES.flatMap((file) => findArithmetic(file, read(file)))).toEqual([]);
  });

  it('"short by" is asked of the shared function in one file, and the filter of the shared one in one file; neither is written again', () => {
    const using = (name: string) => FILES.filter((file) => namesIn(file, read(file)).includes(name));
    expect(using('shortBy')).toEqual(['utils/drugSheet/words.ts']);
    expect(using('sheetRowPasses')).toEqual(['hooks/useMissionDrugSheet.ts']);
    for (const name of ['shortBy', 'sheetRowPasses']) {
      for (const file of FILES) {
        // Used, never declared: it comes from the shared package.
        const declared = new RegExp(`(function|const|let|var)\\s+${name}\\b`).test(read(file));
        expect({ file, name, declared }).toEqual({ file, name, declared: false });
      }
    }
    expect(read('utils/drugSheet/words.ts')).toMatch(/import \{[^}]*\bshortBy\b[^}]*\} from '@firstline\/shared\/anesthesia'/);
  });

  it('no name says something else was worked out of the numbers', () => {
    for (const file of FILES) {
      expect({ file, named: namesIn(file, read(file)).filter((name) => WORKED_OUT_NAME.test(name)) }).toEqual({ file, named: [] });
    }
  });
});

describe('the phone copies no right', () => {
  it('who may keep the sheet is asked of the shared rules, in one file; no file writes a rule of its own', () => {
    const using = (name: string) => FILES.filter((file) => namesIn(file, read(file)).includes(name));
    expect(using('mayKeepDrugSheet')).toEqual(['utils/drugSheet/rows.ts']);
    expect(using('mayReadDrugSheet')).toEqual(['utils/drugSheet/rows.ts']);
    // The facts a rule would be written from are read in that one file too, and only handed on.
    for (const fact of ['isAdmin', 'holdsAnesthesia', 'missionCompleted', 'isCurrentMember', 'leadsMission', 'ANESTHESIA_LEAD_MARKER']) {
      const naming = using(fact).filter((file) => file !== 'utils/drugSheet/rows.ts' && file !== 'hooks/useMissionDrugSheet.ts');
      expect({ fact, naming }).toEqual({ fact, naming: [] });
    }
    // The hook reads the account's admin flag only to hand it to that file (once, and once more among what the hand-over depends on).
    expect(read('hooks/useMissionDrugSheet.ts').match(/isAdmin/g)).toHaveLength(3);
    // In that file no fact is joined to another with a rule's words: the facts go to the shared functions as they are.
    const doors = read('utils/drugSheet/rows.ts');
    const sheetDoors = doors.slice(doors.indexOf('export function sheetDoors'));
    expect(sheetDoors).toContain('return { read: mayReadDrugSheet(standing), keep: mayKeepDrugSheet(standing, keepers) };');
    expect(sheetDoors).not.toMatch(/&&|\|\||\?/);
  });

  it('the view draws the Change button and the form only behind the door', () => {
    const view = read('components/anesthesia-drugs/MissionDrugSheetView.tsx');
    expect(view.match(/doors\.keep && !editing/g)).toHaveLength(1);
    expect(view.match(/doors\.keep && editing && draft/g)).toHaveLength(1);
    expect(view.match(/<RowForm /g)).toHaveLength(1);
  });
});

describe('the anesthesia record never reads the sheet', () => {
  /** The record's folders and files: its screens and parts, its hooks, its rules and its upload. */
  const RECORD = [
    ...filesUnder('components/patient-chart/anesthesia'),
    ...filesUnder('components/anesthesia-list'),
    ...filesUnder('utils/anesthesia'),
    ...filesUnder('screens/anesthesia').filter((file) => file !== 'screens/anesthesia/MissionDrugsScreen.tsx'),
    ...readdirSync(join(SRC, 'hooks'))
      .filter((name) => /^useAnesthesia.*\.tsx?$/.test(name))
      .map((name) => `hooks/${name}`),
    'hooks/useCasePaperPages.ts',
    'services/anesthesiaCases.ts',
    'services/anesthesiaClearance.ts',
    'services/anesthesiaListFacts.ts',
    'services/powersync/anesthesiaUpload.ts',
  ];
  /** The sheet by any of its names in code: its table, the phone's two tables beside it, and its own files. */
  const SHEET = /mission_drug_sheet|drug_sheet_(typed|said)|DRUG_SHEET_|drugSheet|DrugSheet|anesthesia-drugs/;

  it('reads the record: many files, the case screen among them', () => {
    expect(RECORD.length).toBeGreaterThan(60);
    expect(RECORD).toContain('screens/anesthesia/AnesthesiaCaseScreen.tsx');
    expect(RECORD).toContain('components/patient-chart/anesthesia/DosePanel.tsx');
    expect(RECORD).toContain('utils/anesthesia/rows.ts');
  });

  it("nothing in the record's folders names the sheet's table or one of its files", () => {
    const naming = RECORD.filter((file) => SHEET.test(read(file)));
    // The one screen that links to the sheet hands the way over as a route's name: it reads no row.
    expect(naming).toEqual([]);
    expect(read('screens/anesthesia/MissionAnesthesiaSettingsScreen.tsx')).toContain("navigation.navigate('MissionDrugs', { missionId })");
  });

  it('the pattern finds the sheet where it is', () => {
    for (const file of ['utils/drugSheet/rows.ts', 'hooks/useMissionDrugSheet.ts', 'db/anesthesiaRound2Schema.ts', 'db/drugSheetLocalSchema.ts']) {
      expect({ file, names: SHEET.test(read(file)) }).toEqual({ file, names: true });
    }
  });
});
