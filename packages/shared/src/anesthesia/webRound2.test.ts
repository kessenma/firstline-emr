// packages/shared/src/anesthesia/webRound2.test.ts
// Round 2 on a case prepared for reading: drips, where the patient went and who took over, the
// short case. The numbers are arbitrary (7, 11, 13…): they stand for "what someone typed", and
// the tests hold that no other number is ever shown.
import { describe, expect, test } from 'bun:test';
import { LEAD_ROLES, MISSION_ROLE_LABELS } from '../my-cases/missionRoleLabels';
import type { CaseControlledDrugRow, CaseHandoffRow, CaseInfusionStepRow, CaseRecordResponse, SurgicalCaseRow } from './api';
import { buildPage, COLUMN_MIN } from './grid';
import { numberAsTyped, type CaseInfusionStep } from './infusions';
import { missingList, shortMissingList } from './missing';
import { SHORT_CASE_KINDS, SHORT_CASE_KIND_LABELS, SHORT_CASE_MISSING, SHORT_KINDS_THAT_NEED_A_DOSE, type ShortCaseKind } from './shortCase';
import { at, dose, event, handoff, infusionStep, iso, monitors, reading, record as recordOfTest } from './testing/fixtures';
import { doseTotals, formatAmount, totalText } from './totals';
import { caseListLine, caseView, controlledDrugLines, entryLines, missingOfCase, pageEndMs, recordOf, totalLines } from './webRecord';
import {
  DRIP_NO_START,
  DRIP_NO_TOTAL,
  DRIP_NOT_STOPPED,
  NOBODY_TOOK_OVER,
  afterLines,
  dripTotalLines,
  dripTotalText,
  dripTotalsForDrug,
  handoffText,
  infusionLines,
  infusionStepLine,
  rateText,
} from './webRound2';

const server = { patientId: 'patient-1', receivedAt: iso('14:00'), updatedAt: iso('14:00'), struckById: null, replaces: null, addendum: false, uploadedById: null };
const row = <T extends object>(entry: T, over: Record<string, unknown> = {}) => ({ ...entry, ...server, ...over });

function surgicalCase(over: Partial<SurgicalCaseRow> = {}): SurgicalCaseRow {
  return {
    id: 'case-1',
    patientId: 'patient-1',
    encounterId: null,
    missionId: 'mission-1',
    hospital: null,
    operation: 'Made-up operation',
    staffingMode: 'provider',
    technique: 'Spinal',
    templateKey: 'spinal',
    monitors: monitors('pulse_oximeter', 'bp_cuff'),
    skippedSteps: [],
    noSeparateWatcher: false,
    status: 'signed',
    chartingUserId: null,
    chartingUserName: null,
    chartingDeviceId: null,
    chartingSince: null,
    createdAt: iso('13:55'),
    createdById: 'user-1',
    createdByName: 'Dr Test',
    deviceId: 'device-1',
    signedAt: iso('16:00'),
    signedById: 'user-1',
    signedByName: 'Dr Test',
    receivedAt: iso('13:55'),
    updatedAt: iso('16:00'),
    ...over,
  };
}

function response(over: Partial<CaseRecordResponse> = {}): CaseRecordResponse {
  return { case: surgicalCase(), staff: [], events: [], doses: [], fluids: [], readings: [], checklists: [], controlledDrugs: [], assessments: [], ...over } as CaseRecordResponse;
}

