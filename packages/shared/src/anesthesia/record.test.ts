import { describe, expect, test } from 'bun:test';
import { DRUG_LIST, drugListInUse, isAntibioticKey, templateByKey, type DrugMark } from './catalog';
import {
  CHECKLIST_CREDIT,
  CHECKLIST_INFO,
  CHECKLIST_PAUSES,
  DONE,
  answeredCount,
  pauseByKey,
  pauseSummary,
  setAnswer,
  unansweredItems,
} from './checklist';
import { MINUTE_MS } from './clock';
import {
  COLUMN_MS,
  GRAPH_LINES,
  MAX_COLUMNS,
  MIN_COLUMNS,
  TREND_WINDOW_MIN,
  buildPage,
  columnIndex,
  floorToColumn,
  graphY,
  pageColumns,
  rateLines,
  trendPoints,
} from './grid';
import { NO_ANTIBIOTIC_BEFORE_INCISION, missingList, roundGaps } from './missing';
import { antibioticCharted, isAntibioticDose, reminders, roundsExpected } from './reminders';
import {
  emptyStartDraft,
  filterStaff,
  hasNoSeparateWatcher,
  samePerson,
  validateStart,
  type StartCaseDraft,
} from './setup';
import { checklistLine, doseLine, doseText, eventLine, fluidLine, readingLine, recordLines } from './summary';
import {
  anesCase,
  at,
  checklist,
  dose,
  event,
  fluid,
  iso,
  monitors,
  reading,
  record,
} from './testing/fixtures';

const spinal = templateByKey('spinal')!;
const antibiotic = (clock: string) => dose('Antibiotic: cefazolin', 3, 'g', clock, { drugKey: 'antibiotic' });

// An organization's own drug list (made up): one drug it marked as an antibiotic, one it did not.
const OWN_DRUGS: readonly DrugMark[] = [
  { key: 'samplecillin', antibiotic: true },
  { key: 'ketamine', antibiotic: false },
];
const ownAntibiotic = (clock: string) => dose('Samplecillin', 2, 'g', clock, { drugKey: 'samplecillin' });
const typedAntibiotic = (clock: string) => dose('cefazolin', 2, 'g', clock);

