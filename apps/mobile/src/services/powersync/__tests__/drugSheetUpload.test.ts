// Upload of a keeper's changes to a mission's drugs sheet (drugSheetUpload.ts; drugs-on-a-mission,
// phase DR3, D11), run against a small database that holds the three tables the phone uses: the
// statements are the real ones (utils/drugSheet/form.ts and answers.ts), and every body sent is
// read by the SERVER's own check (`validateDrugSheetSave`). Made-up drugs and people; every
// number is a test value.
import { SHEET_KEEP_REFUSED_MESSAGE, validateDrugSheetSave, type DrugSheetChange } from '@firstline/shared/anesthesia';
import { DRUG_SHEET_UPLOAD_PATH, buildSheetSave, sheetRefusalMessage, uploadSheetChange, type SheetUploadDeps } from '../drugSheetUpload';
import { UPLOAD_ROUTES, UploadRetryError, uploadRouteFor } from '../uploadRoutes';
import { sheetClashStatements } from '../../../utils/drugSheet/answers';
import { draftOf, saveStatements, type SheetDraft } from '../../../utils/drugSheet/form';
import { SHEET_ROWS_SQL, SHEET_SAID_SQL, SHEET_TYPED_OF_ROW_SQL, SHEET_TYPED_SQL, sheetOnPhone, sheetRowOf, typedPartsOf, type Row, type Statement } from '../../../utils/drugSheet/rows';

interface Db {
  exec(sql: string): void;
  prepare(sql: string): { run(...params: unknown[]): unknown; all(...params: unknown[]): Row[] };
}
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (file: string) => Db };

const M = '11111111-1111-4111-8111-111111111111';
const R1 = '22222222-2222-4222-8222-222222222222';
const BY = { id: 'u-keeper', name: 'Test Keeper' };
const NOW = '2027-01-02T12:00:00.000Z';

/** A phone: the sheet's synced table and the two local ones, with one stored row (20 boxes on site, 40 needed). */
function phone() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE mission_drug_sheet_rows (id TEXT PRIMARY KEY, mission_id TEXT, scope_key TEXT, drug_key TEXT, name TEXT,
    strength TEXT, amount_unit TEXT, on_site TEXT, amount REAL, amount_note TEXT, on_site_by_name TEXT, on_site_at TEXT,
    needed INTEGER, needed_amount REAL, needed_note TEXT, needed_by_name TEXT, needed_at TEXT, note TEXT, source TEXT,
    reported_by_name TEXT, updated_by_id TEXT, updated_by_name TEXT, updated_at TEXT, created_at TEXT)`);
  db.exec('CREATE TABLE drug_sheet_typed (id TEXT PRIMARY KEY, row_id TEXT, scope_key TEXT, part TEXT, seen TEXT, unit TEXT, typed_at TEXT)');
  db.exec('CREATE TABLE drug_sheet_said (id TEXT PRIMARY KEY, row_id TEXT, scope_key TEXT, part TEXT, kind TEXT, typed TEXT, answer TEXT, at TEXT)');
  db.prepare(
    `INSERT INTO mission_drug_sheet_rows (id, mission_id, scope_key, name, amount_unit, on_site, amount, on_site_by_name, on_site_at,
      needed, needed_amount, needed_by_name, needed_at, source, updated_by_name, updated_at, created_at)
     VALUES (?, ?, ?, 'Testdrug A', 'boxes', 'yes', 20, 'Test Sara', '2027-01-01 09:00:00.000Z', 1, 40, 'Test Sara',
      '2027-01-01 09:00:00.000Z', 'team', 'Test Sara', '2027-01-01 09:00:00.000Z', '2027-01-01 09:00:00.000Z')`,
  ).run(R1, M, M);
  const run = async (statements: readonly Statement[]) => {
    for (const s of statements) db.prepare(s.sql).run(...(s.params as unknown[]));
  };
  const all = (sql: string, ...params: unknown[]) => db.prepare(sql).all(...params);
  const row = () => sheetRowOf(all(SHEET_ROWS_SQL, M)[0])!;
  /** The keeper changes the form and saves, as the screen does. */
  const type = async (patch: Partial<SheetDraft>, typedAt: string) => {
    const stored = row();
    await run(saveStatements({ row: stored, draft: { ...draftOf(stored), ...patch }, typedAt, by: BY, pending: typedPartsOf(all(SHEET_TYPED_SQL, M)) }));
  };
  const sheet = (nowMs = Date.parse(NOW)) => sheetOnPhone({ rows: all(SHEET_ROWS_SQL, M), typedRows: all(SHEET_TYPED_SQL, M), saidRows: all(SHEET_SAID_SQL, M), drugRows: [], nowMs });
  return { run, all, row, type, sheet };
}

type Phone = ReturnType<typeof phone>;

/** The server, as far as the phone sees it: it reads each body with its own check and answers what it is told to. */
function server(answer: (body: Record<string, unknown>) => { status: number; json?: unknown }) {
  const bodies: Record<string, unknown>[] = [];
  const fetch: SheetUploadDeps['fetch'] = async (url, init) => {
    expect(url).toBe(`https://made-up.example/api${DRUG_SHEET_UPLOAD_PATH}`);
    expect(init.method).toBe('PUT');
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    // What the phone sends is what the route takes: the server's own reader finds nothing wrong.
    expect(validateDrugSheetSave(body)).toMatchObject({ ok: true });
    bodies.push(body);
    const said = answer(body);
    return { status: said.status, text: async () => JSON.stringify(said.json ?? {}) };
  };
  return { fetch, bodies };
}

