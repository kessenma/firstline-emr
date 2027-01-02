// Who is charting, the organization's lists, the controlled-drug log and the limit-table choice
// (utils/anesthesia: charting.ts, lists.ts, controlledDrugs.ts, limitChoice.ts).
import {
  CHARTING_TAKEN_OVER,
  DRUG_LIST,
  LOAD_CALC_TABLE,
  STATPEARLS_TABLE,
  TEMPLATES,
  type Author,
} from '@firstline/shared/anesthesia';
import { dose, iso } from '@firstline/shared/anesthesia/testing';
import {
  afterHandoverLine,
  authorOnCase,
  chartingView,
  handoverHolder,
  lastChartingChange,
  staffChangeForHandover,
  takeOverHolder,
} from '../anesthesia/charting';
import {
  controlledEntryText,
  controlledLineText,
  controlledLog,
  controlledMissing,
  emptyControlledDraft,
  isControlledDose,
  readControlledDraft,
} from '../anesthesia/controlledDrugs';
import {
  NO_LIMIT_CHOICE,
  currentLimitChoice,
  limitChoiceLine,
  limitSourceLines,
  pickedLine,
} from '../anesthesia/limitChoice';
import {
  BUILT_IN_CONTROLLED_KEYS,
  BUILT_IN_LISTS,
  CONTROLLED_MARKS_NOTE,
  drugIn,
  resolveLists,
  templateDrugsIn,
  templateFor,
} from '../anesthesia/lists';
import { caseFromRow, eventsFromRows, staffFromRows, type PhoneCase, type PhoneControlledDrug } from '../anesthesia/rows';

const me: Author = { id: 'user-1', name: 'Dr Amira Haddad', deviceId: 'device-1' };

function phoneCase(over: Record<string, unknown> = {}): PhoneCase {
  return caseFromRow({
    id: 'case-1',
    patient_id: 'patient-1',
    staffing_mode: 'provider',
    status: 'running',
    charting_user_id: 'user-1',
    charting_user_name: 'Dr Amira Haddad',
    charting_device_id: 'device-1',
    charting_since: iso('14:00'),
    ...over,
  })!;
}