describe('anesthesia reminders (timers and "not charted yet" only)', () => {
  const run = (
    r: ReturnType<typeof record>,
    clock: string,
    mode: 'provider' | 'surgeon_led' | 'local_only' = 'provider',
    drugs: readonly DrugMark[] = DRUG_LIST,
  ) => reminders({ mode, template: spinal, record: r, drugs, nowMs: at(clock) });

  test('nothing before anesthesia start or after anesthesia end', () => {
    expect(run(record(), '14:30')).toEqual([]);
    const ended = record({ events: [event('anesthesia_start', '14:00'), event('anesthesia_end', '15:00')] });
    expect(run(ended, '16:00')).toEqual([]);
  });

  test('a round overdue shows by how long', () => {
    const r = record({ events: [event('anesthesia_start', '14:00')], doses: [antibiotic('14:01')] });
    expect(run(r, '14:04')).toEqual([]);
    expect(run(r, '14:06:20')).toEqual([{ key: 'round_overdue', text: 'Round overdue by 1:20' }]);
    const charted = record({ ...r, readings: [reading('14:06')] });
    expect(run(charted, '14:07')).toEqual([]);
  });

  test('a local-only case is not reminded about rounds', () => {
    const r = record({ events: [event('anesthesia_start', '14:00')], doses: [antibiotic('14:01')] });
    expect(run(r, '14:30', 'local_only')).toEqual([]);
    expect(roundsExpected('local_only')).toBe(false);
    expect(roundsExpected('surgeon_led')).toBe(true);
  });

  test('antibiotic not charted yet, until one is', () => {
    const r = record({ events: [event('anesthesia_start', '14:00')], readings: [reading('14:03')] });
    expect(run(r, '14:04')).toEqual([{ key: 'antibiotic_before_incision', text: 'Antibiotic not charted yet' }]);
    const incised = record({ ...r, events: [...r.events, event('incision', '14:04')] });
    expect(run(incised, '14:05')).toEqual([{ key: 'antibiotic_before_incision', text: 'No antibiotic charted' }]);
    expect(run(record({ ...r, doses: [antibiotic('14:02')] }), '14:04')).toEqual([]);
  });

  test('only the antibiotic entry counts, and not a struck one', () => {
    expect(isAntibioticDose(antibiotic('14:00'), DRUG_LIST)).toBe(true);
    expect(isAntibioticDose(dose('Ketamine', 7, 'mg', '14:00', { drugKey: 'ketamine' }), DRUG_LIST)).toBe(false);
    expect(isAntibioticDose(dose('cefazolin', 3, 'g', '14:00'), DRUG_LIST)).toBe(false);
    const struck = record({ doses: [{ ...antibiotic('14:00'), status: 'entered_in_error' }] });
    expect(antibioticCharted(struck, DRUG_LIST)).toBe(false);
    const late = record({ doses: [antibiotic('14:20')] });
    expect(antibioticCharted(late, DRUG_LIST)).toBe(true);
    expect(antibioticCharted(late, DRUG_LIST, at('14:10'))).toBe(false);
    expect(antibioticCharted(late, DRUG_LIST, at('14:20'))).toBe(true);
  });

  test('a drug the organization marked as an antibiotic counts; one it did not mark does not', () => {
    expect(isAntibioticDose(ownAntibiotic('14:00'), OWN_DRUGS)).toBe(true);
    expect(isAntibioticDose(dose('Ketamine', 7, 'mg', '14:00', { drugKey: 'ketamine' }), OWN_DRUGS)).toBe(false);
    // The same dose read with the built-in list only: its key is not known there.
    expect(isAntibioticDose(ownAntibiotic('14:00'), DRUG_LIST)).toBe(false);
    // The organization's row decides for a key it holds, also against the built-in mark.
    expect(isAntibioticDose(antibiotic('14:00'), [{ key: 'antibiotic', antibiotic: false }])).toBe(false);
    // A key the organization's list does not hold is read from the built-in drafts.
    expect(isAntibioticDose(antibiotic('14:00'), OWN_DRUGS)).toBe(true);
  });

  test('the chip clears for an organization-marked antibiotic, not for a dose typed free', () => {
    const r = record({ events: [event('anesthesia_start', '14:00')], readings: [reading('14:03')] });
    const chip = [{ key: 'antibiotic_before_incision', text: 'Antibiotic not charted yet' }];
    expect(run(r, '14:04', 'provider', OWN_DRUGS)).toEqual(chip);
    expect(run(record({ ...r, doses: [ownAntibiotic('14:02')] }), '14:04', 'provider', OWN_DRUGS)).toEqual([]);
    // Typed free: no drug key, so the app cannot recognize it.
    expect(run(record({ ...r, doses: [typedAntibiotic('14:02')] }), '14:04', 'provider', OWN_DRUGS)).toEqual(chip);
    // The built-in "Antibiotic" button still clears it, with either list in use.
    expect(run(record({ ...r, doses: [antibiotic('14:02')] }), '14:04', 'provider', OWN_DRUGS)).toEqual([]);
    expect(run(record({ ...r, doses: [antibiotic('14:02')] }), '14:04')).toEqual([]);
  });

  test('the list in use: the organization\'s rows when it has any, else the built-in drafts', () => {
    expect(drugListInUse(OWN_DRUGS)).toBe(OWN_DRUGS);
    expect(drugListInUse([])).toBe(DRUG_LIST);
    expect(drugListInUse(null)).toBe(DRUG_LIST);
    expect(drugListInUse(undefined)).toBe(DRUG_LIST);
    expect(isAntibioticKey(null, OWN_DRUGS)).toBe(false);
    expect(isAntibioticKey('', OWN_DRUGS)).toBe(false);
  });

  test('a template without a reminder never shows it', () => {
    const r = record({ events: [event('anesthesia_start', '14:00')] });
    expect(reminders({ mode: 'provider', template: { reminders: [] }, record: r, drugs: DRUG_LIST, nowMs: at('14:30') })).toEqual([]);
  });
});