const deps = (p: Phone, fetch: SheetUploadDeps['fetch']): SheetUploadDeps => ({
  fetch,
  apiUrl: (path) => `https://made-up.example/api${path}`,
  headers: { 'Content-Type': 'application/json' },
  loadLocalRow: async (id) => p.all('SELECT * FROM mission_drug_sheet_rows WHERE id = ?', id)[0] ?? null,
  loadTyped: async (rowId) => p.all(SHEET_TYPED_OF_ROW_SQL, rowId),
  store: p.run,
  now: () => NOW,
});

const PATCH = { op: 'PATCH', id: R1 };
const saved = (part: string) => ({ status: 200, json: { row: { id: R1, onSite: 'yes', amount: 15, amountNote: null, needed: true, neededAmount: 40, neededNote: null, amountUnit: 'boxes', note: null, clashes: [] }, outcomes: [{ part, outcome: 'saved', replaced: null }], may: ['keep'] } });

describe('the route', () => {
  it("the sheet's rows upload through their own handler; the phone has a path for nothing else of the sheet", () => {
    expect(uploadRouteFor('mission_drug_sheet_rows')).toEqual({ kind: 'special', handler: 'mission_drug_sheet_rows' });
    // The two local tables are not synced tables: they have no route and are never uploaded.
    expect(Object.keys(UPLOAD_ROUTES)).not.toEqual(expect.arrayContaining(['drug_sheet_typed']));
    expect(Object.keys(UPLOAD_ROUTES)).not.toEqual(expect.arrayContaining(['drug_sheet_said']));
    expect(DRUG_SHEET_UPLOAD_PATH).toBe('/anesthesia/drug-sheet');
  });

  it('the phone adds no row and removes none: a PUT or a DELETE entry sends nothing', () => {
    const p = phone();
    for (const op of ['PUT', 'DELETE']) expect(buildSheetSave(op, R1, p.all('SELECT * FROM mission_drug_sheet_rows')[0], [])).toEqual({ kind: 'skip', reason: 'the phone adds and removes no row of the sheet' });
  });
});