// Two drips. A: started, changed once, stopped with a typed total; a first stop was struck and
// replaced. B: a rate per kg, never stopped.
const A = 'drip-a';
const B = 'drip-b';
const steps = (): CaseInfusionStepRow[] =>
  [
    row(infusionStep('start', 'Madeupofol', '14:10', { id: A, rate: 7, rateUnit: 'ml/h', strength: '10 mg/mL', route: 'IV' })),
    row(infusionStep('rate', 'Madeupofol', '14:35', { id: 'a-rate', infusionId: A, rate: 11, rateUnit: 'ml/h' })),
    row(infusionStep('stop', 'Madeupofol', '15:10', { id: 'a-stop-wrong', infusionId: A, total: 31, totalUnit: 'mg', totalSource: 'typed', status: 'entered_in_error', struckAt: iso('15:12'), struckByName: 'Dr Test' })),
    row(infusionStep('stop', 'Madeupofol', '15:10', { id: 'a-stop', infusionId: A, total: 13, totalUnit: 'ml', totalSource: 'typed' }), { replaces: 'a-stop-wrong' }),
    row(infusionStep('start', 'Samplamine', '14:20', { id: B, rate: 0.0125, rateUnit: 'mcg/kg/min' })),
  ] as CaseInfusionStepRow[];

const handoffs = (): CaseHandoffRow[] =>
  [
    row(handoff('Ward', '15:20', { id: 'h-wrong', status: 'entered_in_error', struckAt: iso('15:22'), struckByName: 'Dr Test' })),
    row(handoff('Recovery area', '15:20', { id: 'h-1', wentToNote: 'bed 3', receiverUserId: 'user-9', receiverName: 'Nurse Made-up', receiverRole: 'recovery nurse' }), { replaces: 'h-wrong' }),
  ] as CaseHandoffRow[];

const view = (over: Partial<CaseRecordResponse> = {}, leads: { userId: string | null; role: string }[] | null = null) =>
  caseView({ response: response(over), templates: [], drugs: [], weightKg: 62, nowMs: at('20:00'), leads });

/** Every number in a text, as written. */
const numbersIn = (text: string) => text.match(/\d+(?:\.\d+)?/g) ?? [];

describe('a number is shown as it was typed', () => {
  test('never rounded, never in exponent form', () => {
    expect(numberAsTyped(0.0125)).toBe('0.0125');
    // The record's three-decimal format would have changed it.
    expect(formatAmount(0.0125)).not.toBe('0.0125');
    expect(numberAsTyped(5)).toBe('5');
    expect(numberAsTyped(2.5)).toBe('2.5');
    expect(numberAsTyped(1e-7)).toBe('0.0000001');
    expect(numberAsTyped(1.5e-7)).toBe('0.00000015');
    expect(numberAsTyped(1e21)).toBe('1000000000000000000000');
    expect(numberAsTyped(null)).toBe('');
    expect(numberAsTyped(Number.NaN)).toBe('');
  });

  test('a rate keeps its unit as typed; nothing is converted', () => {
    expect(rateText({ rate: 0.0125, rateUnit: 'mcg/kg/min' })).toBe('0.0125 mcg/kg/min');
    expect(rateText({ rate: 7, rateUnit: ' ml/h ' })).toBe('7 ml/h');
  });

  test('a total says whether it was typed or taken; a stop without one says so', () => {
    expect(dripTotalText({ total: 13, totalUnit: 'ml', totalSource: 'typed' })).toBe('13 ml (typed)');
    expect(dripTotalText({ total: 13, totalUnit: 'ml', totalSource: 'taken' })).toBe('13 ml (taken)');
    expect(dripTotalText({ total: 0, totalUnit: 'ml', totalSource: 'typed' })).toBe('0 ml (typed)');
    expect(dripTotalText({ total: null, totalUnit: null, totalSource: null })).toBe(DRIP_NO_TOTAL);
  });
});

