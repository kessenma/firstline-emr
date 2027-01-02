// Round 2 on the phone's record: the rows of a drip and of the handoff, and what the After tab,
// the Summary, the Missing list, the hand-over screen, the controlled-drug log and the limit
// check's block say about them (utils/anesthesia: rows.ts, recordView.ts, after.ts, running.ts,
// controlledDrugs.ts, limitGaps.ts).
//
// Every person is made up and every rate is a test value: no number stands for a real regimen.
import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  DRUG_LIST,
  LOAD_CALC_TABLE,
  missingList,
  templateByKey,
  validateHandoffFields,
  validateInfusionStepFields,
  type Author,
} from '@firstline/shared/anesthesia';
import { anesCase, at, dose, event, handoff, infusionStep, iso, record } from '@firstline/shared/anesthesia/testing';
import { afterMissing, afterView, handoverSummary, recoveryRoundLine } from '../anesthesia/after';
import { controlledLineText, controlledLog, controlledMissing } from '../anesthesia/controlledDrugs';
import { dripsLeftOutLine } from '../anesthesia/limitGaps';
import { BUILT_IN_LISTS } from '../anesthesia/lists';
import { phoneRecordLines, replaceFormFor } from '../anesthesia/recordView';
import {
  ENTRY_TABLE_NAMES,
  entriesSql,
  entryTableOf,
  handoffStatement,
  handoffsFromRows,
  infusionStepStatement,
  infusionStepsFromRows,
  strikeStatement,
  type EntryStamp,
  type PhoneHandoff,
  type PhoneInfusionStep,
  type Statement,
} from '../anesthesia/rows';
import { runningNow } from '../anesthesia/running';
import { markersFromRows, markersOnMission } from '../myCases/leadMarkers';
import { leadLabelOf } from '@firstline/shared/my-cases';

/** A made-up id in the form the server takes, from one digit. */
const madeUpId = (d: string) => [d.repeat(8), d.repeat(4), `4${d.repeat(3)}`, `8${d.repeat(3)}`, d.repeat(12)].join('-');
const DRIP = madeUpId('1');
const STEP = madeUpId('2');
const RECEIVER = madeUpId('3');
/** A lead's label, from the one file that spells it. */
const LEAD = leadLabelOf([{ userId: 'user-lina', role: 'anesthesia_lead' }], 'user-lina')!;
const author: Author = { id: 'user-1', name: 'Dr Test', deviceId: 'device-1' };

function rowOf(s: Statement): Record<string, unknown> {
  const m = /^INSERT INTO (\w+) \(([^)]+)\) VALUES \(([^)]+)\)$/.exec(s.sql);
  if (!m) throw new Error(`not an insert: ${s.sql}`);
  const names = m[2]!.split(', ');
  expect(s.params).toHaveLength(names.length);
  return Object.fromEntries(names.map((n, i) => [n, s.params[i]]));
}
const tableOf = (s: Statement) => /^(?:INSERT INTO|UPDATE) (\w+)/.exec(s.sql)?.[1];
const stamp = (id: string, over: Partial<EntryStamp> = {}): EntryStamp => ({
  id,
  caseId: 'case-1',
  patientId: 'patient-1',
  happenedAt: iso('14:05'),
  author,
  nowIso: iso('14:06'),
  ...over,
});
const extras = { receivedAt: iso('14:59'), replaces: null, addendum: false };
const phoneStep = (...args: Parameters<typeof infusionStep>): PhoneInfusionStep => ({ ...infusionStep(...args), ...extras });
const phoneHandoff = (...args: Parameters<typeof handoff>): PhoneHandoff => ({ ...handoff(...args), ...extras });