describe('a change is sent part by part', () => {
  it('sends the changed part whole, with the time it was typed, what was seen before and the unit beside the number', async () => {
    const p = phone();
    await p.type({ amount: '12' }, '2027-01-02T11:00:00.000Z');
    const s = server(() => saved('on_site'));
    expect(await uploadSheetChange(PATCH, deps(p, s.fetch))).toBe('done');
    expect(s.bodies).toEqual([
      {
        missionId: M,
        rowId: R1,
        add: null,
        onSite: { onSite: 'yes', amount: 12, amountNote: null, unit: 'boxes', typedAt: '2027-01-02T11:00:00.000Z', seen: { onSite: 'yes', amount: 20, amountNote: null } },
      },
    ]);
    // The needed part and the rest were not touched, so they are not sent: someone else's change to them stands.
    expect(Object.keys(s.bodies[0])).not.toEqual(expect.arrayContaining(['needed']));
    expect(p.sheet()[0].waiting).toEqual([]);
  });

  it('a row changed offline twice sends once, with the last value', async () => {
    const p = phone();
    await p.type({ amount: '12' }, '2027-01-02T10:00:00.000Z');
    await p.type({ amount: '15' }, '2027-01-02T11:00:00.000Z');
    expect(p.sheet()[0]).toMatchObject({ amount: 15, waiting: ['on_site'] });
    const s = server(() => saved('on_site'));
    // Two changes on the phone are two entries in the upload queue.
    expect(await uploadSheetChange(PATCH, deps(p, s.fetch))).toBe('done');
    expect(await uploadSheetChange(PATCH, deps(p, s.fetch))).toBe('skipped');
    expect(s.bodies).toHaveLength(1);
    // The last value, the time of the last typing, and what the person saw before the FIRST change.
    expect(s.bodies[0].onSite).toEqual({ onSite: 'yes', amount: 15, amountNote: null, unit: 'boxes', typedAt: '2027-01-02T11:00:00.000Z', seen: { onSite: 'yes', amount: 20, amountNote: null } });
  });

  it('"on site" and "needed" changed on one row go as two parts of one request, each with its own time', async () => {
    const p = phone();
    await p.type({ amountNote: 'in the test cupboard' }, '2027-01-02T10:00:00.000Z');
    await p.type({ neededNote: 'ask Test Omar' }, '2027-01-02T11:00:00.000Z');
    const s = server(() => ({ status: 200, json: { row: null, outcomes: [], may: ['keep'] } }));
    await uploadSheetChange(PATCH, deps(p, s.fetch));
    expect(s.bodies).toHaveLength(1);
    expect(s.bodies[0].onSite).toMatchObject({ amountNote: 'in the test cupboard', typedAt: '2027-01-02T10:00:00.000Z' });
    expect(s.bodies[0].needed).toMatchObject({ neededNote: 'ask Test Omar', typedAt: '2027-01-02T11:00:00.000Z', seen: { needed: true, neededAmount: 40, neededNote: null } });
  });

  it('a change to the rest of the row carries no unit of a number', async () => {
    const p = phone();
    await p.type({ note: 'a made-up note' }, '2027-01-02T11:00:00.000Z');
    const s = server(() => ({ status: 200, json: { row: null, outcomes: [], may: ['keep'] } }));
    await uploadSheetChange(PATCH, deps(p, s.fetch));
    expect(s.bodies[0].rest).toEqual({ amountUnit: 'boxes', note: 'a made-up note', typedAt: '2027-01-02T11:00:00.000Z', seen: { amountUnit: 'boxes', note: null } });
  });

  it("the organization's own sheet is named `org`", () => {
    const p = phone();
    const local = { ...p.all('SELECT * FROM mission_drug_sheet_rows')[0], mission_id: null, scope_key: 'org' };
    const plan = buildSheetSave('PATCH', R1, local, [{ id: `${R1}:row`, row_id: R1, scope_key: 'org', part: 'row', seen: null, unit: null, typed_at: NOW }]);
    expect(plan).toMatchObject({ kind: 'request', body: { missionId: 'org' }, save: { scopeKey: 'org' } });
  });
});