describe('the drips of a case', () => {
  test('each rate with its time and how long it ran, the stop, and the total a person entered', () => {
    const [a, b] = infusionLines(steps());
    expect(a.drug).toBe('Madeupofol');
    expect(a.detail).toBe('strength 10 mg/mL · IV');
    expect(a.rates.map((r) => [r.what, r.time, r.rate, r.ranFor])).toEqual([
      ['start', '14:10', '7 ml/h', '25 min'],
      ['rate', '14:35', '11 ml/h', '35 min'],
    ]);
    // The struck stop does not count: one stop, with the total of the entry that replaced it.
    expect(a.stops.map((s) => [s.time, s.total])).toEqual([['15:10', '13 ml (typed)']]);
    expect(a.stopped).toBe('Stopped 15:10');
    expect(a.running).toBe(false);
    expect(a.startNote).toBeNull();

    expect(b.rates.map((r) => [r.rate, r.ranFor])).toEqual([['0.0125 mcg/kg/min', null]]);
    expect(b.stops).toEqual([]);
    expect(b.stopped).toBe(DRIP_NOT_STOPPED);
    expect(b.running).toBe(true);
  });

  test('no number is shown that nobody typed: no total for a drip without one, none worked out from a rate', () => {
    const typed = new Set(['7', '11', '13', '0.0125', '10']);
    for (const drip of infusionLines(steps())) {
      const shown = [drip.detail, ...drip.rates.map((r) => r.rate), ...drip.stops.map((s) => s.total)].join(' ');
      for (const n of numbersIn(shown)) expect(`${n}: ${typed.has(n)}`).toBe(`${n}: true`);
    }
    // 7 ml/h for 25 min and 11 ml/h for 35 min would come to about 9.3 ml: it is nowhere.
    const everything = JSON.stringify(view({ infusionSteps: steps() }));
    expect(everything).not.toContain('9.3');
    expect(everything).not.toContain('9.33');
  });

  test('a late entry says when it was typed', () => {
    const late = [row(infusionStep('start', 'Madeupofol', '14:10', { id: A, rate: 7, rateUnit: 'ml/h', enteredAt: iso('14:40') }))] as CaseInfusionStepRow[];
    expect(infusionLines(late)[0].rates[0].time).toBe('14:10, typed 14:40');
  });

  test('stopped on two phones: both stops are kept, each with its own total', () => {
    const twice = [
      ...steps().filter((s) => s.infusionId === A),
      row(infusionStep('stop', 'Madeupofol', '15:14', { id: 'a-stop-2', infusionId: A })),
    ] as CaseInfusionStepRow[];
    const [a] = infusionLines(twice);
    expect(a.stopped).toBe('Stopped twice: 15:10 and 15:14');
    expect(a.stops.map((s) => s.total)).toEqual(['13 ml (typed)', DRIP_NO_TOTAL]);
    // The second rate ran to the first stop.
    expect(a.rates[1].ranFor).toBe('35 min');
    expect(dripTotalLines(twice).map((l) => l.total)).toEqual(['13 ml (typed)', DRIP_NO_TOTAL]);
  });

  test('a stop that reached the record before its start says the start is not on it', () => {
    const [orphan] = infusionLines([row(infusionStep('stop', 'Madeupofol', '15:10', { id: 's', infusionId: A, total: 13, totalUnit: 'ml', totalSource: 'taken' }))] as CaseInfusionStepRow[]);
    expect(orphan.startNote).toBe(DRIP_NO_START);
    expect(orphan.rates).toEqual([]);
    expect(orphan.stops[0].total).toBe('13 ml (taken)');
  });

  test('each entry of a drip is a line of the record, a struck one beside what replaced it', () => {
    const lines = entryLines(response({ infusionSteps: steps(), doses: [row(dose('Madeupofol', 17, 'mg', '14:05', { id: 'd-1' }))] as never }));
    expect(lines.map((l) => [l.table, l.time, l.text])).toEqual([
      ['doses', '14:05', 'Madeupofol 17 mg IV'],
      ['infusionSteps', '14:10', 'Drip started: Madeupofol 7 ml/h · strength 10 mg/mL · IV'],
      ['infusionSteps', '14:20', 'Drip started: Samplamine 0.0125 mcg/kg/min'],
      ['infusionSteps', '14:35', 'Drip rate changed: Madeupofol 11 ml/h'],
      ['infusionSteps', '15:10', 'Drip stopped: Madeupofol · total 31 mg (typed)'],
      ['infusionSteps', '15:10', 'Drip stopped: Madeupofol · total 13 ml (typed)'],
    ]);
    const wrong = lines.find((l) => l.id === 'a-stop-wrong')!;
    expect(wrong.struck).toBe(true);
    expect(wrong.struckNote).toContain('Dr Test');
    expect(wrong.replacedBy?.id).toBe('a-stop');
    expect(lines.find((l) => l.id === 'a-stop')!.corrects).toBe('15:10 Drip stopped: Madeupofol · total 31 mg (typed)');
    expect(infusionStepLine(infusionStep('stop', 'Madeupofol', '15:10'))).toBe('Drip stopped: Madeupofol · no total entered');
  });
});