describe('anesthesia Missing list', () => {
  const full = () =>
    record({
      events: [event('anesthesia_start', '14:00'), event('incision', '14:12'), event('anesthesia_end', '14:30')],
      checklists: [checklist('checklist_1', '14:01'), checklist('checklist_2', '14:10'), checklist('checklist_3', '14:28')],
      doses: [antibiotic('14:02')],
      readings: ['14:05', '14:10', '14:15', '14:20', '14:25', '14:30'].map((c) => reading(c)),
    });
  const list = (
    r: ReturnType<typeof record>,
    over: Parameters<typeof anesCase>[0] = {},
    weightKg: number | null = 62,
    clock = '15:00',
    drugs: readonly DrugMark[] = DRUG_LIST,
  ) => missingList({ anesCase: anesCase(over), template: spinal, record: r, drugs, weightKg, nowMs: at(clock) }).map((m) => m.text);

  test('a complete record misses nothing', () => {
    expect(list(full())).toEqual([]);
  });

  test('an empty case lists what the record lacks', () => {
    expect(list(record(), {}, null)).toEqual([
      'No weight on the chart',
      'No anesthesia start',
      'No anesthesia end',
      'Checklist pause 1 not done',
      'Checklist pause 2 not done',
      'Checklist pause 3 not done',
      'No dose charted',
    ]);
  });

  test('a stretch with no round is listed with its times', () => {
    const r = full();
    r.readings = ['14:05', '14:10', '14:27'].map((c) => reading(c));
    expect(list(r)).toEqual(['No round for 17 min (14:10 to 14:27)']);
    expect(roundGaps(r, at('15:00'))).toEqual([{ fromMs: at('14:10'), toMs: at('14:27') }]);
  });

  test('a round a little late is not a gap; no rounds at all is one long gap', () => {
    const r = full();
    r.readings = ['14:05:40', '14:11:20', '14:17', '14:22:30', '14:28'].map((c) => reading(c));
    expect(roundGaps(r, at('15:00'))).toEqual([]);
    r.readings = [];
    expect(list(r)).toEqual(['No round for 30 min (14:00 to 14:30)']);
  });

  test('while the case runs the last stretch is measured to now', () => {
    const r = record({ events: [event('anesthesia_start', '14:00')], readings: [reading('14:05')] });
    expect(roundGaps(r, at('14:10'))).toEqual([]);
    expect(roundGaps(r, at('14:20'))).toEqual([{ fromMs: at('14:05'), toMs: at('14:20') }]);
    expect(roundGaps(record(), at('14:20'))).toEqual([]);
    expect(roundGaps(record({ events: [event('anesthesia_start', '14:00')] }), at('13:00'))).toEqual([]);
  });

  test('it follows the monitors: a monitor in use is expected in every round', () => {
    const r = full();
    r.readings = r.readings.map((x, i) => (i < 2 ? { ...x, spo2: null, systolic: null } : x));
    expect(list(r)).toEqual(['Blood pressure not charted in 2 of 6 rounds', 'SpO2 not charted in 2 of 6 rounds']);
    // No oximeter and no cuff on this case: the same rounds miss nothing.
    expect(list(r, { monitors: monitors() })).toEqual([]);
  });

  test('capnography, temperature and pulse', () => {
    const r = full();
    const withAll = { monitors: monitors('pulse_oximeter', 'bp_cuff', 'capnography', 'temperature') };
    expect(list(r, withAll)).toEqual(['EtCO2 not charted in 6 of 6 rounds', 'No temperature charted']);
    r.readings = r.readings.map((x, i) => ({ ...x, etco2: 35, temperature: i === 0 ? 36.5 : null, pulse: i === 5 ? null : x.pulse }));
    expect(list(r, withAll)).toEqual(['Pulse not charted in 1 of 6 rounds']);
  });

  test('a surgeon-led case expects "Responds to voice?" on each round', () => {
    const r = full();
    r.readings = r.readings.map((x, i) => ({ ...x, respondsToVoice: i === 0 ? null : ('yes' as const) }));
    expect(list(r, { staffingMode: 'surgeon_led' })).toEqual(['"Responds to voice?" not answered in 1 of 6 rounds']);
    expect(list(r, { staffingMode: 'provider' })).toEqual([]);
  });

  test('a local-only case is not asked for rounds', () => {
    const r = full();
    r.readings = [];
    expect(list(r, { staffingMode: 'local_only' })).toEqual([]);
  });

  test('antibiotic after incision, a monitor without a reason, a tourniquet left up', () => {
    const r = full();
    r.doses = [antibiotic('14:20')];
    expect(list(r)).toEqual(['No dose marked as an antibiotic before incision']);
    expect(NO_ANTIBIOTIC_BEFORE_INCISION).toBe('No dose marked as an antibiotic before incision');
    const noReason = monitors('pulse_oximeter', 'bp_cuff');
    noReason.ecg = { inUse: false, reason: ' ' };
    expect(list(full(), { monitors: noReason })).toEqual(['ECG: no reason given for not using it']);
    const up = full();
    up.events.push(event('tourniquet_up', '14:13'));
    expect(list(up)).toEqual(['Tourniquet up with no time down']);
    up.events.push(event('tourniquet_down', '14:25'));
    expect(list(up)).toEqual([]);
  });

  test('an organization-marked antibiotic before incision clears the line; after incision, or typed free, it does not', () => {
    const line = ['No dose marked as an antibiotic before incision'];
    const withDoses = (...doses: ReturnType<typeof dose>[]) => ({ ...full(), doses });
    // Incision is at 14:12 in this record.
    expect(list(withDoses(ownAntibiotic('14:02')), {}, 62, '15:00', OWN_DRUGS)).toEqual([]);
    expect(list(withDoses(ownAntibiotic('14:12')), {}, 62, '15:00', OWN_DRUGS)).toEqual([]);
    expect(list(withDoses(ownAntibiotic('14:20')), {}, 62, '15:00', OWN_DRUGS)).toEqual(line);
    // A dose typed free has no drug key: the app does not know it was an antibiotic.
    expect(list(withDoses(typedAntibiotic('14:02')), {}, 62, '15:00', OWN_DRUGS)).toEqual(line);
    // A struck one does not count; the one that replaced it does.
    const struck = { ...ownAntibiotic('14:02'), status: 'entered_in_error' as const };
    expect(list(withDoses(struck), {}, 62, '15:00', OWN_DRUGS)).toEqual(['No dose charted', ...line]);
    expect(list(withDoses(struck, { ...ownAntibiotic('14:03'), id: 'dose-fix' }), {}, 62, '15:00', OWN_DRUGS)).toEqual([]);
    // The built-in "Antibiotic" button still clears it, with either list in use.
    expect(list(withDoses(antibiotic('14:02')), {}, 62, '15:00', OWN_DRUGS)).toEqual([]);
    expect(list(withDoses(antibiotic('14:02')))).toEqual([]);
    // Read with the built-in list only, the organization's drug is not known.
    expect(list(withDoses(ownAntibiotic('14:02')))).toEqual(line);
  });

  test('one round reads "1 round"', () => {
    const r = record({ events: [event('anesthesia_start', '14:00')], readings: [reading('14:03', { spo2: null })], doses: [antibiotic('14:01')] });
    expect(list(r, {}, 62, '14:04')).toContain('SpO2 not charted in 1 of 1 round');
  });
});