describe('who is charting', () => {
  test('this account on this phone: charting, with nothing to say', () => {
    expect(chartingView(phoneCase(), me)).toEqual({ state: 'mine', holderName: 'Dr Amira Haddad', line: null });
  });

  test('someone else on another device: read-only here, and the line says who and since when', () => {
    const view = chartingView(phoneCase({ charting_user_id: 'user-2', charting_user_name: 'Dr Yusuf Karimi', charting_device_id: 'device-2' }), me);
    expect(view.state).toBe('other');
    expect(view.holderName).toBe('Dr Yusuf Karimi');
    expect(view.line).toMatch(/^Dr Yusuf Karimi is charting this case on another device since \d\d:\d\d\.$/);
  });

  test('the same account on another device is still someone else charting', () => {
    const view = chartingView(phoneCase({ charting_device_id: 'device-2' }), me);
    expect(view.state).toBe('other');
    expect(view.line).toMatch(/^You are charting this case on another device/);
  });

  test('another account on this phone (after a handover here)', () => {
    const view = chartingView(phoneCase({ charting_user_id: 'user-2', charting_user_name: 'Dr Yusuf Karimi' }), me);
    expect(view.state).toBe('other');
    expect(view.line).toMatch(/^Dr Yusuf Karimi is charting this case since/);
    expect(view.line).not.toContain('another device');
  });

  test('a case nobody has charted yet, and a signed case', () => {
    const nobody = chartingView(phoneCase({ charting_user_id: null, charting_user_name: null, charting_device_id: null, charting_since: null }), me);
    expect(nobody).toEqual({ state: 'nobody', holderName: null, line: 'Nobody is charting this case yet.' });
    expect(chartingView(phoneCase({ status: 'signed' }), me).state).toBe('signed');
  });

  test('taking over and handing over write who charts, on this phone', () => {
    expect(takeOverHolder(me)).toEqual({ userId: 'user-1', userName: 'Dr Amira Haddad', deviceId: 'device-1' });
    expect(handoverHolder({ userId: 'user-2', name: ' Dr Yusuf Karimi ' }, me)).toEqual({ userId: 'user-2', userName: 'Dr Yusuf Karimi', deviceId: 'device-1' });
    expect(handoverHolder({ userId: null, name: 'Nurse Rana Aziz' }, me)).toEqual({ userId: null, userName: 'Nurse Rana Aziz', deviceId: 'device-1' });
  });

  test('after a handover to a typed name on this phone, entries say whose sign-in was used', () => {
    const c = phoneCase({ charting_user_id: null, charting_user_name: 'Nurse Rana Aziz' });
    expect(authorOnCase(me, c).name).toBe("Nurse Rana Aziz (on Dr Amira Haddad's sign-in)");
    expect(authorOnCase(me, c).id).toBe('user-1');
    // Charting myself, or a typed name on another phone: my own name.
    expect(authorOnCase(me, phoneCase())).toBe(me);
    expect(authorOnCase(me, phoneCase({ charting_user_id: null, charting_user_name: 'Nurse Rana Aziz', charting_device_id: 'device-2' }))).toBe(me);
  });

  test('what the person reads after handing over', () => {
    expect(afterHandoverLine({ userId: 'user-2', name: 'Dr Yusuf Karimi' }, me)).toContain('Dr Yusuf Karimi is charting now. On this phone Dr Yusuf Karimi signs in to continue');
    // A typed name: the case itself says whose name entries carry (anesthesiaChartingAs.test.ts).
    expect(afterHandoverLine({ userId: null, name: 'Nurse Rana Aziz' }, me)).toBeNull();
  });

  test('the latest change of who charts, as the server recorded it', () => {
    const events = eventsFromRows([
      { id: 'a', happened_at: iso('14:10'), kind: CHARTING_TAKEN_OVER, detail: 'Dr B took over charting from Dr A' },
      { id: 'b', happened_at: iso('14:30'), kind: CHARTING_TAKEN_OVER, detail: 'Dr C took over charting from Dr B' },
    ]);
    expect(lastChartingChange(events)?.detail).toBe('Dr C took over charting from Dr B');
    // A handover after it is the newer change, so that is the one to read.
    const handed = eventsFromRows([{ id: 'c', happened_at: iso('14:40'), kind: 'charting_handover', detail: 'Dr C handed charting to Dr D' }]);
    expect(lastChartingChange([...events, ...handed])?.detail).toBe('Dr C handed charting to Dr D');
    // Notes and steps are not changes of who charts.
    expect(lastChartingChange(eventsFromRows([{ id: 'n', happened_at: iso('14:50'), kind: 'note', detail: 'x' }]))).toBeNull();
    expect(lastChartingChange([])).toBeNull();
  });

  test('a handover closes the staff row of the person charting, and only theirs', () => {
    const staff = staffFromRows([
      { id: 's1', role: 'surgeon', user_id: 'user-9', name: 'Dr Surgeon', from_at: iso('14:00') },
      { id: 's2', role: 'anesthesia_provider', user_id: 'user-1', name: 'Dr Amira Haddad', from_at: iso('14:00') },
    ]);
    expect(staffChangeForHandover(phoneCase(), staff)).toEqual({ closeId: 's2', role: 'anesthesia_provider' });
    // By name, for a person charting without an account.
    const typed = staffFromRows([{ id: 's3', role: 'watcher', name: 'nurse rana aziz', from_at: iso('14:00') }]);
    expect(staffChangeForHandover(phoneCase({ staffing_mode: 'surgeon_led', charting_user_id: null, charting_user_name: 'Nurse Rana Aziz' }), typed)).toEqual({
      closeId: 's3', role: 'watcher',
    });
    // The surgeon's account charts for someone else, a row already closed, or a local-only case: staff rows stay.
    expect(staffChangeForHandover(phoneCase({ charting_user_id: 'user-9', charting_user_name: 'Dr Surgeon' }), staff)).toEqual({ closeId: null, role: null });
    const closed = staffFromRows([{ id: 's2', role: 'anesthesia_provider', user_id: 'user-1', name: 'Dr Amira Haddad', from_at: iso('14:00'), until_at: iso('14:20') }]);
    expect(staffChangeForHandover(phoneCase(), closed)).toEqual({ closeId: null, role: null });
    expect(staffChangeForHandover(phoneCase({ staffing_mode: 'local_only' }), staff)).toEqual({ closeId: null, role: null });
  });
});