describe('the rows of a drip', () => {
  test('the two tables are entry tables like the others: read by case, struck, never deleted', () => {
    expect(ENTRY_TABLE_NAMES.infusionSteps).toBe('case_infusion_steps');
    expect(ENTRY_TABLE_NAMES.handoffs).toBe('case_handoffs');
    expect(entryTableOf('case_infusion_steps')).toBe('infusionSteps');
    expect(entryTableOf('case_handoffs')).toBe('handoffs');
    expect(entriesSql('infusionSteps')).toBe('SELECT * FROM case_infusion_steps WHERE case_id = ?');
    expect(entriesSql('handoffs')).toBe('SELECT * FROM case_handoffs WHERE case_id = ?');
    const strike = strikeStatement('infusionSteps', STEP, { status: 'entered_in_error', struckAt: iso('14:40'), struckByName: 'Dr Test' });
    expect(tableOf(strike)).toBe('case_infusion_steps');
    expect(strike.sql.startsWith('UPDATE ')).toBe(true);
    const source = readFileSync(join(__dirname, '..', 'anesthesia', 'rows.ts'), 'utf8');
    expect(/\bDELETE\s+FROM\b/i.test(source.replace(/\/\/.*$/gm, ''))).toBe(false);
  });

  test('a start carries its own id as the drip id, and the rate and unit exactly as typed', () => {
    const write = infusionStepStatement(stamp(DRIP), { step: 'start', drug: 'Test drug', drugKey: null, strength: '1 mg/mL', route: 'IV', rate: 0.0125, rateUnit: 'mcg/kg/min' });
    expect(tableOf(write)).toBe('case_infusion_steps');
    const row = rowOf(write);
    expect(row).toMatchObject({
      id: DRIP,
      infusion_id: DRIP,
      case_id: 'case-1',
      patient_id: 'patient-1',
      step: 'start',
      drug: 'Test drug',
      strength: '1 mg/mL',
      route: 'IV',
      rate: 0.0125,
      rate_unit: 'mcg/kg/min',
      total: null,
      total_unit: null,
      total_source: null,
      status: 'final',
      addendum: 0,
    });
    // The server's own reading of the same row takes it.
    expect(validateInfusionStepFields(row)).toMatchObject({ ok: true, value: { step: 'start', infusionId: DRIP, rate: 0.0125, rateUnit: 'mcg/kg/min' } });
  });

  test('a change of rate and a stop name the drip; a stop has no rate', () => {
    const rate = rowOf(infusionStepStatement(stamp(STEP), { step: 'rate', infusionId: DRIP, drug: 'Test drug', drugKey: null, strength: null, route: null, rate: 6, rateUnit: 'ml/h' }));
    expect(rate).toMatchObject({ id: STEP, infusion_id: DRIP, step: 'rate', rate: 6, rate_unit: 'ml/h', total: null });
    expect(validateInfusionStepFields(rate).ok).toBe(true);

    const bare = rowOf(infusionStepStatement(stamp(STEP), { step: 'stop', infusionId: DRIP, drug: 'Test drug', drugKey: null, strength: null, route: null, total: null }));
    expect(bare).toMatchObject({ step: 'stop', rate: null, rate_unit: null, total: null, total_unit: null, total_source: null });
    expect(validateInfusionStepFields(bare).ok).toBe(true);
  });

  test('a stop keeps its total as entered and says typed or taken', () => {
    const value = { step: 'stop' as const, infusionId: DRIP, drug: 'Test drug', drugKey: null, strength: null, route: null };
    const typed = rowOf(infusionStepStatement(stamp(STEP), { ...value, total: { amount: 40, unit: 'mg', source: 'typed' } }));
    expect(typed).toMatchObject({ total: 40, total_unit: 'mg', total_source: 'typed' });
    expect(validateInfusionStepFields(typed)).toMatchObject({ ok: true, value: { total: 40, totalUnit: 'mg', totalSource: 'typed' } });
    const taken = rowOf(infusionStepStatement(stamp(STEP), { ...value, total: { amount: 31.5, unit: 'ml', source: 'taken' } }));
    expect(taken).toMatchObject({ total: 31.5, total_unit: 'ml', total_source: 'taken' });
    // A late entry on a signed record is marked as one.
    expect(rowOf(infusionStepStatement(stamp(STEP, { addendum: true }), { ...value, total: null })).addendum).toBe(1);
  });

  test('rows read back as they are stored; a row this build cannot read is left out, not guessed', () => {
    const base = { case_id: 'case-1', happened_at: iso('14:00'), entered_at: iso('14:00'), author_name: 'Dr Test', status: 'final' };
    const steps = infusionStepsFromRows([
      { ...base, id: 'a', infusion_id: 'a', step: 'start', drug: 'Test drug', rate: 0.0125, rate_unit: 'mg/h' },
      { ...base, id: 'b', infusion_id: 'a', step: 'stop', drug: 'Test drug', total: 3, total_unit: 'ml', total_source: 'taken' },
      { ...base, id: 'c', infusion_id: 'a', step: 'pause', drug: 'Test drug' },
      { ...base, id: 'd', infusion_id: null, step: 'rate', drug: 'Test drug', rate: 1, rate_unit: 'ml/h' },
      { ...base, id: 'e', infusion_id: 'a', step: 'stop', drug: 'Test drug', total: 3, total_unit: 'ml', total_source: 'worked_out' },
    ]);
    expect(steps.map((s) => s.id)).toEqual(['a', 'b', 'e']);
    expect(steps[0]).toMatchObject({ infusionId: 'a', step: 'start', rate: 0.0125, rateUnit: 'mg/h', total: null, totalSource: null });
    expect(steps[1]).toMatchObject({ step: 'stop', rate: null, total: 3, totalUnit: 'ml', totalSource: 'taken' });
    // A source this build does not know is not read as typed or taken.
    expect(steps[2]!.totalSource).toBeNull();
  });
});