describe('the rates of one drip on the page', () => {
  test('each rate has a line of its own, in the order they were set', () => {
    expect(rateLines([10, 11])).toEqual([0, 1]);
    expect(rateLines([10, 12, 14])).toEqual([0, 1, 2]);
    expect(rateLines([10])).toEqual([0]);
    expect(rateLines([])).toEqual([]);
  });

  test('by time whatever order the entries came in; the same minute keeps the charted order', () => {
    expect(rateLines([25, 10, 10, 12])).toEqual([3, 0, 1, 2]);
  });

  test('no two rates of a drip share a line, however many and however close', () => {
    const minutes = [30, 30, 30.5, 31, 2, 90, 31, 0];
    const lines = rateLines(minutes);
    expect(new Set(lines).size).toBe(minutes.length);
    expect([...lines].sort((a, b) => a - b)).toEqual(minutes.map((_, i) => i));
  });
});

describe('anesthesia page (the paper layout)', () => {
  test('columns are 5 minutes wide, from the first entry to now', () => {
    const r = record({ events: [event('anesthesia_start', '14:02')] });
    const columns = pageColumns(r, at('14:58'));
    expect(columns[0].label).toBe('14:00');
    expect(columns[columns.length - 1].label).toBe('14:55');
    expect(columns).toHaveLength(12);
    expect(COLUMN_MS).toBe(5 * MINUTE_MS);
    expect(floorToColumn(at('14:04:59'))).toBe(at('14:00'));
    expect(columnIndex(at('14:07'), at('14:00'), 12)).toBe(1);
    expect(columnIndex(at('13:59'), at('14:00'), 12)).toBe(-1);
    expect(columnIndex(at('15:00'), at('14:00'), 12)).toBe(-1);
  });

  test('at least half an hour, at most twelve hours, and it stops growing at anesthesia end', () => {
    expect(pageColumns(record(), at('14:02'))).toHaveLength(MIN_COLUMNS);
    const long = record({ events: [event('anesthesia_start', '01:00')] });
    expect(pageColumns(long, at('23:00'))).toHaveLength(MAX_COLUMNS);
    const ended = record({ events: [event('anesthesia_start', '14:00'), event('anesthesia_end', '15:00')] });
    const columns = pageColumns(ended, at('18:00'));
    expect(columns[columns.length - 1].label).toBe('15:00');
  });

  test('the scale runs 20 to 200; a value beyond it is pinned and flagged', () => {
    expect(graphY(200)).toEqual({ y: 0, offScale: false });
    expect(graphY(20)).toEqual({ y: 1, offScale: false });
    expect(graphY(110)).toEqual({ y: 0.5, offScale: false });
    expect(graphY(230)).toEqual({ y: 0, offScale: true });
    expect(graphY(10)).toEqual({ y: 1, offScale: true });
    expect(GRAPH_LINES[0]).toBe(20);
    expect(GRAPH_LINES[GRAPH_LINES.length - 1]).toBe(200);
  });

  test('drug rows: one per drug and unit, cells by column, totals at the right', () => {
    const r = record({
      events: [event('anesthesia_start', '14:00')],
      doses: [
        dose('Ketamine', 7, 'mg', '14:01', { drugKey: 'ketamine' }),
        dose('Ketamine', 11, 'mg', '14:03', { drugKey: 'ketamine' }),
        dose('Ketamine', 13, 'mg', '14:16', { drugKey: 'ketamine' }),
        dose('Fentanyl', 17, 'mcg', '14:06', { drugKey: 'fentanyl' }),
        dose('Fentanyl', 0.5, 'mg', '14:07', { drugKey: 'fentanyl' }),
        dose('Ketamine', 99, 'mg', '14:08', { drugKey: 'ketamine', status: 'entered_in_error' }),
      ],
    });
    const page = buildPage(r, at('14:20'));
    expect(page.drugRows.map((d) => d.label)).toEqual(['Ketamine (mg)', 'Fentanyl (mcg)', 'Fentanyl (mg)']);
    expect(page.drugRows[0].cells.slice(0, 4)).toEqual(['7+11', '', '', '13']);
    expect(page.drugRows[0].total).toBe('31 mg');
    expect(page.drugRows[1].cells[1]).toBe('17');
    expect(page.drugRows[1].total).toBe('17 mcg');
    expect(page.drugRows[2].total).toBe('0.5 mg');
  });

  test('fluid rows, the graph points, the number rows and the events', () => {
    const r = record({
      events: [event('anesthesia_start', '14:00'), event('note', '14:12', { detail: 'Patient moved' }), event('help_called', '14:13')],
      checklists: [checklist('checklist_1', '14:02')],
      fluids: [fluid('fluid_in', 500, '14:01'), fluid('fluid_in', 250, '14:11'), fluid('blood_loss', 100, '14:14')],
      readings: [
        reading('14:05', { temperature: 36.5, respondsToVoice: 'yes' }),
        reading('14:06', { spo2: 97, respondsToVoice: 'no' }),
        reading('14:10', { pulse: null, systolic: null, diastolic: null }),
      ],
    });
    const page = buildPage(r, at('14:20'));
    expect(page.fluidRows.map((f) => f.label)).toEqual(['Fluid in (ml)', 'Blood loss (ml)']);
    expect(page.fluidRows[0].cells.slice(0, 3)).toEqual(['500', '', '250']);
    expect(page.fluidRows[0].total).toBe('750 ml');
    expect(page.points).toEqual([
      { minute: 5, pulse: 76, systolic: 118, diastolic: 72 },
      { minute: 6, pulse: 76, systolic: 118, diastolic: 72 },
    ]);
    const spo2 = page.numberRows.find((n) => n.id === 'spo2')!;
    // Two rounds in one column: the later one is written.
    expect(spo2.cells.slice(0, 3)).toEqual(['', '97', '98']);
    expect(page.numberRows.map((n) => n.id)).toEqual(['spo2', 'temperature', 'voice']);
    expect(page.numberRows.find((n) => n.id === 'voice')!.cells[1]).toBe('N');
    expect(page.events.map((e) => e.mark)).toEqual(['AS', 'C1', 'N', 'HELP']);
    expect(page.events[2].label).toBe('Note: Patient moved');
    expect(page.eventCells[0].map((e) => e.mark)).toEqual(['AS', 'C1']);
    expect(page.eventCells[2].map((e) => e.mark)).toEqual(['N', 'HELP']);
  });

  test('the trend strip shows the last hour, with now at the right edge', () => {
    const r = record({
      readings: [
        reading('13:10'),
        reading('13:50', { pulse: 80 }),
        reading('14:15', { pulse: null, systolic: null, diastolic: null }),
        reading('14:18', { status: 'entered_in_error' }),
        reading('14:25'),
      ],
    });
    const trend = trendPoints(r, at('14:20'));
    expect(trend.windowMin).toBe(TREND_WINDOW_MIN);
    expect(trend.points).toEqual([{ minute: 30, pulse: 80, systolic: 118, diastolic: 72 }]);
    expect(trendPoints(r, at('14:20'), 120).points.map((p) => p.minute)).toEqual([50, 90]);
  });

  test('an empty record still gives a page', () => {
    const page = buildPage(record(), at('14:02'));
    expect(page.columns).toHaveLength(MIN_COLUMNS);
    expect(page.drugRows).toEqual([]);
    expect(page.points).toEqual([]);
  });
});

