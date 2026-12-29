// packages/shared/src/anesthesia/facts.test.ts
// The facts other screens read from the record: key facts of the assessment, given in theatre,
// a case's facts for the theatre list, and the text a procedure note is filled with.
// Made-up people and cases; dose numbers are arbitrary and stand for "what someone typed".
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AnesthesiaAssessmentRow, CaseRecordResponse, CaseStaffRow, SurgicalCaseRow } from './api';
import {
  ASA_LISTED_FROM,
  NO_ASSESSMENT,
  NO_KEY_FACTS,
  NOTE_FILL_HEADING,
  assessmentOfCase,
  caseChoiceLabel,
  caseDay,
  fillNoteFromCase,
  givenInTheatre,
  givenInTheatreRows,
  keyFacts,
  listFacts,
  noteHasCaseLines,
  procedureNoteFill,
  startedCases,
} from './facts';
import { lastReadingLine } from './rounds';
import { at, dose, event, fluid, iso, monitors, reading } from './testing/fixtures';
import { caseHeader, caseListLine, missingOfCase, templateOfCase } from './webRecord';

const server = { patientId: 'patient-1', receivedAt: iso('14:00'), updatedAt: iso('14:00'), struckById: null, replaces: null, addendum: false, uploadedById: null };
const row = <T extends object>(entry: T, over: Record<string, unknown> = {}) => ({ ...entry, ...server, ...over });

function surgicalCase(over: Partial<SurgicalCaseRow> = {}): SurgicalCaseRow {
  return {
    id: 'case-1',
    patientId: 'patient-1',
    encounterId: null,
    missionId: null,
    hospital: null,
    operation: 'Made-up tibial nail',
    staffingMode: 'provider',
    technique: 'Spinal',
    templateKey: 'spinal',
    monitors: monitors('pulse_oximeter', 'bp_cuff'),
    skippedSteps: [],
    noSeparateWatcher: false,
    status: 'running',
    chartingUserId: 'user-1',
    chartingUserName: 'Dr Made-up Charter',
    chartingDeviceId: 'device-1',
    chartingSince: iso('13:55'),
    createdAt: iso('13:55'),
    createdById: 'user-1',
    createdByName: 'Dr Made-up Maker',
    deviceId: 'device-1',
    signedAt: null,
    signedById: null,
    signedByName: null,
    receivedAt: iso('13:55'),
    updatedAt: iso('13:55'),
    ...over,
  } as SurgicalCaseRow;
}

function response(over: Partial<CaseRecordResponse> = {}): CaseRecordResponse {
  return { case: surgicalCase(), staff: [], events: [], doses: [], fluids: [], readings: [], checklists: [], controlledDrugs: [], assessments: [], ...over } as CaseRecordResponse;
}

function staff(name: string, role: CaseStaffRow['role'], over: Partial<CaseStaffRow> = {}): CaseStaffRow {
  return {
    ...server,
    id: `staff-${name}-${role}`,
    caseId: 'case-1',
    userId: null,
    name,
    role,
    providerType: null,
    fromAt: iso('14:00'),
    untilAt: null,
    createdAt: iso('14:00'),
    authorId: 'user-1',
    authorName: 'Dr Test',
    deviceId: 'device-1',
    status: 'final',
    struckAt: null,
    struckByName: null,
    ...over,
  } as CaseStaffRow;
}

function assessment(id: string, clock: string, over: Partial<AnesthesiaAssessmentRow> = {}): AnesthesiaAssessmentRow {
  return {
    ...server,
    id,
    caseId: null,
    happenedAt: iso(clock),
    enteredAt: iso(clock),
    authorId: 'user-2',
    authorName: 'Dr Made-up Assessor',
    deviceId: 'web',
    status: 'final',
    struckAt: null,
    struckByName: null,
    asaClass: null,
    asaEmergency: false,
    airway: {},
    lastSolidsAt: null,
    lastClearFluidsAt: null,
    history: {},
    plan: null,
    consentNoted: false,
    ready: false,
    note: null,
    ...over,
  } as AnesthesiaAssessmentRow;
}