describe('the row of a handoff', () => {
  test('the place with the label it was shown with; an account and a role only beside a name', () => {
    const write = handoffStatement(stamp(STEP), {
      wentTo: 'recovery_area',
      wentToLabel: 'Recovery area',
      wentToNote: ' bed 3 ',
      receiverUserId: RECEIVER,
      receiverName: ' Nurse Made-up ',
      receiverRole: ' recovery nurse ',
    });
    expect(tableOf(write)).toBe('case_handoffs');
    const row = rowOf(write);
    expect(row).toMatchObject({
      went_to: 'recovery_area',
      went_to_label: 'Recovery area',
      went_to_note: 'bed 3',
      receiver_user_id: RECEIVER,
      receiver_name: 'Nurse Made-up',
      receiver_role: 'recovery nurse',
      status: 'final',
    });
    expect(validateHandoffFields(row).ok).toBe(true);

    const nobody = rowOf(handoffStatement(stamp(STEP), { wentTo: 'home', wentToLabel: 'Home', wentToNote: null, receiverUserId: RECEIVER, receiverName: ' ', receiverRole: 'nurse' }));
    expect(nobody).toMatchObject({ went_to: 'home', receiver_user_id: null, receiver_name: null, receiver_role: null });
    expect(validateHandoffFields(nobody).ok).toBe(true);
  });

  test('rows read back as stored; a row without a place is left out', () => {
    const base = { case_id: 'case-1', happened_at: iso('15:00'), entered_at: iso('15:00'), author_name: 'Dr Test', status: 'final' };
    const read = handoffsFromRows([
      { ...base, id: 'h1', went_to: 'ward', went_to_label: 'Ward', receiver_name: 'Nurse Made-up', receiver_role: 'ward nurse' },
      { ...base, id: 'h2', went_to: null, went_to_label: 'Ward' },
    ]);
    expect(read.map((h) => h.id)).toEqual(['h1']);
    expect(read[0]).toMatchObject({ wentTo: 'ward', wentToLabel: 'Ward', wentToNote: null, receiverUserId: null, receiverName: 'Nurse Made-up', receiverRole: 'ward nurse' });
  });
});

