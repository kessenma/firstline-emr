// packages/shared/src/anesthesia/webRecord.test.ts
// A case record prepared for reading on the web chart and on the printed page. These tests
// check the arranging and labelling; sums, page columns and Missing are tested where they live
// (record.test.ts, timeline.test.ts) and are compared here with those same functions.
import { describe, expect, test } from 'bun:test';
import type {
  AnesthesiaAssessmentRow,
  CaseControlledDrugRow,
  CaseRecordResponse,
  CaseStaffRow,
  CaseTemplateRow,
  DrugListRow,
  SurgicalCaseRow,
} from './api';
import { DRUG_LIST, NO_SEPARATE_WATCHER, staffingLabel, templateByKey, type DrugMark } from './catalog';
import { buildPage } from './grid';
import { missingList } from './missing';
import { at, checklist, dose, event, fluid, iso, monitors, reading } from './testing/fixtures';
import { doseTotals, totalText } from './totals';
import {
  caseHeader,
  caseListLine,
  caseView,
  chartAllergyLine,
  chartWeightLine,
  chartWeightOf,
  controlledDrugLines,
  entryLines,
  missingOfCase,
  monitorLines,
  pageEndMs,
  pauseLines,
  recordOf,
  recordReadAtMs,
  signedLine,
  staffLines,
  templateOfCase,
  totalLines,
} from './webRecord';

const server = { patientId: 'patient-1', receivedAt: iso('14:00'), updatedAt: iso('14:00'), struckById: null, replaces: null, addendum: false, uploadedById: null };
const row = <T extends object>(entry: T, over: Record<string, unknown> = {}) => ({ ...entry, ...server, ...over });

function surgicalCase(over: Partial<SurgicalCaseRow> = {}): SurgicalCaseRow {
  return {
    id: 'case-1',
    patientId: 'patient-1',
    encounterId: null,
    missionId: null,
    hospital: null,
    operation: 'Tibial nail',
    staffingMode: 'provider',
    technique: 'Spinal',
    templateKey: 'spinal',
    monitors: monitors('pulse_oximeter', 'bp_cuff'),
    skippedSteps: [],
    noSeparateWatcher: false,
    status: 'running',
    chartingUserId: null,
    chartingUserName: null,
    chartingDeviceId: null,
    chartingSince: null,
    createdAt: iso('13:55'),
    createdById: 'user-1',
    createdByName: 'Dr Test',
    deviceId: 'device-1',
    signedAt: null,
    signedById: null,
    signedByName: null,
    receivedAt: iso('13:55'),
    updatedAt: iso('13:55'),
    ...over,
  } as SurgicalCaseRow;
}

/** A row of an organization's own drug list (made up). */
function drugRow(over: Partial<DrugListRow>): DrugListRow {
  return {
    id: `drug-${over.key}`,
    key: 'sample',
    name: 'Sample drug',
    strengths: [],
    unit: 'g',
    route: 'IV',
    drugClass: null,
    controlled: false,
    antibiotic: false,
    active: true,
    position: 0,
    updatedById: null,
    updatedByName: null,
    createdAt: iso('09:00'),
    updatedAt: iso('09:00'),
    ...over,
  };
}

function staff(over: Partial<CaseStaffRow>): CaseStaffRow {
  return {
    id: `staff-${over.name}`,
    caseId: 'case-1',
    patientId: 'patient-1',
    userId: null,
    name: 'Someone',
    role: 'surgeon',
    providerType: null,
    fromAt: iso('14:00'),
    untilAt: null,
    createdAt: iso('14:00'),
    authorId: 'user-1',
    authorName: 'Dr Test',
    deviceId: 'device-1',
    status: 'final',
    struckAt: null,
    struckById: null,
    struckByName: null,
    uploadedById: null,
    receivedAt: iso('14:00'),
    updatedAt: iso('14:00'),
    ...over,
  } as CaseStaffRow;
}

function response(over: Partial<CaseRecordResponse> = {}): CaseRecordResponse {
  return {
    case: surgicalCase(),
    staff: [],
    events: [],
    doses: [],
    fluids: [],
    readings: [],
    checklists: [],
    controlledDrugs: [],
    assessments: [],
    ...over,
  } as CaseRecordResponse;
}