describe('the organization’s templates and drug list', () => {
  test('none of its own: the built-in lists, marked as drafts', () => {
    const lists = resolveLists([], undefined);
    expect(lists.builtInTemplates).toBe(true);
    expect(lists.builtInDrugs).toBe(true);
    expect(lists.templates).toBe(TEMPLATES);
    expect(lists.drugs.map((d) => d.key)).toEqual(DRUG_LIST.map((d) => d.key));
    expect(BUILT_IN_LISTS.drugs).toHaveLength(DRUG_LIST.length);
  });

  test('built-in controlled marks: ketamine, morphine and fentanyl, and nothing else', () => {
    expect(BUILT_IN_CONTROLLED_KEYS).toEqual(['ketamine', 'morphine', 'fentanyl']);
    expect(BUILT_IN_LISTS.drugs.filter((d) => d.controlled).map((d) => d.key).sort()).toEqual(['fentanyl', 'ketamine', 'morphine']);
    expect(CONTROLLED_MARKS_NOTE).toBe('Which drugs count differs by country. Your organization sets the marks.');
  });

  test('its own rows: active ones only, in its order, with its own marks', () => {
    const lists = resolveLists(
      [
        { id: 't2', key: 'hand', name: 'Hand block', steps: '["anesthesia_start","anesthesia_end"]', drug_buttons: '["lido","keta"]', reminders: '[]', active: 1, position: 2 },
        { id: 't1', key: 'short', name: 'Short case', steps: '[]', drug_buttons: '[]', reminders: '[]', active: 1, position: 1 },
        { id: 't3', key: 'old', name: 'Retired', active: 0, position: 0 },
      ],
      [
        { id: 'd1', key: 'keta', name: 'Ketamine', unit: 'mg', route: 'IV', controlled: 1, active: 1, position: 2 },
        { id: 'd2', key: 'lido', name: 'Lidocaine', unit: 'mg', route: 'Local', controlled: 0, active: true, position: 1 },
        { id: 'd3', key: 'gone', name: 'Old drug', unit: 'mg', route: 'IV', active: 0 },
        { id: 'd4', key: 'nounit', name: 'Broken', route: 'IV', active: 1 },
      ],
    );
    expect(lists.builtInTemplates).toBe(false);
    expect(lists.builtInDrugs).toBe(false);
    expect(lists.templates.map((t) => t.key)).toEqual(['short', 'hand']);
    expect(lists.drugs.map((d) => [d.key, d.controlled])).toEqual([['lido', false], ['keta', true]]);
    expect(templateDrugsIn(lists, lists.templates[1]).map((d) => d.name)).toEqual(['Lidocaine', 'Ketamine']);
    expect(drugIn(lists, 'keta')?.name).toBe('Ketamine');
    expect(drugIn(lists, null)).toBeUndefined();
  });

  test('a case keeps its template when the list no longer has it; an unknown one invents no steps', () => {
    const lists = resolveLists([{ id: 't1', key: 'short', name: 'Short case', active: 1 }], []);
    expect(templateFor(lists, 'short').name).toBe('Short case');
    expect(templateFor(lists, 'spinal').key).toBe('spinal');
    expect(templateFor(lists, 'never_existed')).toEqual({ key: 'never_existed', name: 'No template', steps: [], drugButtons: [], reminders: [] });
  });
});