describe('the record as the Summary reads it', () => {
  test('each step of a drip and the handoff are lines of their own, in the web record’s words, and can be struck', () => {
    const lines = phoneRecordLines({
      record: record(),
      infusionSteps: [
        phoneStep('start', 'Test drug', '14:00', { id: 'd1', rate: 12, rateUnit: 'ml/h', route: 'IV' }),
        { ...phoneStep('rate', 'Test drug', '14:30', { infusionId: 'd1', rate: 6, rateUnit: 'ml/h' }), receivedAt: null },
        { ...phoneStep('stop', 'Test drug', '15:30', { infusionId: 'd1', total: 12, totalUnit: 'ml', totalSource: 'taken' }), addendum: true },
      ],
      handoffs: [phoneHandoff('Ward', '15:40', { receiverUserId: 'user-lina', receiverName: 'Dr Lina Made-up', receiverRole: 'anesthetist' })],
      leads: [{ userId: 'user-lina', role: 'anesthesia_lead' }],
    });
    expect(lines.map((l) => `${l.table}: ${l.text}`)).toEqual([
      'infusionSteps: Drip started: Test drug 12 ml/h · IV',
      'infusionSteps: Drip rate changed: Test drug 6 ml/h',
      'infusionSteps: Drip stopped: Test drug · total 12 ml (taken)',
      `handoffs: After the case: Went to Ward. Taken over by Dr Lina Made-up (${LEAD}), anesthetist.`,
    ]);
    expect(LEAD.length).toBeGreaterThan(3);
    expect(lines[1]!.marks).toEqual(['Waiting to sync']);
    expect(lines[2]!.marks).toEqual(['Late entry']);
    // No form of the Summary replaces these: a drip step is struck, a handoff is replaced from the After tab.
    expect(lines.map((l) => replaceFormFor(l))).toEqual([null, null, null, null]);
  });

  test('a struck step stays on the record, struck through', () => {
    const [line] = phoneRecordLines({
      record: record(),
      infusionSteps: [phoneStep('start', 'Test drug', '14:00', { id: 'd1', rate: 12, rateUnit: 'ml/h', status: 'entered_in_error', struckAt: iso('14:10'), struckByName: 'Dr Test' })],
    });
    expect(line).toMatchObject({ struck: true, struckNote: 'Struck through by Dr Test at 14:10' });
  });

  test('a lead’s label is only for a marker held on the case’s own mission', () => {
    const markers = markersFromRows([
      { mission_id: 'mission-1', scope_key: 'mission-1', user_id: 'user-lina', role: 'anesthesia_lead' },
      { mission_id: 'mission-2', scope_key: 'mission-2', user_id: 'user-omar', role: 'anesthesia_lead' },
    ]);
    expect(markersOnMission(markers, 'mission-1')).toEqual([{ userId: 'user-lina', role: 'anesthesia_lead' }]);
    expect(markersOnMission(markers, null)).toEqual([]);
  });
});

describe('after anesthesia end, with drips and the handoff', () => {
  const ended = record({ events: [event('anesthesia_start', '14:00'), event('anesthesia_end', '14:50')] });
  const runningDrip = [infusionStep('start', 'Test drug', '14:10', { id: 'd1', rate: 12, rateUnit: 'ml/h' })];
  const stopped = [...runningDrip, infusionStep('stop', 'Test drug', '14:40', { infusionId: 'd1', total: 6, totalUnit: 'ml', totalSource: 'typed' })];

  test('a drip with no stop at "Anesthesia end" is named on the Missing list; a stop ends that', () => {
    // The shared list says it (for a short case and an operation, on the phone and the web), so
    // the After part's own lines do not say it a second time. It never reads "running".
    const listed = (infusionSteps: typeof runningDrip, rec = ended) =>
      missingList({ anesCase: anesCase(), template: templateByKey('spinal')!, record: rec, drugs: DRUG_LIST, weightKg: 60, nowMs: at('15:10'), infusionSteps }).map((m) => m.text);
    expect(listed(runningDrip)).toContain('Test drug drip: no stop charted, started 14:10');
    expect(listed(stopped).some((line) => /drip/i.test(line))).toBe(false);
    expect(afterMissing(ended, [], {}).some((m) => /drip|running/i.test(m.text))).toBe(false);
    // While the case runs a drip with no stop is no gap, and the After part has no Missing lines at all.
    const running = record({ events: [event('anesthesia_start', '14:00')] });
    expect(listed(runningDrip, running).some((line) => /drip/i.test(line))).toBe(false);
    expect(afterMissing(running, [], { handoffs: [] })).toEqual([]);
  });

  test('no handoff that counts is a Missing line; one that is struck does not count', () => {
    const text = (handoffs: ReturnType<typeof handoff>[]) => afterMissing(ended, [], { handoffs }).map((m) => m.text);
    expect(text([])).toContain('Where the patient went is not charted');
    expect(text([handoff('Ward', '15:00')])).not.toContain('Where the patient went is not charted');
    expect(text([handoff('Ward', '15:00', { status: 'entered_in_error' })])).toContain('Where the patient went is not charted');
    // A caller that does not hand the handoffs over (the first round's screens) gets no such line.
    expect(afterMissing(ended, []).map((m) => m.key)).toEqual(['recovery_note']);
  });

  test('the handover summary carries a drip with no stop, a stopped one with its total, and the handoff', () => {
    const input = {
      operation: 'Made-up operation',
      technique: 'General',
      record: ended,
      infusionSteps: [...stopped, infusionStep('start', 'Other test drug', '14:20', { id: 'd2', rate: 3, rateUnit: 'mcg/kg/min' })],
      handoffs: [handoff('Ward', '15:00', { status: 'entered_in_error' }), handoff('Recovery area', '15:05', { receiverName: 'Nurse Made-up', receiverRole: 'recovery nurse' })],
      nowMs: at('15:10'),
    };
    const summary = handoverSummary(input);
    // After the end nobody here knows that it runs: no "running", and no minutes that count on.
    expect(summary).toContain('Other test drug drip: no stop charted, started 14:20');
    expect(summary.some((line) => /running/.test(line))).toBe(false);
    expect(handoverSummary({ ...input, nowMs: at('23:10') })).toEqual(summary);
    // While the case runs it is read as running, with its rate and how long.
    const during = handoverSummary({ ...input, record: record({ events: [event('anesthesia_start', '14:00')] }) });
    expect(during).toContain('Drip still running: Other test drug · 3 mcg/kg/min · running 50 min');
    expect(summary).toContain('Test drug (drip): 6 ml (typed)');
    expect(summary[summary.length - 1]).toBe('Went to Recovery area. Taken over by Nurse Made-up, recovery nurse.');
    // Without drips and a handoff it reads as before.
    expect(handoverSummary({ operation: 'Made-up operation', technique: '', record: ended }).some((l) => /drip|Went to/i.test(l))).toBe(false);
  });

  test('the recovery round timer counts with the mission’s minutes; the built-in number is the default', () => {
    // Anesthesia end 14:50, no round since. At 15:00: 5 min left of 15, 20 min left of 30.
    expect(recoveryRoundLine(afterView(ended, at('15:00')))).toBe('Next round in 5 min');
    expect(recoveryRoundLine(afterView(ended, at('15:00'), 30))).toBe('Next round in 20 min');
    expect(recoveryRoundLine(afterView(ended, at('15:00'), 5))).toBe('Round due 5 min ago');
  });
});