const struck = { status: 'entered_in_error' as const, struckAt: iso('12:00'), struckByName: 'Dr Test' };

describe('key facts of the assessment before', () => {
  test('no assessment, or only struck ones: "No assessment"', () => {
    expect(keyFacts([])).toEqual({
      assessmentId: null,
      assessedAt: null,
      asa: '',
      airway: [],
      expectedDifficultAirway: null,
      history: [],
      line: NO_ASSESSMENT,
    });
    expect(keyFacts([assessment('a-1', '09:00', { asaClass: 4, ...struck })]).line).toBe(NO_ASSESSMENT);
    expect(NO_ASSESSMENT).toBe('No assessment');
  });

  test('read from the newest assessment that is not struck: a newer struck one is passed over', () => {
    const older = assessment('a-old', '08:00', { asaClass: 2 });
    const newerStruck = assessment('a-new', '09:00', { asaClass: 4, asaEmergency: true, history: { heart: 'yes' }, ...struck });
    const facts = keyFacts([newerStruck, older]);
    expect(facts.assessmentId).toBe('a-old');
    expect(facts.assessedAt).toBe(iso('08:00'));
    expect(facts.line).toBe('ASA II');
  });

  test('the class, each airway finding that is not normal, and the history answered yes, in the form\'s order', () => {
    const facts = keyFacts([
      assessment('a-1', '09:00', {
        asaClass: 3,
        airway: { teeth: 'loose', mouth_opening: 'limited', mallampati: '3', neck_movement: 'normal', note: 'made-up free text' },
        history: { diabetes: 'yes', blood_pressure: 'yes', smoker: 'no', note: 'made-up free text' },
      }),
    ]);
    expect(facts.asa).toBe('III');
    expect(facts.airway).toEqual([
      { key: 'mallampati', text: 'Mallampati III' },
      { key: 'mouth_opening', text: 'Mouth opening limited' },
      { key: 'teeth', text: 'Loose teeth' },
    ]);
    expect(facts.history).toEqual([
      { key: 'blood_pressure', text: 'High blood pressure' },
      { key: 'diabetes', text: 'Diabetes' },
    ]);
    expect(facts.line).toBe('ASA III · Mallampati III · Mouth opening limited · Loose teeth · High blood pressure · Diabetes');
  });

  test('"Normal" and "Nothing to note" are not listed; a history item answered no is not listed', () => {
    const facts = keyFacts([
      assessment('a-1', '09:00', { airway: { mouth_opening: 'normal', neck_movement: 'normal', teeth: 'nothing' }, history: { heart: 'no' } }),
    ]);
    expect(facts.airway).toEqual([]);
    expect(facts.history).toEqual([]);
    expect(facts.line).toBe(NO_KEY_FACTS);
  });

  test('it lists what was recorded and judges nothing: every Mallampati class is named as picked', () => {
    for (const [value, numeral] of [['1', 'I'], ['2', 'II'], ['3', 'III'], ['4', 'IV']]) {
      expect(keyFacts([assessment('a', '09:00', { airway: { mallampati: value } })]).line).toBe(`Mallampati ${numeral}`);
    }
    // A phone may keep the class as a number.
    expect(keyFacts([assessment('a', '09:00', { airway: { mallampati: 2 } })]).line).toBe('Mallampati II');
    // An answer the form does not have is not guessed at.
    expect(keyFacts([assessment('a', '09:00', { airway: { mallampati: '9', teeth: 'golden' } })]).line).toBe(NO_KEY_FACTS);
  });

  test('the tick "Airway expected to be difficult" is listed when a person answered yes', () => {
    const facts = keyFacts([assessment('a', '09:00', { asaClass: 3, airway: { mallampati: '3', expected_difficult: 'yes' }, history: { diabetes: 'yes' } })]);
    expect(facts.expectedDifficultAirway).toBe('yes');
    expect(facts.airway).toEqual([
      { key: 'mallampati', text: 'Mallampati III' },
      { key: 'expected_difficult', text: 'Airway expected to be difficult' },
    ]);
    expect(facts.line).toBe('ASA III · Mallampati III · Airway expected to be difficult · Diabetes');
  });

  test('answered no: kept as given, and not listed as a finding', () => {
    const facts = keyFacts([assessment('a', '09:00', { airway: { mallampati: '2', expected_difficult: 'no' } })]);
    expect(facts.expectedDifficultAirway).toBe('no');
    expect(facts.line).toBe('Mallampati II');
    expect(keyFacts([assessment('a', '09:00', { airway: { expected_difficult: 'no' } })]).line).toBe(NO_KEY_FACTS);
  });

  test('an assessment without the tick says nothing about it, whatever the other findings are', () => {
    const old = keyFacts([assessment('a', '09:00', { airway: { mallampati: '4', mouth_opening: 'limited', neck_movement: 'limited' } })]);
    expect(old.expectedDifficultAirway).toBeNull();
    expect(old.line).toBe('Mallampati IV · Mouth opening limited · Neck movement limited');
    expect(old.line).not.toContain('expected to be difficult');
    // A struck assessment that said yes is passed over: the newest one that stands has no answer.
    const facts = keyFacts([
      assessment('a-new', '10:00', { airway: { expected_difficult: 'yes' }, ...struck }),
      assessment('a-old', '09:00', { airway: { mallampati: '1' } }),
    ]);
    expect(facts.expectedDifficultAirway).toBeNull();
    expect(facts.line).toBe('Mallampati I');
  });

  test('the class reads as the assessment card reads it, emergency mark included', () => {
    expect(keyFacts([assessment('a', '09:00', { asaClass: 4, asaEmergency: true })]).line).toBe('ASA IV E');
    expect(keyFacts([assessment('a', '09:00', { asaClass: null, asaEmergency: true })]).line).toBe('ASA E');
    expect(keyFacts([assessment('a', '09:00', { asaClass: 1 })]).asa).toBe('I');
  });

  test('a case reads the newest assessment made for it, else the patient\'s newest', () => {
    const own = assessment('a-own', '08:00', { caseId: 'case-1' });
    const patients = assessment('a-patient', '10:00');
    expect(assessmentOfCase([own], [own, patients])?.id).toBe('a-own');
    expect(assessmentOfCase([], [own, patients])?.id).toBe('a-patient');
    expect(assessmentOfCase([{ ...own, ...struck }], [patients])?.id).toBe('a-patient');
    expect(assessmentOfCase([], [])).toBeNull();
  });
});