describe('totals with drips', () => {
  const doses = [row(dose('Madeupofol', 17, 'mg', '14:05', { id: 'd-1' })), row(dose('Madeupofol', 19, 'mg', '14:50', { id: 'd-2' }))] as never;

  test('a drip is its own line, marked as a drip, under its own unit; the doses are summed as before', () => {
    const totals = totalLines(recordOf(response({ doses })), steps());
    expect(totals.drugs.map((d) => [d.label, d.total])).toEqual(doseTotals(response({ doses }).doses).map((t) => [t.drug, totalText(t)]));
    expect(totals.drugs[0].total).toBe('36 mg');
    expect(totals.drips!.map((d) => [d.label, d.total])).toEqual([
      ['Madeupofol (drip)', '13 ml (typed)'],
      ['Samplamine (drip)', DRIP_NOT_STOPPED],
    ]);
  });

  test('two drips of one drug in one unit stay two lines: nothing adds them up', () => {
    const two = [
      row(infusionStep('start', 'Madeupofol', '14:10', { id: A, rate: 7, rateUnit: 'ml/h' })),
      row(infusionStep('stop', 'Madeupofol', '14:30', { id: 's1', infusionId: A, total: 13, totalUnit: 'ml', totalSource: 'typed' })),
      row(infusionStep('start', 'Madeupofol', '14:40', { id: B, rate: 7, rateUnit: 'ml/h' })),
      row(infusionStep('stop', 'Madeupofol', '15:00', { id: 's2', infusionId: B, total: 23, totalUnit: 'ml', totalSource: 'taken' })),
    ] as CaseInfusionStepRow[];
    expect(dripTotalLines(two).map((l) => l.total)).toEqual(['13 ml (typed)', '23 ml (taken)']);
    expect(JSON.stringify(view({ infusionSteps: two, doses }))).not.toContain('36 ml');
    expect(dripTotalsForDrug(two, { drug: ' madeupofol', drugKey: null })).toBe('13 ml (typed); 23 ml (taken)');
  });

  test('the controlled-drug log: a drip of the drug is named beside what was given, never added to it', () => {
    const log = [{ ...row(dose('Madeupofol', 0, 'mg', '14:00', { id: 'cd-1' })), drawnUp: 50, wasted: null, witnessName: null, witnessUserId: null }] as unknown as CaseControlledDrugRow[];
    const [withDrip] = controlledDrugLines(log, response({ doses }).doses, steps());
    expect(withDrip.given).toBe('36 mg');
    expect(withDrip.drip).toBe('13 ml (typed)');
    const [without] = controlledDrugLines(log, response({ doses }).doses);
    expect('drip' in without).toBe(false);
    expect(without).toEqual({ ...withDrip, drip: undefined } as never);
  });
});