describe('what is running, for the person taking over', () => {
  test('a running drip is listed with its rate and time; a stopped one is a total under its own unit', () => {
    const running = runningNow({
      anesCase: anesCase({ technique: 'Spinal' }),
      template: templateByKey('spinal')!,
      record: record({ events: [event('anesthesia_start', '14:00')] }),
      drugs: DRUG_LIST,
      infusionSteps: [
        infusionStep('start', 'Test drug', '14:10', { id: 'd1', rate: 12, rateUnit: 'ml/h' }),
        infusionStep('start', 'Other test drug', '14:12', { id: 'd2', rate: 1, rateUnit: 'ml/h' }),
        infusionStep('stop', 'Other test drug', '14:30', { infusionId: 'd2', total: 2, totalUnit: 'mg', totalSource: 'typed' }),
      ],
      nowMs: at('14:52'),
    });
    expect(running.now).toContain('Drip: Test drug · 12 ml/h · running 42 min');
    expect(running.now.some((l) => l.includes('Other test drug'))).toBe(false);
    expect(running.totals).toEqual(['Other test drug (drip) 2 mg (typed)']);
  });

  test('after the end a drip with no stop is not read as running, and no minutes count', () => {
    const input = {
      anesCase: anesCase({ technique: 'Spinal' }),
      template: templateByKey('spinal')!,
      record: record({ events: [event('anesthesia_start', '14:00'), event('anesthesia_end', '14:50')] }),
      drugs: DRUG_LIST,
      infusionSteps: [infusionStep('start', 'Test drug', '14:10', { id: 'd1', rate: 12, rateUnit: 'ml/h' })],
    };
    const lines = runningNow({ ...input, nowMs: at('14:52') }).now.filter((l) => /drip/i.test(l));
    expect(lines).toEqual(['Test drug drip: no stop charted, started 14:10']);
    expect(runningNow({ ...input, nowMs: at('19:52') }).now.filter((l) => /drip/i.test(l))).toEqual(lines);
  });
});