describe('given in theatre', () => {
  const first = {
    case: surgicalCase({ id: 'case-old', operation: 'Made-up first operation', createdAt: iso('08:00') }),
    doses: [
      dose('Ketamine', 50, 'mg', '08:30', { id: 'd-2' }),
      dose('Antibiotic', 1, 'g', '08:10', { id: 'd-1' }),
      dose('Ketamine', 70, 'mg', '08:20', { id: 'd-struck', ...struck }),
    ],
  };
  const second = {
    case: surgicalCase({ id: 'case-new', operation: 'Made-up second operation', createdAt: iso('16:00') }),
    doses: [dose('Fentanyl', 100, 'mcg', '16:10', { id: 'd-3', route: null }), dose('Atropine', 0.5, 'mg', '16:20', { id: 'd-4', route: 'IM' })],
  };
  const onlyStruck = { case: surgicalCase({ id: 'case-none', createdAt: iso('18:00') }), doses: [dose('Ketamine', 13, 'mg', '18:05', { ...struck })] };

  test('one line per dose that is not struck, under its case and the case\'s day', () => {
    const groups = givenInTheatre([first, second, onlyStruck]);
    expect(groups.map((g) => g.caseId)).toEqual(['case-new', 'case-old']);
    expect(groups[1].lines.map((l) => l.id)).toEqual(['d-1', 'd-2']);
    expect(groups[1].operation).toBe('Made-up first operation');
    expect(groups[1].day).toBe(caseDay(first.case));
    expect(groups.flatMap((g) => g.lines.map((l) => l.id))).not.toContain('d-struck');
  });

  test('the dose and its unit are written as typed, and nothing is converted or added up', () => {
    const [newest] = givenInTheatre([second]);
    expect(newest.lines).toEqual([
      { id: 'd-3', happenedAt: iso('16:10'), time: '16:10', drug: 'Fentanyl', amount: '100 mcg', route: null, text: 'Fentanyl 100 mcg' },
      { id: 'd-4', happenedAt: iso('16:20'), time: '16:20', drug: 'Atropine', amount: '0.5 mg', route: 'IM', text: 'Atropine 0.5 mg IM' },
    ]);
  });

  test('the day is the one the record\'s header and the list of cases show', () => {
    expect(caseDay(first.case)).toBe(caseHeader(response({ case: first.case }), { name: 'x' }).day);
    expect(caseDay(first.case)).toBe(caseListLine(first.case).day);
  });

  test('no case, or no dose: nothing', () => {
    expect(givenInTheatre([])).toEqual([]);
    expect(givenInTheatre([{ case: surgicalCase(), doses: [] }, onlyStruck])).toEqual([]);
  });
});