describe('where the patient went and who took over', () => {
  test('the handoff in force is the newest one that is not struck', () => {
    const after = afterLines(handoffs());
    expect(after.all.map((h) => h.id)).toEqual(['h-1']);
    expect(after.current?.text).toBe('Went to Recovery area (bed 3). Taken over by Nurse Made-up, recovery nurse.');
    expect(after.current?.time).toBe('15:20');
    expect(afterLines([handoffs()[0]]).current).toBeNull();
  });

  test('a patient who went home with nobody taking over', () => {
    expect(handoffText({ wentToLabel: 'Home', wentToNote: null, receiverName: null, receiverRole: null })).toBe(`Went to Home. ${NOBODY_TOOK_OVER}`);
  });

  test('handed on again: both count, in order, and the later one is in force', () => {
    const again = [...handoffs(), row(handoff('Ward', '17:00', { id: 'h-2', receiverName: 'Typed Name' }))] as CaseHandoffRow[];
    const after = afterLines(again);
    expect(after.all.map((h) => h.wentTo)).toEqual(['Recovery area', 'Ward']);
    expect(after.current?.id).toBe('h-2');
  });

  test('a receiver who holds a lead\'s marker on the mission carries the label, in the labels file\'s words', () => {
    for (const role of LEAD_ROLES) {
      const label = MISSION_ROLE_LABELS[role].label;
      const after = afterLines(handoffs(), [{ userId: 'user-9', role }]);
      expect(after.current?.receiverLead).toBe(label);
      expect(after.current?.text).toBe(`Went to Recovery area (bed 3). Taken over by Nurse Made-up (${label}), recovery nurse.`);
    }
    // A planner is not a lead; someone else's marker, a typed name and no rows give no label.
    for (const leads of [[{ userId: 'user-9', role: 'planner' }], [{ userId: 'user-1', role: LEAD_ROLES[0] }], [], null, undefined]) {
      expect(afterLines(handoffs(), leads).current?.receiverLead).toBeNull();
    }
    const typed = [row(handoff('Ward', '15:20', { id: 'h-3', receiverName: 'Typed Name' }))] as CaseHandoffRow[];
    expect(afterLines(typed, [{ userId: null, role: LEAD_ROLES[0] }]).current?.receiverLead).toBeNull();
  });

  test('a label changes its own words and nothing else', () => {
    const plain = view({ handoffs: handoffs() });
    const marked = view({ handoffs: handoffs() }, [{ userId: 'user-9', role: LEAD_ROLES[0] }]);
    const strip = (v: typeof plain) => JSON.stringify({ ...v, after: undefined, entries: v.entries.map((e) => (e.table === 'handoffs' ? { ...e, text: '', replacedBy: null, corrects: null } : e)) });
    expect(strip(marked)).toBe(strip(plain));
    expect(marked.after!.all.length).toBe(plain.after!.all.length);
  });

  test('a handoff is a line of the record, a struck one beside what replaced it, an addendum marked', () => {
    const lines = entryLines(response({ handoffs: [...handoffs(), row(handoff('Ward', '17:00', { id: 'h-late' }), { addendum: true })] as CaseHandoffRow[] }));
    expect(lines.map((l) => [l.table, l.id, l.struck, l.addendum])).toEqual([
      ['handoffs', 'h-wrong', true, false],
      ['handoffs', 'h-1', false, false],
      ['handoffs', 'h-late', false, true],
    ]);
    expect(lines[1].text).toBe('After the case: Went to Recovery area (bed 3). Taken over by Nurse Made-up, recovery nurse.');
    expect(lines[0].replacedBy?.id).toBe('h-1');
  });
});

describe('the page with drips', () => {
  test('a drip is a row: a bar from start to stop, the rate where it was set, the total as typed', () => {
    const record = recordOf(response({ events: [row(event('anesthesia_start', '14:00', { id: 'e-1' })), row(event('anesthesia_end', '15:30', { id: 'e-2' }))] as never }));
    const page = buildPage(record, at('20:00'), steps());
    expect(page.dripRows!.map((r) => [r.label, r.fromMinute, r.toMinute, r.total])).toEqual([
      ['Madeupofol drip', 10, 70, '13 ml'],
      ['Samplamine drip', 20, null, ''],
    ]);
    expect(page.dripRows![0].marks).toEqual([
      { minute: 10, text: '7 ml/h' },
      { minute: 35, text: '11 ml/h' },
    ]);
    // The other rows are what they were without the drips.
    const { dripRows: _, ...rest } = page;
    expect(rest).toEqual(buildPage(record, at('20:00')));
  });

  test('the page reaches a drip that starts before the first entry or stops after the last', () => {
    const record = recordOf(response({ readings: [row(reading('14:30', { id: 'r-1' }))] as never }));
    const early = [
      row(infusionStep('start', 'Madeupofol', '14:00', { id: A, rate: 7, rateUnit: 'ml/h' })),
      row(infusionStep('stop', 'Madeupofol', '15:20', { id: 's', infusionId: A })),
    ] as CaseInfusionStepRow[];
    expect(pageEndMs(record, at('13:00'), early)).toBe(at('15:20'));
    const page = buildPage(record, pageEndMs(record, at('13:00'), early), early);
    expect(page.columns[0].startMs).toBe(at('14:00'));
    expect(page.columns[page.columns.length - 1].startMs).toBe(at('15:20'));
    expect(page.dripRows![0]).toMatchObject({ fromMinute: 0, toMinute: 80, total: 'no total' });
    expect(page.columns.length * COLUMN_MIN).toBeGreaterThan(80);
  });
});