describe('the server decides, and its answer is kept as it came', () => {
  it.each([
    ['no answer at all', null],
    ['401', 401],
    ['429', 429],
    ['500', 500],
    ['503', 503],
  ])('%s: sent again later, and the change still waits on the phone', async (_what, status) => {
    const p = phone();
    await p.type({ amount: '12' }, '2027-01-02T11:00:00.000Z');
    const fetch: SheetUploadDeps['fetch'] = async () => {
      if (status === null) throw new Error('no network');
      return { status, text: async () => '' };
    };
    await expect(uploadSheetChange(PATCH, deps(p, fetch))).rejects.toBeInstanceOf(UploadRetryError);
    expect(p.sheet()[0]).toMatchObject({ amount: 12, waiting: ['on_site'], said: [] });
  });

  it('a refusal is shown and kept: the server\'s own sentence and what was typed stay beside the row', async () => {
    const p = phone();
    await p.type({ amount: '12' }, '2027-01-02T11:00:00.000Z');
    const s = server(() => ({ status: 403, json: { error: SHEET_KEEP_REFUSED_MESSAGE, code: 'not_allowed' } }));
    // Held, not thrown: the queue goes on, and nothing is lost without a word.
    expect(await uploadSheetChange(PATCH, deps(p, s.fetch))).toBe('held');
    const [row] = p.sheet();
    expect(row.waiting).toEqual([]);
    expect(row.said).toEqual([
      expect.objectContaining({
        kind: 'refused',
        part: 'on_site',
        message: SHEET_KEEP_REFUSED_MESSAGE,
        typed: { values: { onSite: 'yes', amount: 12, amountNote: null }, unit: 'boxes', typedAt: '2027-01-02T11:00:00.000Z' },
        at: NOW,
      }),
    ]);
    // It stays until the person puts it away or types the part again: a day later it is still there.
    expect(p.sheet(Date.parse(NOW) + 3 * 24 * 60 * 60 * 1000)[0].said).toHaveLength(1);
    await p.type({ amount: '13' }, '2027-01-02T12:30:00.000Z');
    expect(p.sheet()[0]).toMatchObject({ said: [], waiting: ['on_site'] });
  });

  it("a mission that answers as not found, and fields the server finds wrong, are refusals too, in the server's words", async () => {
    const p = phone();
    await p.type({ amount: '12' }, '2027-01-02T11:00:00.000Z');
    const s = server(() => ({ status: 404, json: { error: 'Not found' } }));
    expect(await uploadSheetChange(PATCH, deps(p, s.fetch))).toBe('held');
    expect(p.sheet()[0].said[0].message).toBe('Not found');
    expect(sheetRefusalMessage({ error: 'Invalid request', details: ['onSite.amount: a made-up reason.', 'onSite: another.'] }, 400)).toBe('onSite.amount: a made-up reason. onSite: another.');
    expect(sheetRefusalMessage(null, 409)).toBe('The server refused it (409).');
  });

  it('a number typed in a unit the row no longer has is not applied; the phone keeps what was typed, to type again', async () => {
    const p = phone();
    await p.type({ amount: '20', amountNote: 'counted by Test Omar' }, '2027-01-02T11:00:00.000Z');
    const s = server(() => ({ status: 200, json: { row: { id: R1, onSite: 'not_known', amount: null, amountNote: null, amountUnit: 'bags', clashes: [] }, outcomes: [{ part: 'on_site', outcome: 'unit_changed', unit: 'bags' }], may: ['keep'] } }));
    expect(await uploadSheetChange(PATCH, deps(p, s.fetch))).toBe('done');
    // It was sent with the unit the person saw.
    expect(s.bodies[0].onSite).toMatchObject({ amount: 20, unit: 'boxes' });
    expect(p.sheet()[0].said).toEqual([
      expect.objectContaining({ kind: 'unit_changed', part: 'on_site', unit: 'bags', typed: { values: { onSite: 'yes', amount: 20, amountNote: 'counted by Test Omar' }, unit: 'boxes', typedAt: '2027-01-02T11:00:00.000Z' } }),
    ]);
  });

  it("a clash: the server's lines for the row are kept and shown for a day, both values with who and when", async () => {
    const p = phone();
    await p.type({ amount: '12' }, '2027-01-02T11:02:00.000Z');
    const line: DrugSheetChange = {
      id: 'c1',
      rowId: R1,
      part: 'on_site',
      before: { onSite: 'yes', amount: 15, amountNote: null, unit: 'boxes', byName: 'Test Sara', at: '2027-01-02T11:10:00.000Z' },
      after: { onSite: 'yes', amount: 12, amountNote: null, unit: 'boxes' },
      byName: 'Test Keeper',
      typedAt: '2027-01-02T11:02:00.000Z',
      at: NOW,
      via: 'web',
      kept: false,
    };
    const s = server(() => ({
      status: 200,
      json: {
        row: { id: R1, onSite: 'yes', amount: 15, amountNote: null, amountUnit: 'boxes', clashes: [line] },
        outcomes: [{ part: 'on_site', outcome: 'not_kept', stands: { values: line.before, byName: 'Test Sara', at: '2027-01-02T11:10:00.000Z' } }],
        may: ['keep'],
      },
    }));
    expect(await uploadSheetChange(PATCH, deps(p, s.fetch))).toBe('done');
    expect(p.sheet()[0].clashes).toEqual([line]);
    // The phone added nothing up and decided nothing: 12 and 15 are both there, as the server sent them.
    expect(p.sheet()[0].clashes.map((c) => [c.after?.amount, c.before?.amount])).toEqual([[12, 15]]);
    // A later answer without lines clears them; so does the day passing.
    expect(p.sheet(Date.parse(NOW) + 25 * 60 * 60 * 1000)[0].clashes).toEqual([]);
    await p.run(sheetClashStatements(M, [{ id: R1, clashes: [] }], NOW));
    expect(p.sheet()[0].clashes).toEqual([]);
  });

  it('a read of the sheet replaces the clash lines this phone held with the ones the server lists now', async () => {
    const p = phone();
    const line = { id: 'c2', rowId: R1, part: 'needed', before: null, after: { needed: true }, byName: 'Test Sara', typedAt: NOW, at: NOW, via: 'web', kept: false };
    await p.run(sheetClashStatements(M, [{ id: R1, clashes: [line] }, { id: 'another-row', clashes: [] }], NOW));
    expect(p.sheet()[0].clashes).toEqual([line]);
    expect(p.all(SHEET_SAID_SQL, M)).toHaveLength(1);
    await p.run(sheetClashStatements(M, [], NOW));
    expect(p.all(SHEET_SAID_SQL, M)).toHaveLength(0);
  });

  it('a part typed again while the request was on its way keeps waiting, and has now seen what the server holds', async () => {
    const p = phone();
    await p.type({ amount: '12' }, '2027-01-02T11:00:00.000Z');
    const s = server(() => saved('on_site'));
    const slow: SheetUploadDeps['fetch'] = async (url, init) => {
      const res = await s.fetch(url, init);
      await p.type({ amount: '13' }, '2027-01-02T11:30:00.000Z');
      return res;
    };
    expect(await uploadSheetChange(PATCH, deps(p, slow))).toBe('done');
    const [note] = typedPartsOf(p.all(SHEET_TYPED_SQL, M));
    expect(note).toMatchObject({ part: 'on_site', typedAt: '2027-01-02T11:30:00.000Z', seen: { onSite: 'yes', amount: 15, amountNote: null } });
    // Its own entry in the queue then sends it.
    expect(await uploadSheetChange(PATCH, deps(p, s.fetch))).toBe('done');
    expect(s.bodies[1].onSite).toMatchObject({ amount: 13, typedAt: '2027-01-02T11:30:00.000Z' });
    expect(p.sheet()[0].waiting).toEqual([]);
  });
});