describe('a case\'s facts for the theatre list', () => {
  const running = () =>
    response({
      events: [row(event('anesthesia_start', '14:00'))] as CaseRecordResponse['events'],
      readings: [
        row(reading('14:05')),
        row(reading('14:36', { pulse: 81, systolic: 121, diastolic: 77, spo2: 97 })),
        row(reading('14:40', { pulse: 250, ...struck })),
      ] as CaseRecordResponse['readings'],
      doses: [row(dose('Ketamine', 50, 'mg', '14:05'))] as CaseRecordResponse['doses'],
    });
  const facts = (res: CaseRecordResponse, clock = '14:42', patientAssessments: AnesthesiaAssessmentRow[] = []) =>
    listFacts({ response: res, templates: [], drugs: [], patientAssessments, weightKg: 62, nowMs: at(clock) });

  test('time since the charted anesthesia start, and who is charting', () => {
    const f = facts(running());
    expect(f.startedAt).toBe(iso('14:00'));
    expect(f.sinceStartMs).toBe(42 * 60_000);
    expect(f.sinceStart).toBe('42 min');
    expect(f.chartingBy).toBe('Dr Made-up Charter');
    expect(facts(running(), '15:05').sinceStart).toBe('1 h 05 min');
  });

  test('before the start is charted there is no time, and with nobody charting no name', () => {
    const f = facts(response({ case: surgicalCase({ status: 'planned', chartingUserName: null }) }));
    expect(f.startedAt).toBeNull();
    expect(f.sinceStartMs).toBeNull();
    expect(f.sinceStart).toBeNull();
    expect(f.chartingBy).toBeNull();
    expect(f.lastRound).toBeNull();
  });

  test('the count of Missing lines is the length of the case\'s own Missing list', () => {
    const res = running();
    const missing = missingOfCase({ response: res, template: templateOfCase('spinal', []), drugs: [], weightKg: 62, nowMs: at('14:42') });
    expect(missing.length).toBeGreaterThan(0);
    expect(facts(res).missingCount).toBe(missing.length);
    expect(listFacts({ response: res, templates: [], drugs: [], weightKg: null, nowMs: at('14:42') }).missingCount).toBe(missing.length + 1);
  });

  test('the last round that is not struck, in the record\'s words, with its time and its age', () => {
    const f = facts(running());
    expect(f.lastRound).toEqual({
      at: iso('14:36'),
      time: '14:36',
      text: lastReadingLine(reading('14:36', { pulse: 81, systolic: 121, diastolic: 77, spo2: 97 })),
      ageMs: 6 * 60_000,
      age: '6 min ago',
    });
    expect(f.lastRound?.text).toBe('121/77 · pulse 81 · SpO2 97');
  });

  test('a value is read back as charted, whatever it is: no word is added to it', () => {
    const res = response({ readings: [row(reading('14:36', { pulse: 250, systolic: 40, diastolic: 20, spo2: 60 }))] as CaseRecordResponse['readings'] });
    expect(facts(res).lastRound?.text).toBe('40/20 · pulse 250 · SpO2 60');
    expect(Object.keys(facts(res)).sort()).toEqual(['asa', 'chartingBy', 'lastRound', 'missingCount', 'sinceStart', 'sinceStartMs', 'startedAt']);
  });

  test('a signed record is read at its signature: the clock stopped at anesthesia end', () => {
    const res = response({
      case: surgicalCase({ status: 'signed', signedAt: iso('15:40'), signedByName: 'Dr Made-up Signer' }),
      events: [row(event('anesthesia_start', '14:00')), row(event('anesthesia_end', '15:30'))] as CaseRecordResponse['events'],
      readings: [row(reading('15:25'))] as CaseRecordResponse['readings'],
    });
    const f = facts(res, '23:00');
    expect(f.sinceStart).toBe('1 h 30 min');
    expect(f.lastRound?.age).toBe('15 min ago');
  });

  test('the ASA class is named only when the recorded class is 4 or higher', () => {
    expect(ASA_LISTED_FROM).toBe(4);
    const withClass = (asaClass: number | null, asaEmergency = false) => facts(running(), '14:42', [assessment('a', '09:00', { asaClass, asaEmergency })]).asa;
    expect(withClass(1)).toBeNull();
    expect(withClass(3)).toBeNull();
    expect(withClass(4)).toBe('IV');
    expect(withClass(5, true)).toBe('V E');
    expect(withClass(6)).toBe('VI');
    expect(withClass(null, true)).toBeNull();
    expect(facts(running()).asa).toBeNull();
  });

  test('the class comes from the assessment the case view shows, and a struck one is passed over', () => {
    const res = { ...running(), assessments: [assessment('a-own', '08:00', { caseId: 'case-1', asaClass: 2 })] } as CaseRecordResponse;
    expect(facts(res, '14:42', [assessment('a-patient', '10:00', { asaClass: 5 })]).asa).toBeNull();
    expect(facts(running(), '14:42', [assessment('a-struck', '10:00', { asaClass: 5, ...struck }), assessment('a-old', '09:00', { asaClass: 3 })]).asa).toBeNull();
  });
});