describe('the controlled-drug log', () => {
  const drugs = BUILT_IN_LISTS.drugs;
  const logEntry = (over: Partial<PhoneControlledDrug>): PhoneControlledDrug => ({
    id: `k-${Math.round((over.drawnUp ?? 0) + (over.wasted ?? 0))}-${over.unit ?? 'mg'}`,
    caseId: 'case-1',
    happenedAt: iso('14:50'),
    enteredAt: iso('14:50'),
    authorId: 'user-1',
    authorName: 'Dr Amira Haddad',
    deviceId: 'device-1',
    status: 'final',
    struckAt: null,
    struckByName: null,
    receivedAt: null,
    replaces: null,
    addendum: false,
    drug: 'Ketamine',
    drugKey: 'ketamine',
    drawnUp: null,
    wasted: null,
    unit: 'mg',
    witnessUserId: null,
    witnessName: null,
    ...over,
  });
  const doses = [
    dose('Ketamine', 100, 'mg', '14:05', { drugKey: 'ketamine' }),
    dose('Ketamine', 50, 'mg', '14:25', { drugKey: 'ketamine' }),
    dose('Midazolam', 2, 'mg', '14:06', { drugKey: 'midazolam' }),
  ];

  test('which doses count', () => {
    expect(isControlledDose(doses[0], drugs)).toBe(true);
    expect(isControlledDose(doses[2], drugs)).toBe(false);
    // A typed name that is a list drug counts as that drug.
    expect(isControlledDose({ drug: ' morphine ', drugKey: null }, drugs)).toBe(true);
    expect(isControlledDose({ drug: 'Something else', drugKey: null }, drugs)).toBe(false);
  });

  test('given is added up from the doses; drawn up, wasted and witness are what was typed', () => {
    const lines = controlledLog({
      doses,
      log: [logEntry({ drawnUp: 200 }), logEntry({ wasted: 50, witnessName: 'Rana Aziz', witnessUserId: 'user-3' })],
      drugs,
    });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ drug: 'Ketamine', unit: 'mg', drawnUp: 200, given: 150, wasted: 50, witnesses: ['Rana Aziz'], leftOver: 50 });
    expect(controlledLineText(lines[0])).toBe('drawn up 200 mg · given 150 mg · wasted 50 mg · witness: Rana Aziz');
    expect(controlledMissing(lines)).toEqual([]);
  });

  test('a controlled drug given with nothing logged still gets its line', () => {
    const lines = controlledLog({ doses, log: [], drugs });
    expect(lines).toMatchObject([{ drug: 'Ketamine', drawnUp: null, given: 150, wasted: null, leftOver: null }]);
    expect(controlledLineText(lines[0])).toBe('drawn up not recorded · given 150 mg · wasted not recorded');
    // Nothing drawn up was typed, so there is no difference to account for.
    expect(controlledMissing(lines)).toEqual([]);
  });

  test('Missing: waste not recorded when more was drawn up than given; a waste with no witness', () => {
    const open = controlledLog({ doses, log: [logEntry({ drawnUp: 200 })], drugs });
    expect(controlledMissing(open)).toEqual([
      { key: 'controlled_waste:ketamine|mg', text: 'Ketamine: waste not recorded (drawn up 200 mg, given 150 mg)' },
    ]);
    const noWitness = controlledLog({ doses, log: [logEntry({ drawnUp: 200 }), logEntry({ wasted: 50 })], drugs });
    expect(controlledMissing(noWitness)).toEqual([{ key: 'controlled_witness:ketamine|mg', text: 'Ketamine: no witness named for the waste' }]);
    // All of it given: nothing to waste, nothing missing.
    const allGiven = controlledLog({ doses, log: [logEntry({ drawnUp: 150 })], drugs });
    expect(controlledMissing(allGiven)).toEqual([]);
  });

  test('struck doses and struck log lines do not count; units are never converted', () => {
    const lines = controlledLog({
      doses: [...doses, dose('Ketamine', 500, 'mg', '14:30', { drugKey: 'ketamine', status: 'entered_in_error' }), dose('Fentanyl', 50, 'mcg', '14:10', { drugKey: 'fentanyl' })],
      log: [logEntry({ drawnUp: 999, status: 'entered_in_error' }), logEntry({ drug: 'Fentanyl', drugKey: 'fentanyl', drawnUp: 0.1, unit: 'mg' })],
      drugs,
    });
    expect(lines.map((l) => [l.drug, l.unit, l.drawnUp, l.given])).toEqual([
      ['Ketamine', 'mg', null, 150],
      ['Fentanyl', 'mcg', null, 50],
      ['Fentanyl', 'mg', 0.1, 0],
    ]);
  });

  test('a drug someone logged shows even when it is not marked controlled', () => {
    const lines = controlledLog({ doses, log: [logEntry({ drug: 'Midazolam', drugKey: 'midazolam', drawnUp: 5 })], drugs });
    expect(lines.find((l) => l.drugKey === 'midazolam')).toMatchObject({ drawnUp: 5, given: 2, leftOver: 3 });
  });

  test('the form starts empty and says what is missing', () => {
    expect(emptyControlledDraft()).toEqual({ drugKey: null, drug: '', drawnUp: '', wasted: '', unit: '', witness: null });
    expect(readControlledDraft(emptyControlledDraft())).toEqual({
      ok: false,
      errors: ['Choose the drug.', 'Type the amount drawn up, the amount wasted, or both.', 'Choose the unit.'],
    });
    expect(readControlledDraft({ ...emptyControlledDraft(), drug: 'Ketamine', unit: 'mg', drawnUp: 'lots' })).toEqual({
      ok: false,
      errors: ['Drawn up: type a number.'],
    });
    expect(
      readControlledDraft({ drugKey: 'ketamine', drug: 'Ketamine', drawnUp: '', wasted: '2,5', unit: 'mg', witness: { userId: null, name: ' Rana Aziz ' } }),
    ).toEqual({
      ok: true,
      value: { drug: 'Ketamine', drugKey: 'ketamine', drawnUp: null, wasted: 2.5, unit: 'mg', witnessUserId: null, witnessName: 'Rana Aziz' },
    });
    expect(controlledEntryText({ drug: 'Ketamine', drawnUp: 200, wasted: 50, unit: 'mg', witnessName: 'Rana Aziz' })).toBe(
      'Ketamine: drawn up 200 mg, wasted 50 mg, witness Rana Aziz',
    );
  });

  test('typed amounts are read strictly: 2,500 and 2.5.1 are refused, ٢٫٥ is 2.5', () => {
    const base = { ...emptyControlledDraft(), drug: 'Fentanyl', unit: 'mcg' };
    expect(readControlledDraft({ ...base, drawnUp: '2,500' })).toEqual({
      ok: false,
      errors: ['Drawn up: type a plain number, such as 2.5 or 2500, without thousands separators.'],
    });
    expect(readControlledDraft({ ...base, wasted: '2.5.1' })).toEqual({ ok: false, errors: ['Wasted: type a plain number, such as 2.5 or 2500, without thousands separators.'] });
    expect(readControlledDraft({ ...base, drawnUp: '٢٫٥' })).toMatchObject({ ok: true, value: { drawnUp: 2.5, wasted: null } });
    expect(readControlledDraft({ ...base, drawnUp: '2.5', wasted: '2' })).toMatchObject({ ok: true, value: { drawnUp: 2.5, wasted: 2 } });
    expect(readControlledDraft({ ...base, drawnUp: '1e3' })).toEqual({ ok: false, errors: ['Drawn up: type a number.'] });
  });
});