describe('the weight and the allergies come from the chart', () => {
  test('the latest weighed reading wins, with its date', () => {
    const weight = chartWeightOf({ value: 80, unit: 'kg' }, [
      { valueNum: 61, unit: 'kg', effectiveAt: iso('08:00') },
      { valueNum: '62.5', unit: 'kg', effectiveAt: iso('10:00') },
      { valueNum: null, unit: 'kg', effectiveAt: iso('11:00') },
    ]);
    expect(weight).toEqual({ kg: 62.5, measuredAt: iso('10:00') });
    expect(chartWeightLine(weight)).toBe('62.5 kg, weighed 3 Mar 2026');
  });

  test('without a reading, the weight typed on Patient Info, which has no date', () => {
    const weight = chartWeightOf({ value: '70', unit: 'kg' }, []);
    expect(weight).toEqual({ kg: 70, measuredAt: null });
    expect(chartWeightLine(weight)).toBe('70 kg, date not recorded');
  });

  test('pounds are shown in kilograms', () => {
    const weight = chartWeightOf({ value: 220, unit: '[lb_av]' }, []);
    expect(weight?.kg).toBeGreaterThan(99);
    expect(weight?.kg).toBeLessThan(100);
    expect(chartWeightLine(weight)).toBe('99.8 kg, date not recorded');
    // A unit nobody knows is not guessed at.
    expect(chartWeightOf({ value: 220, unit: 'stone' }, [])).toBeNull();
  });

  test('no weight says so', () => {
    expect(chartWeightOf(null, [])).toBeNull();
    expect(chartWeightOf({ value: '', unit: 'kg' }, [])).toBeNull();
    expect(chartWeightLine(null)).toBe('No weight on the chart');
  });

  test('allergies: not recorded is different from none known', () => {
    expect(chartAllergyLine([])).toBe('Allergies: not recorded');
  });
});

describe('the case list and the header', () => {
  test('one line per case: operation, date, staffing, status, who charted', () => {
    const line = caseListLine(surgicalCase({ status: 'signed', chartingUserName: 'Dr Chart' }));
    expect(line.operation).toBe('Tibial nail');
    expect(line.day).toBe('3 Mar 2026');
    expect(line.status).toBe('Signed');
    expect(line.chartedBy).toBe('Dr Chart');
    expect(line.mode.length).toBeGreaterThan(0);
    // Nobody took over the charting: the one who made the case.
    expect(caseListLine(surgicalCase()).chartedBy).toBe('Dr Test');
  });

  test('monitors: in use, or not in use with the reason', () => {
    const lines = monitorLines(monitors('pulse_oximeter'));
    expect(lines.find((m) => m.key === 'pulse_oximeter')).toMatchObject({ inUse: true, reason: '' });
    expect(lines.find((m) => m.key === 'ecg')).toMatchObject({ inUse: false, reason: 'Not available here' });
    expect(lines).toHaveLength(5);
  });

  test('who was on it, in the order they started, with a struck one kept', () => {
    const lines = staffLines([
      staff({ name: 'Nurse Watch', role: 'watcher', fromAt: iso('14:10') }),
      staff({ name: 'Dr Cut', role: 'surgeon', fromAt: iso('14:00'), untilAt: iso('15:10') }),
      staff({ name: 'Dr Gas', role: 'anesthesia_provider', providerType: 'nurse_anesthetist', fromAt: iso('14:05'), status: 'entered_in_error' }),
    ]);
    expect(lines.map((l) => l.name)).toEqual(['Dr Cut', 'Dr Gas', 'Nurse Watch']);
    expect(lines[0].when).toBe('14:00 to 15:10');
    expect(lines[1].role).toBe('Anesthesia provider (nurse anesthetist)');
    expect(lines[1].struck).toBe(true);
    expect(lines[2].role).toBe('Watching the patient');
    expect(lines[2].when).toBe('from 14:10');
  });

  test('"No separate person watching" is said when so', () => {
    const template = { name: 'Spinal' };
    expect(caseHeader(response(), template).watcherNote).toBeNull();
    const header = caseHeader(response({ case: surgicalCase({ noSeparateWatcher: true, staffingMode: 'surgeon_led' }) }), template);
    expect(header.watcherNote).toBe(NO_SEPARATE_WATCHER);
    // The line beside it must not promise a watcher.
    expect(header.mode).toBe('Surgeon-led');
    expect(header.mode).not.toContain('with a watcher');
    const listed = caseListLine(surgicalCase({ noSeparateWatcher: true, staffingMode: 'surgeon_led' }));
    expect(listed.mode).toBe(`Surgeon-led · ${NO_SEPARATE_WATCHER}`);
    // With a watcher, the catalog's own label.
    const watched = caseHeader(response({ case: surgicalCase({ noSeparateWatcher: false, staffingMode: 'surgeon_led' }) }), template);
    expect(watched.mode).toBe(staffingLabel('surgeon_led'));
  });

  test('who signed and when', () => {
    expect(signedLine({ status: 'running', signedAt: null, signedByName: null })).toBe('Not signed');
    expect(signedLine({ status: 'signed', signedAt: iso('15:40'), signedByName: 'Dr Test' })).toBe(
      'Signed by Dr Test on 3 Mar 2026 at 15:40',
    );
  });

  test('the template of a case: the organization row, a retired one too, else the built-in', () => {
    const own = { key: 'spinal', name: 'Our spinal', steps: ['anesthesia_start'], reminders: [], active: false } as unknown as CaseTemplateRow;
    expect(templateOfCase('spinal', [own]).name).toBe('Our spinal');
    expect(templateOfCase('spinal', []).name).toBe(templateByKey('spinal')?.name ?? '');
    expect(templateOfCase('gone', [])).toEqual({ key: 'gone', name: 'gone', steps: [], reminders: [] });
  });
});