describe('anesthesia summary lines', () => {
  test('each kind of entry reads as one line', () => {
    expect(doseText({ drug: 'Ketamine', dose: 7, unit: 'mg', route: 'IV' })).toBe('Ketamine 7 mg IV');
    expect(doseText({ drug: 'Ketamine', dose: 7, unit: 'mg', route: null })).toBe('Ketamine 7 mg');
    expect(doseLine(dose('Ketamine', 7, 'mg', '14:00', { strength: 'as on the vial', calledOutBy: 'Dr Surgeon', readBack: true }))).toBe(
      'Ketamine 7 mg IV · strength as on the vial · called out by Dr Surgeon · read back',
    );
    expect(eventLine(event('incision', '14:00'))).toBe('Incision');
    expect(eventLine(event('incision', '14:00', { detail: 'left leg' }))).toBe('Incision: left leg');
    expect(eventLine(event('note', '14:00', { detail: 'Patient moved' }))).toBe('Note: Patient moved');
    expect(eventLine(event('help_called', '14:00'))).toBe('Call for help');
    expect(fluidLine(fluid('fluid_in', 500, '14:00', { label: 'Ringer' }))).toBe('Fluid in 500 ml (Ringer)');
    expect(fluidLine(fluid('urine', 120, '14:00'))).toBe('Urine 120 ml');
    expect(readingLine(reading('14:00', { etco2: 35, respiration: 14, temperature: 36.5, respondsToVoice: 'no' }))).toBe(
      'Round: pulse 76 · BP 118/72 · SpO2 98 · EtCO2 35 · resp 14 · temp 36.5 · responds to voice: no',
    );
    expect(readingLine(reading('14:00', { diastolic: null }))).toBe('Round: pulse 76 · BP 118/? · SpO2 98');
    expect(checklistLine(checklist('checklist_1', '14:00', { answers: { identity: DONE, allergy: 'No' } }))).toBe(
      'Checklist pause 1: 2 of 7 ticked',
    );
  });

  test('the record reads oldest first; late and struck entries say so', () => {
    const r = record({
      events: [event('anesthesia_start', '14:00'), event('incision', '14:10', { enteredAt: iso('14:31') })],
      doses: [dose('Ketamine', 7, 'mg', '14:05', { status: 'entered_in_error', struckAt: iso('14:06'), struckByName: 'Dr Test' })],
      readings: [reading('14:04')],
    });
    const lines = recordLines(r);
    expect(lines.map((l) => l.table)).toEqual(['events', 'readings', 'doses', 'events']);
    expect(lines[3].time).toBe('14:10, typed 14:31');
    expect(lines[2].struck).toBe(true);
    expect(lines[2].struckNote).toBe('Struck through by Dr Test at 14:06');
    expect(lines[0].struckNote).toBeNull();
    expect(lines[0].by).toBe('Dr Test');
  });
});