describe('the limit table the organization chose', () => {
  test('no row: the check is off', () => {
    expect(currentLimitChoice(undefined)).toBe(NO_LIMIT_CHOICE);
    expect(currentLimitChoice([]).settings.tableId).toBeNull();
    expect(limitChoiceLine(null)).toBe('Limit check off. An admin chooses the table.');
    expect(pickedLine(NO_LIMIT_CHOICE)).toBeNull();
    expect(limitSourceLines(NO_LIMIT_CHOICE, null)).toEqual([]);
  });

  test('the newest row is in use, compared as moments', () => {
    const choice = currentLimitChoice([
      { id: 'a', table_id: 'load_calc', picked_at: '2026-03-03 09:00:00+00', picked_by_name: 'Dr First' },
      { id: 'b', table_id: 'statpearls', picked_at: '2026-03-03T10:00:00.000Z', picked_by_name: 'Dr Amira Haddad' },
      { id: 'c', table_id: 'load_calc', picked_at: '2026-03-02T23:00:00.000Z' },
    ]);
    expect(choice.settings).toEqual({ tableId: 'statpearls', ownRows: [] });
    expect(choice.pickedByName).toBe('Dr Amira Haddad');
    expect(pickedLine(choice)).toMatch(/^Picked by Dr Amira Haddad on 3 Mar 2026, \d\d:\d\d$/);
    expect(limitChoiceLine(STATPEARLS_TABLE)).toBe(`Limit check on. Table: ${STATPEARLS_TABLE.name}.`);
    expect(limitSourceLines(choice, STATPEARLS_TABLE)).toEqual([`Source: ${STATPEARLS_TABLE.source}`, STATPEARLS_TABLE.sourceUrl]);
    expect(limitSourceLines(choice, LOAD_CALC_TABLE)[0]).toBe(`Source: ${LOAD_CALC_TABLE.source}`);
  });

  test('the newest row may switch the check off again, or carry the organization’s own rows', () => {
    const off = currentLimitChoice([
      { id: 'a', table_id: 'load_calc', picked_at: '2026-03-03T09:00:00.000Z' },
      { id: 'b', table_id: null, picked_at: '2026-03-03T10:00:00.000Z' },
    ]);
    expect(off.settings.tableId).toBeNull();
    const own = currentLimitChoice([
      { id: 'a', table_id: 'own', picked_at: '2026-03-03T09:00:00.000Z', own_rows: '[{"name":"Lidocaine","mgPerKg":"4","maxMg":7}]' },
    ]);
    expect(own.settings).toEqual({ tableId: 'own', ownRows: [{ name: 'Lidocaine', mgPerKg: '4', maxMg: '', epiMgPerKg: '', epiMaxMg: '' }] });
    expect(limitSourceLines(own, { id: 'own', name: 'Our own table', source: '', sourceUrl: null, notes: [], rows: [] })).toEqual([
      "Source: your organization's own table, typed by an admin.",
    ]);
    // A table id this app does not know reads as off, never as some other table.
    expect(currentLimitChoice([{ id: 'x', table_id: 'future_table', picked_at: '2026-03-03T09:00:00.000Z' }]).settings.tableId).toBeNull();
  });
});