describe('entries, top to bottom', () => {
  const wrong = row(dose('Ketamine', 70, 'mg', '14:05', { id: 'd-wrong', status: 'entered_in_error', struckAt: iso('14:07'), struckByName: 'Dr Test' }));
  const right = row(dose('Ketamine', 50, 'mg', '14:05', { id: 'd-right' }), { replaces: 'd-wrong' });
  const late = row(event('note', '15:50', { id: 'e-late', detail: 'Dressing checked' }), { addendum: true });
  const res = response({
    events: [row(event('anesthesia_start', '14:00', { id: 'e-start' })), late] as CaseRecordResponse['events'],
    doses: [right, wrong] as CaseRecordResponse['doses'],
  });

  test('a struck entry stays, struck, beside the entry that replaced it', () => {
    const lines = entryLines(res);
    expect(lines.map((l) => l.id)).toContain('d-wrong');
    const struck = lines.find((l) => l.id === 'd-wrong');
    expect(struck?.struck).toBe(true);
    expect(struck?.replacedBy?.id).toBe('d-right');
    expect(struck?.replacedBy?.text).toContain('50 mg');
    const replacement = lines.find((l) => l.id === 'd-right');
    expect(replacement?.struck).toBe(false);
    expect(replacement?.corrects).toContain('70 mg');
  });

  test('oldest first, and an entry made after signing is marked', () => {
    const lines = entryLines(res);
    expect(lines[0].id).toBe('e-start');
    expect(lines[lines.length - 1].id).toBe('e-late');
    expect(lines[lines.length - 1].addendum).toBe(true);
    expect(lines[0].addendum).toBe(false);
  });

  test('a struck entry with no replacement says so by carrying none', () => {
    const alone = response({ doses: [wrong] as CaseRecordResponse['doses'] });
    expect(entryLines(alone)[0].replacedBy).toBeNull();
  });

  test('a charting change the server wrote reads as a note and counts as nothing else', () => {
    const record = recordOf(
      response({
        events: [row(event('note', '14:20', { id: 'e-h', detail: 'Dr A handed the charting to Dr B' }), { kind: 'charting_handover' })] as CaseRecordResponse['events'],
      }),
    );
    expect(record.events[0].kind).toBe('note');
    expect(record.events[0].detail).toBe('Dr A handed the charting to Dr B');
  });
});