describe('anesthesia checklist pauses', () => {
  test('the credit line is exactly the one WHO asks for', () => {
    expect(CHECKLIST_CREDIT).toBe(
      'Based on the WHO Surgical Safety Checklist, © World Health Organization 2009. All rights reserved.',
    );
    expect(CHECKLIST_INFO).toHaveLength(2);
  });

  test('three pauses with their items', () => {
    expect(CHECKLIST_PAUSES.map((p) => p.key)).toEqual(['checklist_1', 'checklist_2', 'checklist_3']);
    expect(CHECKLIST_PAUSES.map((p) => p.items.length)).toEqual([7, 7, 5]);
    expect(CHECKLIST_PAUSES.map((p) => p.when)).toEqual([
      'Before induction of anaesthesia', 'Before skin incision', 'Before patient leaves operating room',
    ]);
    for (const p of CHECKLIST_PAUSES) expect(new Set(p.items.map((i) => i.key)).size).toBe(p.items.length);
    expect(pauseByKey('checklist_2').title).toBe('Checklist pause 2');
  });

  test('ticks and answers: a second tap clears, another answer replaces', () => {
    const pause = pauseByKey('checklist_1');
    let answers: Record<string, string> = {};
    answers = setAnswer(answers, 'identity', DONE);
    answers = setAnswer(answers, 'allergy', 'No');
    expect(answeredCount(pause, answers)).toBe(2);
    answers = setAnswer(answers, 'allergy', 'Yes');
    expect(answers.allergy).toBe('Yes');
    answers = setAnswer(answers, 'identity', DONE);
    expect(answers.identity).toBeUndefined();
    expect(pauseSummary(pause, answers)).toBe('1 of 7 ticked');
    expect(unansweredItems(pause, answers).map((i) => i.key)).not.toContain('allergy');
    expect(unansweredItems(pause, answers)).toHaveLength(6);
    expect(answeredCount(pause, { nope: DONE })).toBe(0);
  });
});