describe('a drip of a controlled drug', () => {
  const drugs = BUILT_IN_LISTS.drugs;
  // Test values: 1 ml/h, totals of 3 and 4.
  const drip = [
    infusionStep('start', 'Ketamine', '14:10', { id: 'd1', drugKey: 'ketamine', rate: 1, rateUnit: 'ml/h' }),
    infusionStep('stop', 'Ketamine', '14:40', { infusionId: 'd1', drugKey: 'ketamine', total: 3, totalUnit: 'ml', totalSource: 'typed' }),
  ];

  test('its entered total joins the drug’s line, marked "drip", and is never added to given', () => {
    const lines = controlledLog({ doses: [dose('Ketamine', 100, 'mg', '14:05', { drugKey: 'ketamine' })], log: [], drugs, infusionSteps: drip });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ drug: 'Ketamine', unit: 'mg', given: 100, drip: '3 ml (typed)', leftOver: null });
    expect(controlledLineText(lines[0]!)).toBe('drawn up not recorded · given 100 mg · drip: 3 ml (typed) · wasted not recorded');
  });

  test('given only as a drip, the drug still gets its line; a second drip adds its own total as typed', () => {
    const second = [
      infusionStep('start', 'Ketamine', '15:00', { id: 'd2', drugKey: 'ketamine', rate: 1, rateUnit: 'ml/h' }),
      infusionStep('stop', 'Ketamine', '15:30', { infusionId: 'd2', drugKey: 'ketamine', total: 4, totalUnit: 'mg', totalSource: 'taken' }),
    ];
    const lines = controlledLog({ doses: [], log: [], drugs, infusionSteps: [...drip, ...second] });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ drug: 'Ketamine', given: 0, drip: '3 ml (typed); 4 mg (taken)' });
    expect(controlledLineText(lines[0]!)).toBe('drawn up not recorded · no dose charted · drip: 3 ml (typed); 4 mg (taken) · wasted not recorded');
    expect(controlledMissing(lines)).toEqual([]);
  });

  test('a drip of a drug that is not controlled adds no line, and a case without drips reads as before', () => {
    expect(controlledLog({ doses: [], log: [], drugs, infusionSteps: [infusionStep('start', 'Test drug', '14:00', { id: 'x', rate: 1, rateUnit: 'ml/h' })] })).toEqual([]);
    const plain = controlledLog({ doses: [dose('Ketamine', 100, 'mg', '14:05', { drugKey: 'ketamine' })], log: [], drugs });
    expect(plain[0]!.drip).toBe('');
    expect(controlledLineText(plain[0]!)).toBe('drawn up not recorded · given 100 mg · wasted not recorded');
  });
});

describe('the local anesthetic limit check and drips', () => {
  // A test value: 1 ml/h. LoAD Calc has a row for lidocaine.
  const lidocaine = (id: string, over = {}) => infusionStep('start', 'Lidocaine', '14:10', { id, drugKey: 'lidocaine', rate: 1, rateUnit: 'ml/h', ...over });

  test('the block says how many drips of a drug in the table it left out', () => {
    expect(dripsLeftOutLine(LOAD_CALC_TABLE, [lidocaine('a')])).toBe('Drips are not counted by this check. 1 drip of a drug in this table is left out.');
    expect(dripsLeftOutLine(LOAD_CALC_TABLE, [lidocaine('a'), lidocaine('b')])).toBe('Drips are not counted by this check. 2 drips of a drug in this table are left out.');
    // A stopped drip is left out just the same; a struck one was never given.
    expect(dripsLeftOutLine(LOAD_CALC_TABLE, [lidocaine('a'), infusionStep('stop', 'Lidocaine', '14:40', { infusionId: 'a', drugKey: 'lidocaine' })])).toContain('1 drip');
    expect(dripsLeftOutLine(LOAD_CALC_TABLE, [lidocaine('a', { status: 'entered_in_error' })])).toBeNull();
  });

  test('no line while the check is off or for a drug the table has no row for', () => {
    expect(dripsLeftOutLine(null, [lidocaine('a')])).toBeNull();
    expect(dripsLeftOutLine(LOAD_CALC_TABLE, [infusionStep('start', 'Test drug', '14:10', { id: 'x', rate: 1, rateUnit: 'ml/h' })])).toBeNull();
    expect(dripsLeftOutLine(LOAD_CALC_TABLE, [])).toBeNull();
  });

  test('the shared limits file is the one this phase started from', () => {
    // The first 16 hex digits of its SHA-256 and its length in bytes, as on main when the branch was cut,
    // then as the languages work left it (its sentences marked for translation; no number changed,
    // limits.test.ts pins each number).
    const bytes = readFileSync(join(__dirname, '..', '..', '..', '..', '..', 'packages', 'shared', 'src', 'anesthesia', 'localAnestheticLimits.ts'));
    expect(bytes.length).toBe(26812);
    expect(createHash('sha256').update(bytes).digest('hex').slice(0, 16)).toBe('b78ff20c153d13af');
  });
});