describe('totals are the shared sums', () => {
  const doses = [
    dose('Ketamine', 50, 'mg', '14:05'),
    dose('Ketamine', 20, 'mg', '14:30', { route: 'IM' }),
    dose('Ketamine', 99, 'mg', '14:40', { status: 'entered_in_error' }),
    dose('Cefazolin', 2, 'g', '14:02'),
  ];
  const fluids = [fluid('fluid_in', 500, '14:10'), fluid('fluid_in', 250, '14:50'), fluid('blood_loss', 150, '14:45')];

  test('every drug line equals doseTotals, and a struck dose is not counted', () => {
    const lines = totalLines({ doses, fluids });
    const shared = doseTotals(doses);
    expect(lines.drugs.map((l) => l.total)).toEqual(shared.map(totalText));
    const ketamine = lines.drugs.find((l) => l.label === 'Ketamine');
    expect(ketamine?.total).toBe('70 mg');
    expect(ketamine?.routes).toEqual(['IV', 'IM']);
  });

  test('fluids: one line per kind that has any', () => {
    const lines = totalLines({ doses, fluids }).fluids;
    expect(lines.map((l) => l.total)).toEqual(['750 ml', '150 ml']);
    expect(totalLines({ doses: [], fluids: [] })).toEqual({ drugs: [], fluids: [] });
  });
});

describe('checklist pauses', () => {
  test('all three are listed; one not done says so', () => {
    const lines = pauseLines([checklist('checklist_1', '13:58', { answers: { identity: 'done' } })]);
    expect(lines).toHaveLength(3);
    expect(lines[0].time).toBe('13:58');
    expect(lines[0].summary).toMatch(/^1 of \d+/);
    expect(lines[0].items.filter((i) => i.answer === 'Done').length).toBeLessThanOrEqual(1);
    expect(lines[1].time).toBeNull();
    expect(lines[1].summary).toBeNull();
    expect(lines[1].items.every((i) => i.answer === null)).toBe(true);
  });

  test('a struck pause stays beside its replacement', () => {
    const lines = pauseLines([
      checklist('checklist_2', '14:10', { status: 'entered_in_error' }),
      checklist('checklist_2', '14:12'),
    ]);
    const second = lines.filter((l) => l.title === lines[1].title);
    expect(second.map((l) => l.struck)).toEqual([true, false]);
  });
});

describe('the controlled-drug log', () => {
  test('the amount given is added up from the doses, never typed twice', () => {
    const doses = [dose('Fentanyl', 50, 'mcg', '14:05'), dose('Fentanyl', 25, 'mcg', '14:40')];
    const line = { ...server, id: 'c-1', caseId: 'case-1', happenedAt: iso('15:00'), enteredAt: iso('15:00'), authorId: 'user-1', authorName: 'Dr Test', deviceId: 'device-1', status: 'final', struckAt: null, struckByName: null, drug: 'Fentanyl', drugKey: null, drawnUp: 100, wasted: 25, unit: 'mcg', witnessUserId: null, witnessName: 'Nurse Watch' } as CaseControlledDrugRow;
    const [out] = controlledDrugLines([line], doses);
    expect(out).toMatchObject({ drug: 'Fentanyl', drawnUp: '100 mcg', given: '75 mcg', wasted: '25 mcg', witness: 'Nurse Watch', struck: false });
    const [none] = controlledDrugLines([{ ...line, drug: 'Morphine', drawnUp: null, wasted: null, witnessName: null }], doses);
    expect(none).toMatchObject({ drawnUp: '', given: '', wasted: '', witness: '' });
  });
});