describe('a record without any of round 2 reads exactly as before', () => {
  const first = { events: [row(event('anesthesia_start', '14:00', { id: 'e-1' }))], doses: [row(dose('Madeupofol', 17, 'mg', '14:05', { id: 'd-1' }))], readings: [row(reading('14:05', { id: 'r-1' }))] } as never;

  test('no new part is in the view, and empty lists from the route change nothing', () => {
    const before = view(first);
    expect(Object.keys(before).sort()).toEqual(['assessment', 'controlledDrugs', 'entries', 'header', 'missing', 'page', 'pauses', 'totals']);
    expect(Object.keys(before.totals).sort()).toEqual(['drugs', 'fluids']);
    expect('dripRows' in before.page).toBe(false);
    const withEmpty = view({ ...(first as object), infusionSteps: [], handoffs: [], case: surgicalCase({ kind: 'operation', shortKind: null }) });
    expect(JSON.stringify(withEmpty)).toBe(JSON.stringify(before));
    expect(Object.keys(caseListLine(surgicalCase({ kind: 'operation' }))).sort()).toEqual(['chartedBy', 'day', 'id', 'mode', 'operation', 'status']);
  });
});

describe('the short case', () => {
  const short = (shortKind: ShortCaseKind, over: Partial<CaseRecordResponse> = {}) =>
    response({ case: surgicalCase({ kind: 'short', shortKind, operation: SHORT_CASE_KIND_LABELS[shortKind], staffingMode: null, monitors: null, templateKey: '', technique: '', hospital: 'Ward 2, bed 4' }), ...over });

  test('its kind, where, and its charted start and end; no pause is listed as not done', () => {
    const v = caseView({
      response: short('line', { events: [row(event('anesthesia_start', '10:05', { id: 'e-1' })), row(event('anesthesia_end', '10:25', { id: 'e-2' }))] as never }),
      templates: [],
      drugs: [],
      weightKg: null,
      nowMs: at('20:00'),
    });
    expect(v.short).toEqual({ kind: 'Line placement', where: 'Ward 2, bed 4', started: '10:05', ended: '10:25' });
    expect(v.pauses).toEqual([]);
    expect(caseListLine(short('line').case).short).toBe('Line placement');
    expect(caseView({ response: short('other'), templates: [], drugs: [], weightKg: null, nowMs: at('20:00') }).short).toEqual({ kind: 'Other', where: 'Ward 2, bed 4', started: null, ended: null });
  });

  // The draft table (docs/features/anesthesia/round-2/contract.md, "The short Missing list").
  const start = row(event('anesthesia_start', '10:05', { id: 'e-1' }));
  const end = row(event('anesthesia_end', '10:25', { id: 'e-2' }));
  const note = row(event('note', '10:10', { id: 'e-3', detail: 'Made-up note' }));
  const aDose = row(dose('Madeupocaine', 7, 'mg', '10:08', { id: 'd-1' }));
  const table: { name: string; kind: ShortCaseKind; over: Partial<CaseRecordResponse>; missing: string[] }[] = [
    { name: 'nothing charted', kind: 'line', over: {}, missing: ['No start time', 'No end time', 'No note'] },
    { name: 'a line placed, start, end and a note, no dose', kind: 'line', over: { events: [start, end, note] as never }, missing: [] },
    { name: 'a block with no dose', kind: 'nerve_block', over: { events: [start, end, note] as never }, missing: ['No dose charted'] },
    { name: 'a block with a dose', kind: 'nerve_block', over: { events: [start, end, note] as never, doses: [aDose] as never }, missing: [] },
    { name: 'a sedation with no dose', kind: 'sedation_elsewhere', over: { events: [start, note] as never }, missing: ['No end time', 'No dose charted'] },
    // A drip counts as the dose. (The fixture's second drip has no stop: it is the next line's.)
    { name: 'a sedation given as a drip', kind: 'sedation_elsewhere', over: { events: [start, end, note] as never, infusionSteps: steps().slice(0, 4) }, missing: [] },
    { name: 'a drip with no stop on a finished short case', kind: 'sedation_elsewhere', over: { events: [start, end, note] as never, infusionSteps: steps() }, missing: ['Samplamine drip: no stop charted, started 14:20'] },
    // The fixture's case is signed: it is over even with no end charted. (A running case lists no drip: dripNoStop.test.ts.)
    { name: 'a drip with no stop on a signed short case with no end', kind: 'sedation_elsewhere', over: { events: [start, note] as never, infusionSteps: steps() }, missing: ['No end time', 'Samplamine drip: no stop charted, started 14:20'] },
    { name: 'a struck dose does not count', kind: 'nerve_block', over: { events: [start, end, note] as never, doses: [{ ...aDose, status: 'entered_in_error' }] as never }, missing: ['No dose charted'] },
    { name: 'an empty note is no note', kind: 'airway_help', over: { events: [start, end, { ...note, detail: '  ' }] as never }, missing: ['No note'] },
    { name: 'airway help with no dose', kind: 'airway_help', over: { events: [start, end, note] as never }, missing: [] },
  ];
  for (const line of table) {
    test(`Missing, ${line.name}: ${line.missing.join(', ') || 'nothing'}`, () => {
      const res = short(line.kind, line.over);
      const missing = missingOfCase({ response: res, template: { steps: [], reminders: [] }, drugs: [], weightKg: null, nowMs: at('20:00') });
      expect(missing.map((m) => m.text)).toEqual(line.missing);
    });
  }

  test('the short list is the only thing asked of a short case, and an operation is asked what it always was', () => {
    const record = recordOfTest();
    const anesCase = { staffingMode: 'provider' as const, monitors: monitors() };
    const full = missingList({ anesCase, template: { steps: [], reminders: [] }, record, drugs: [], weightKg: null, nowMs: at('20:00') });
    expect(missingList({ kind: 'operation', anesCase, template: { steps: [], reminders: [] }, record, drugs: [], weightKg: null, nowMs: at('20:00') })).toEqual(full);
    expect(full.map((m) => m.key)).toContain('weight');
    const shortList = missingList({ kind: 'short', shortKind: 'nerve_block', anesCase, template: { steps: [], reminders: [] }, record, drugs: [], weightKg: null, nowMs: at('20:00') });
    expect(shortList).toEqual(shortMissingList({ shortKind: 'nerve_block', record }));
    expect(shortList.map((m) => m.text)).toEqual(Object.values(SHORT_CASE_MISSING));
    for (const kind of SHORT_CASE_KINDS) {
      const asksDose = shortMissingList({ shortKind: kind, record }).some((m) => m.key === 'no_dose');
      expect(`${kind}: ${asksDose}`).toBe(`${kind}: ${SHORT_KINDS_THAT_NEED_A_DOSE.includes(kind)}`);
    }
  });
});

// A type-level reminder: a step is the shared shape the phone will hold too.
const _step: CaseInfusionStep = infusionStep('start', 'Madeupofol', '14:10');
void _step;