describe('the text "Fill from the case" writes', () => {
  const full = response({
    case: surgicalCase({ operation: ' Made-up tibial nail ', technique: 'Spinal' }),
    staff: [
      staff('Dr Made-up Surgeon', 'surgeon'),
      staff('Dr Made-up Second', 'surgeon', { fromAt: iso('14:30') }),
      staff('Dr Made-up Surgeon', 'surgeon', { id: 'again', fromAt: iso('15:00') }),
      staff('Made-up Provider', 'anesthesia_provider'),
      staff('Made-up Wrong', 'anesthesia_provider', { ...struck }),
      staff('Made-up Nurse', 'nurse'),
    ],
    events: [
      row(event('anesthesia_start', '14:00')),
      row(event('incision', '14:20')),
      row(event('surgery_end', '15:10')),
      row(event('anesthesia_end', '15:30')),
      row(event('note', '14:40', { detail: 'Made-up note' })),
    ] as CaseRecordResponse['events'],
    fluids: [
      row(fluid('fluid_in', 500, '14:10')),
      row(fluid('fluid_in', 250, '14:50')),
      row(fluid('blood_loss', 150, '14:45')),
      row(fluid('blood_loss', 900, '14:46', { ...struck })),
      row(fluid('urine', 200, '15:00')),
    ] as CaseRecordResponse['fluids'],
    doses: [row(dose('Ketamine', 50, 'mg', '14:05'))] as CaseRecordResponse['doses'],
    assessments: [assessment('a-1', '09:00', { caseId: 'case-1', asaClass: 2 })],
  });

  test('the operation for Procedure Name, and one line for each thing that was charted', () => {
    const fill = procedureNoteFill({ response: full });
    expect(fill.procedureName).toBe('Made-up tibial nail');
    expect(fill.lines).toEqual([
      `${NOTE_FILL_HEADING}, ${caseDay(full.case)}`,
      'Anesthesia start 14:00 · Incision 14:20 · Surgery end 15:10 · Anesthesia end 15:30',
      'Technique: Spinal',
      'ASA class: II',
      'Surgeon: Dr Made-up Surgeon, Dr Made-up Second',
      'Anesthesia provider: Made-up Provider',
      'Fluid in: 750 ml',
      'Blood loss: 150 ml',
    ]);
    expect(fill.notes).toBe(fill.lines.join('\n'));
  });

  test('it names no dose, and a struck person or a struck amount is left out', () => {
    const { notes } = procedureNoteFill({ response: full });
    expect(notes).not.toContain('Ketamine');
    expect(notes).not.toContain('Made-up Wrong');
    expect(notes).not.toContain('900');
    expect(notes).not.toContain('Urine');
    expect(notes).not.toContain('Made-up Nurse');
  });

  test('what was not charted gets no line: a case with nothing on it', () => {
    const bare = response({ case: surgicalCase({ technique: '', staffingMode: null, monitors: null, status: 'planned' }) });
    expect(procedureNoteFill({ response: bare }).lines).toEqual([`${NOTE_FILL_HEADING}, ${caseDay(bare.case)}`]);
  });

  test('a surgeon-led case names who watched the patient; the class may come from the patient\'s assessment', () => {
    const led = response({
      staff: [staff('Dr Made-up Surgeon', 'surgeon'), staff('Made-up Watcher', 'watcher')],
      events: [row(event('anesthesia_start', '14:00'))] as CaseRecordResponse['events'],
    });
    const fill = procedureNoteFill({ response: led, patientAssessments: [assessment('a-p', '09:00', { asaClass: 4, asaEmergency: true })] });
    expect(fill.lines).toContain('Watching the patient: Made-up Watcher');
    expect(fill.lines).toContain('ASA class: IV E');
    expect(fill.lines).toContain('Anesthesia start 14:00');
  });
});