describe('Missing and the page are the shared ones', () => {
  const record = {
    events: [row(event('anesthesia_start', '14:00')), row(event('incision', '14:20'))] as CaseRecordResponse['events'],
    readings: [row(reading('14:00')), row(reading('14:05')), row(reading('14:30'))] as CaseRecordResponse['readings'],
  };

  test('a signed record is read at its signature, a running one now', () => {
    expect(recordReadAtMs({ status: 'signed', signedAt: iso('15:40') }, at('18:00'))).toBe(at('15:40'));
    expect(recordReadAtMs({ status: 'running', signedAt: null }, at('18:00'))).toBe(at('18:00'));
  });

  test('the Missing list equals missingList() on the same record', () => {
    const res = response({ ...record, case: surgicalCase({ status: 'signed', signedAt: iso('14:40') }) });
    const template = templateOfCase('spinal', []);
    const ours = missingOfCase({ response: res, template, drugs: [], weightKg: null, nowMs: at('20:00') });
    const shared = missingList({
      anesCase: { staffingMode: res.case.staffingMode, monitors: res.case.monitors },
      template,
      record: recordOf(res),
      drugs: DRUG_LIST,
      weightKg: null,
      nowMs: at('14:40'),
    });
    expect(ours).toEqual(shared);
    expect(ours.length).toBeGreaterThan(0);
  });

  test('an antibiotic the organization marked on its drug list counts in the Missing list', () => {
    const line = 'No dose marked as an antibiotic before incision';
    const texts = (doses: unknown[], drugs: readonly DrugMark[]) =>
      missingOfCase({
        response: response({ ...record, doses: doses as CaseRecordResponse['doses'] }),
        template: templateOfCase('spinal', []),
        drugs,
        weightKg: 62,
        nowMs: at('15:00'),
      }).map((m) => m.text);
    const own = [drugRow({ key: 'samplecillin', antibiotic: true }), drugRow({ key: 'retired_abx', antibiotic: true, active: false })];
    const marked = row(dose('Samplecillin', 2, 'g', '14:10', { drugKey: 'samplecillin' }));
    // Incision is at 14:20. Before it, the organization's mark clears the line.
    expect(texts([marked], own)).not.toContain(line);
    // The organization has no list of its own: the key is not known, so the line stays.
    expect(texts([marked], [])).toContain(line);
    // After incision it does not clear the line.
    expect(texts([row(dose('Samplecillin', 2, 'g', '14:25', { drugKey: 'samplecillin' }))], own)).toContain(line);
    // Typed free, with no drug key: the app does not know what it was.
    expect(texts([row(dose('Samplecillin', 2, 'g', '14:10'))], own)).toContain(line);
    // A drug since retired from the pick list still counts for the dose charted from it.
    expect(texts([row(dose('Old antibiotic', 1, 'g', '14:10', { drugKey: 'retired_abx' }))], own)).not.toContain(line);
    // The built-in "Antibiotic" button still clears it, with or without an organization list.
    const builtIn = row(dose('Antibiotic: cefazolin', 2, 'g', '14:10', { drugKey: 'antibiotic' }));
    expect(texts([builtIn], [])).not.toContain(line);
    expect(texts([builtIn], own)).not.toContain(line);
    // caseView hands the list on.
    const view = (drugs: readonly DrugMark[]) =>
      caseView({ response: response({ ...record, doses: [marked] as CaseRecordResponse['doses'] }), templates: [], drugs, weightKg: 62, nowMs: at('15:00') });
    expect(view(own).missing.map((m) => m.text)).not.toContain(line);
    expect(view([]).missing.map((m) => m.text)).toContain(line);
  });

  test('the page ends at the last thing charted, not at now', () => {
    const res = response(record);
    expect(pageEndMs(recordOf(res), at('20:00'))).toBe(at('14:30'));
    expect(pageEndMs(recordOf(response()), at('13:55'))).toBe(at('13:55'));
  });

  test('caseView puts it together and shows the newest assessment', () => {
    const assessment = (clock: string, over: Partial<AnesthesiaAssessmentRow> = {}) =>
      ({ id: `a-${clock}`, happenedAt: iso(clock), enteredAt: iso(clock), status: 'final', ready: true, ...over }) as AnesthesiaAssessmentRow;
    const res = response(record);
    const view = caseView({
      response: res,
      templates: [],
      drugs: [],
      patientAssessments: [assessment('09:00'), assessment('10:00', { ready: false })],
      weightKg: 62,
      nowMs: at('20:00'),
    });
    expect(view.page).toEqual(buildPage(recordOf(res), at('14:30')));
    expect(view.assessment?.id).toBe('a-10:00');
    expect(view.header.operation).toBe('Tibial nail');
    expect(view.entries).toHaveLength(5);
    expect(view.pauses).toHaveLength(3);
    // An assessment made for this case comes before the patient's others.
    const own = caseView({
      response: response({ ...record, assessments: [assessment('08:00')] }),
      templates: [],
      drugs: [],
      patientAssessments: [assessment('10:00')],
      weightKg: null,
      nowMs: at('20:00'),
    });
    expect(own.assessment?.id).toBe('a-08:00');
  });
});