describe('anesthesia start a case', () => {
  const complete = (): StartCaseDraft => {
    const d = emptyStartDraft();
    d.operation = ' Tibial nail ';
    d.staffingMode = 'provider';
    d.surgeon = { userId: 'u1', name: 'Dr Surgeon' };
    d.provider = { userId: null, name: 'Nurse Anesthetist' };
    d.technique = 'Spinal';
    d.templateKey = 'spinal';
    for (const key of Object.keys(d.monitors) as (keyof typeof d.monitors)[]) d.monitors[key] = { answer: 'in_use', reason: '' };
    d.monitors.capnography = { answer: 'not_in_use', reason: ' Not available here ' };
    return d;
  };

  test('nothing is chosen for the person', () => {
    const d = emptyStartDraft();
    expect(d.staffingMode).toBeNull();
    expect(d.templateKey).toBe('');
    expect(d.technique).toBe('');
    expect(Object.values(d.monitors).every((m) => m.answer === null)).toBe(true);
    const result = validateStart(d);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toContain('Say which operation this is.');
      expect(result.errors).toContain('Choose how the case is staffed.');
      expect(result.errors).toContain('Name the surgeon.');
      expect(result.errors).toContain('Choose the technique.');
      expect(result.errors).toContain('Choose a template.');
      expect(result.errors).toContain('ECG: say whether it is in use.');
    }
  });

  test('a complete form gives the case and the people on it', () => {
    const result = validateStart(complete());
    expect(result).toEqual({
      ok: true,
      value: {
        operation: 'Tibial nail',
        staffingMode: 'provider',
        technique: 'Spinal',
        templateKey: 'spinal',
        monitors: {
          pulse_oximeter: { inUse: true, reason: '' },
          bp_cuff: { inUse: true, reason: '' },
          ecg: { inUse: true, reason: '' },
          capnography: { inUse: false, reason: 'Not available here' },
          temperature: { inUse: true, reason: '' },
        },
        noSeparateWatcher: false,
        staff: [
          { role: 'surgeon', userId: 'u1', name: 'Dr Surgeon' },
          { role: 'anesthesia_provider', userId: null, name: 'Nurse Anesthetist' },
        ],
      },
    });
  });

  test('a monitor that is not in use needs a short reason', () => {
    const d = complete();
    d.monitors.capnography.reason = '  ';
    expect(validateStart(d)).toEqual({ ok: false, errors: ['Capnography: give a short reason it is not in use.'] });
  });

  test('each mode asks for its own person', () => {
    const d = complete();
    d.provider = null;
    expect(validateStart(d)).toEqual({ ok: false, errors: ['Name the anesthesia provider.'] });
    d.staffingMode = 'surgeon_led';
    expect(validateStart(d)).toEqual({ ok: false, errors: ['Say who is watching the patient.'] });
    d.watcher = { userId: null, name: 'Nurse Watcher' };
    const led = validateStart(d);
    expect(led).toMatchObject({ ok: true, value: { noSeparateWatcher: false } });
    if (led.ok) expect(led.value.staff.map((s) => s.role)).toEqual(['surgeon', 'watcher']);
    d.staffingMode = 'local_only';
    d.watcher = null;
    const local = validateStart(d);
    if (local.ok) expect(local.value.staff.map((s) => s.role)).toEqual(['surgeon']);
    expect(local.ok).toBe(true);
  });

  test('the operating surgeon as the watcher is allowed and marked', () => {
    const d = complete();
    d.staffingMode = 'surgeon_led';
    d.watcher = { userId: 'u1', name: 'Dr Surgeon' };
    expect(hasNoSeparateWatcher(d)).toBe(true);
    expect(validateStart(d)).toMatchObject({ ok: true, value: { noSeparateWatcher: true } });
    d.surgeon = { userId: null, name: 'dr  surgeon' };
    d.watcher = { userId: null, name: 'Dr Surgeon ' };
    expect(hasNoSeparateWatcher(d)).toBe(true);
    d.staffingMode = 'provider';
    expect(hasNoSeparateWatcher(d)).toBe(false);
    expect(samePerson(null, d.watcher)).toBe(false);
    expect(samePerson({ userId: 'a', name: 'X' }, { userId: 'b', name: 'X' })).toBe(false);
    expect(samePerson({ userId: null, name: '' }, { userId: null, name: '' })).toBe(false);
  });

  test('the staff directory filters by any part of the name', () => {
    const people = [{ name: 'James Okafor' }, { name: 'Sara Haddad' }, { name: 'Omar James' }];
    expect(filterStaff(people, 'james')).toEqual([people[0], people[2]]);
    expect(filterStaff(people, 'okafor ja')).toEqual([people[0]]);
    expect(filterStaff(people, '  ')).toEqual(people);
    expect(filterStaff(people, 'zz')).toEqual([]);
  });
});