describe('a case the list planned, with no staffing mode and no monitors', () => {
  const planned = response({ case: surgicalCase({ staffingMode: null, monitors: null, status: 'planned', chartingUserName: null, technique: '', templateKey: '' }) });

  test('every fact reads it without a guess about its staffing', () => {
    const f = listFacts({ response: planned, templates: [], drugs: [], weightKg: null, nowMs: at('15:00') });
    expect(f).toEqual({ startedAt: null, sinceStartMs: null, sinceStart: null, chartingBy: null, missingCount: f.missingCount, asa: null, lastRound: null });
    expect(f.missingCount).toBe(missingOfCase({ response: planned, template: templateOfCase('', []), drugs: [], weightKg: null, nowMs: at('15:00') }).length);
    expect(givenInTheatre([planned])).toEqual([]);
    expect(procedureNoteFill({ response: planned }).procedureName).toBe('Made-up tibial nail');
  });
});

describe('the file itself', () => {
  const source = readFileSync(join(import.meta.dir, 'facts.ts'), 'utf8');

  test('it reads no limit and no range: neither the limit module nor a range check is named in its code', () => {
    const code = source.replace(/\/\/.*$/gm, '');
    for (const name of ['localAnestheticLimits', 'isOutsideRange', 'roundWarnings', 'VITAL_SIGNS']) {
      expect(code).not.toContain(name);
    }
  });

  test('it is pure: no React and no database', () => {
    expect(source).not.toMatch(/from 'react|from "react|drizzle|from 'pg'/);
  });
});

describe('the rows the "Given in theatre" route sends', () => {
  const one = {
    case: surgicalCase({ id: 'case-a', operation: 'Made-up operation', createdAt: iso('08:00') }),
    doses: [
      dose('Ketamine', 50, 'mg', '08:30', { id: 'd-1' }),
      dose('Ketamine', 70, 'mg', '08:20', { id: 'd-struck', ...struck }),
    ],
  };

  test('only the fields the list shows, and never a struck dose', () => {
    const rows = givenInTheatreRows([one]);
    expect(rows).toEqual([
      {
        case: { id: 'case-a', operation: 'Made-up operation', createdAt: iso('08:00') },
        doses: [{ id: 'd-1', happenedAt: iso('08:30'), enteredAt: iso('08:30'), status: 'final', drug: 'Ketamine', dose: 50, unit: 'mg', route: 'IV' }],
      },
    ]);
    expect(JSON.stringify(rows)).not.toContain('d-struck');
    expect(JSON.stringify(rows)).not.toContain('70');
  });

  test('a case with no dose left is not sent; the list worded from the rows is the list worded from the record', () => {
    const none = { case: surgicalCase({ id: 'case-b', createdAt: iso('10:00') }), doses: [dose('Ketamine', 13, 'mg', '10:05', { ...struck })] };
    expect(givenInTheatreRows([none])).toEqual([]);
    expect(givenInTheatre(givenInTheatreRows([one, none]))).toEqual(givenInTheatre([one, none]));
  });
});

describe('filling a procedure note from a case', () => {
  const res = response({
    case: surgicalCase({ operation: 'Made-up tibial nail', technique: 'Spinal' }),
    staff: [staff('Dr Made-up Surgeon', 'surgeon')],
    events: [row(event('anesthesia_start', '14:00')), row(event('anesthesia_end', '15:30'))] as CaseRecordResponse['events'],
    fluids: [row(fluid('blood_loss', 150, '14:45'))] as CaseRecordResponse['fluids'],
  });
  const fill = procedureNoteFill({ response: res });
  const empty = { procedureName: '', notes: '' };

  test('an empty note: the operation goes into Procedure Name and the block into Notes', () => {
    const filled = fillNoteFromCase(empty, fill);
    expect(filled).toEqual({ procedureName: 'Made-up tibial nail', notes: fill.notes, nameFilled: true, notesAdded: true });
    expect(filled.notes.split('\n')[0]).toBe(`${NOTE_FILL_HEADING}, ${caseDay(res.case)}`);
  });

  test('Procedure Name is written only when it is empty: a typed name stays, spaces count as empty', () => {
    expect(fillNoteFromCase({ procedureName: 'Typed by the surgeon', notes: '' }, fill).procedureName).toBe('Typed by the surgeon');
    expect(fillNoteFromCase({ procedureName: 'Typed by the surgeon', notes: '' }, fill).nameFilled).toBe(false);
    expect(fillNoteFromCase({ procedureName: '   ', notes: '' }, fill).procedureName).toBe('Made-up tibial nail');
  });

  test('Notes that already have text keep it: the block goes underneath, after one empty line', () => {
    const filled = fillNoteFromCase({ procedureName: '', notes: 'Typed first.\n' }, fill);
    expect(filled.notes).toBe(`Typed first.\n\n${fill.notes}`);
    expect(filled.notes.startsWith('Typed first.')).toBe(true);
  });

  test('a second fill adds nothing: the block is in Notes once', () => {
    const once = fillNoteFromCase(empty, fill);
    const twice = fillNoteFromCase(once, fill);
    expect(twice.notes).toBe(once.notes);
    expect(twice.notesAdded).toBe(false);
    expect(twice.nameFilled).toBe(false);
    expect(twice.notes.split(NOTE_FILL_HEADING)).toHaveLength(2);
    // Many taps, still once.
    let note = { ...once };
    for (let i = 0; i < 5; i += 1) note = fillNoteFromCase(note, fill);
    expect(note.notes).toBe(once.notes);
  });

  test('the block was edited after the fill: still nothing is added, as long as its first line is there', () => {
    const once = fillNoteFromCase(empty, fill);
    const edited = { ...once, notes: once.notes.replace('Blood loss: 150 ml', 'Blood loss: about 200 ml, see the count') + '\nTyped after.' };
    expect(noteHasCaseLines(edited.notes, fill)).toBe(true);
    expect(fillNoteFromCase(edited, fill).notes).toBe(edited.notes);
  });

  test('asked for again by the person: the block is added a second time, under what is there', () => {
    const once = fillNoteFromCase(empty, fill);
    const again = fillNoteFromCase(once, fill, { again: true });
    expect(again.notesAdded).toBe(true);
    expect(again.notes).toBe(`${once.notes}\n\n${fill.notes}`);
  });

  test('a note keeps no link to the case: the result is two texts and two flags, nothing else', () => {
    expect(Object.keys(fillNoteFromCase(empty, fill)).sort()).toEqual(['nameFilled', 'notes', 'notesAdded', 'procedureName']);
    expect(JSON.stringify(fillNoteFromCase(empty, fill))).not.toContain(res.case.id);
    expect(fill.notes).not.toContain(res.case.id);
  });

  test('a late entry on the record changes the next fill, never a note that was filled', () => {
    const filledNote = fillNoteFromCase(empty, fill);
    const later = procedureNoteFill({
      response: { ...res, fluids: [...res.fluids, row(fluid('blood_loss', 100, '15:00'))] as CaseRecordResponse['fluids'] },
    });
    expect(later.notes).toContain('Blood loss: 250 ml');
    expect(filledNote.notes).toContain('Blood loss: 150 ml');
    expect(fillNoteFromCase(filledNote, later).notes).toBe(filledNote.notes);
  });

  test('the text names no dose, whatever was given', () => {
    const withDoses = procedureNoteFill({ response: { ...res, doses: [row(dose('Ketamine', 50, 'mg', '14:05'))] as CaseRecordResponse['doses'] } });
    expect(withDoses.notes).toBe(fill.notes);
    expect(withDoses.notes).not.toMatch(/Ketamine|\bmg\b/);
  });
});

describe('the cases a note can be filled from', () => {
  const planned = surgicalCase({ id: 'c-planned', status: 'planned', createdAt: iso('18:00') });
  const running = surgicalCase({ id: 'c-running', status: 'running', createdAt: iso('16:00') });
  const recovery = surgicalCase({ id: 'c-recovery', status: 'recovery' as SurgicalCaseRow['status'], createdAt: iso('12:00') });
  const signed = surgicalCase({ id: 'c-signed', status: 'signed', createdAt: iso('08:00'), operation: ' Made-up first operation ' });

  test('a case that has started: running, in recovery or signed; a planned one is not offered', () => {
    expect(startedCases([planned]).map((c) => c.id)).toEqual([]);
    expect(startedCases([signed, planned, running, recovery]).map((c) => c.id)).toEqual(['c-running', 'c-recovery', 'c-signed']);
    expect(startedCases([])).toEqual([]);
  });

  test('the pick list names a case by its day and its operation', () => {
    expect(caseChoiceLabel(signed)).toBe(`${caseDay(signed)} · Made-up first operation`);
    expect(caseChoiceLabel({ ...signed, operation: '' })).toBe(caseDay(signed));
  });
});
