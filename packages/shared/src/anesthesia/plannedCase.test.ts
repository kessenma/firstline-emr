// packages/shared/src/anesthesia/plannedCase.test.ts
// A case the case list planned has no staffing mode and no monitors, and a case started from
// the list keeps both null until someone chooses them. Every reader of webRecord.ts that reads
// the two goes through caseShape.ts; this file runs such a case through each of them and holds
// what they answer.
import { describe, expect, test } from 'bun:test';
import type { CaseRecordResponse, SurgicalCaseRow } from './api';
import { MONITORS, STAFFING_NOT_CHOSEN_LABEL } from './catalog';
import { listFacts } from './facts';
import { missingList } from './missing';
import { at, dose, event, iso, monitors, reading } from './testing/fixtures';
import { caseHeader, caseListLine, caseView, missingOfCase, monitorLines, recordOf, templateOfCase } from './webRecord';

const server = { patientId: 'patient-1', receivedAt: iso('14:00'), updatedAt: iso('14:00'), struckById: null, replaces: null, addendum: false, uploadedById: null };
const row = <T extends object>(entry: T) => ({ ...entry, ...server });

/** As the case list makes it: no staffing mode, no monitors, no technique, no template. */
function plannedCase(over: Partial<SurgicalCaseRow> = {}): SurgicalCaseRow {
  return {
    id: 'case-planned',
    patientId: 'patient-1',
    encounterId: null,
    missionId: 'mission-1',
    hospital: null,
    operation: 'Made-up planned operation',
    staffingMode: null,
    technique: '',
    templateKey: '',
    monitors: null,
    skippedSteps: [],
    noSeparateWatcher: false,
    status: 'planned',
    chartingUserId: null,
    chartingUserName: null,
    chartingDeviceId: null,
    chartingSince: null,
    createdAt: iso('09:00'),
    createdById: 'user-9',
    createdByName: 'Made-up Planner',
    deviceId: 'web',
    signedAt: null,
    signedById: null,
    signedByName: null,
    receivedAt: iso('09:00'),
    updatedAt: iso('09:00'),
    ...over,
  };
}

function response(c: SurgicalCaseRow, over: Partial<CaseRecordResponse> = {}): CaseRecordResponse {
  return { case: c, staff: [], events: [], doses: [], fluids: [], readings: [], checklists: [], controlledDrugs: [], assessments: [], ...over } as CaseRecordResponse;
}

const MONITOR_REASON_KEYS = MONITORS.map((m) => `monitor_reason:${m.key}`);

describe('a planned case through every reader of the record', () => {
  const c = plannedCase();
  const res = response(c);

  test('the chart\'s list of cases says the staffing is not chosen yet', () => {
    expect(caseListLine(c)).toEqual({
      id: 'case-planned',
      operation: 'Made-up planned operation',
      day: caseHeader(res, { name: 'x' }).day,
      mode: 'Staffing not chosen yet',
      status: 'Planned',
      chartedBy: 'Made-up Planner',
    });
    expect(caseListLine(c).mode).toBe(STAFFING_NOT_CHOSEN_LABEL);
  });

  test('the header says the same and lists every monitor as not in use, with no reason', () => {
    const header = caseHeader(res, templateOfCase(c.templateKey, []));
    expect(header.mode).toBe('Staffing not chosen yet');
    expect(header.watcherNote).toBeNull();
    expect(header.monitors).toEqual(MONITORS.map((m) => ({ key: m.key, label: m.label, inUse: false, reason: '' })));
    expect(monitorLines(null)).toEqual(header.monitors);
  });

  test('the Missing list reads it as a case with a provider and no monitor in use', () => {
    const missing = missingOfCase({ response: res, template: templateOfCase(c.templateKey, []), drugs: [], weightKg: 62, nowMs: at('15:00') });
    expect(missing.map((m) => m.key)).toEqual(['anesthesia_start', 'anesthesia_end', ...MONITOR_REASON_KEYS, 'no_dose']);
    expect(missing.find((m) => m.key === 'monitor_reason:ecg')?.text).toBe('ECG: no reason given for not using it');
    // The same list the rules give for exactly that case, written out here by hand.
    const blank = () => ({ inUse: false, reason: '' });
    expect(missing).toEqual(
      missingList({
        anesCase: {
          staffingMode: 'provider',
          monitors: { pulse_oximeter: blank(), bp_cuff: blank(), ecg: blank(), capnography: blank(), temperature: blank() },
        },
        template: templateOfCase(c.templateKey, []),
        record: recordOf(res),
        drugs: [],
        weightKg: 62,
        nowMs: at('15:00'),
      }),
    );
  });

  test('the case view (the screen and the printed page are drawn from it) holds the same answers', () => {
    const view = caseView({ response: res, templates: [], drugs: [], weightKg: null, nowMs: at('15:00') });
    expect(view.header.mode).toBe('Staffing not chosen yet');
    expect(view.header.monitors.every((m) => !m.inUse && m.reason === '')).toBe(true);
    expect(view.missing.map((m) => m.key)).toEqual(['weight', 'anesthesia_start', 'anesthesia_end', ...MONITOR_REASON_KEYS, 'no_dose']);
    expect(view.assessment).toBeNull();
    expect(view.entries).toEqual([]);
  });

  test('the row itself is not changed by being read', () => {
    const before = JSON.stringify(res);
    caseView({ response: res, templates: [], drugs: [], weightKg: null, nowMs: at('15:00') });
    listFacts({ response: res, templates: [], drugs: [], weightKg: null, nowMs: at('15:00') });
    expect(JSON.stringify(res)).toBe(before);
    expect(res.case.staffingMode).toBeNull();
    expect(res.case.monitors).toBeNull();
  });
});

describe('a case started from the list, running with both still null', () => {
  const c = plannedCase({ id: 'case-started', status: 'running', chartingUserId: 'user-1', chartingUserName: 'Dr Made-up Charter', chartingDeviceId: 'device-1', chartingSince: iso('14:00') });
  const res = response(c, {
    events: [row(event('anesthesia_start', '14:00'))] as CaseRecordResponse['events'],
    doses: [row(dose('Ketamine', 50, 'mg', '14:03'))] as CaseRecordResponse['doses'],
    readings: [
      row(reading('14:05', { systolic: null, diastolic: null, spo2: null })),
      row(reading('14:10', { pulse: null, systolic: null, diastolic: null })),
    ] as CaseRecordResponse['readings'],
  });
  const view = caseView({ response: res, templates: [], drugs: [], weightKg: 62, nowMs: at('14:12') });

  test('the staffing still reads as not chosen', () => {
    expect(view.header.mode).toBe('Staffing not chosen yet');
    expect(caseListLine(c).mode).toBe('Staffing not chosen yet');
    expect(caseListLine(c).status).toBe('Running');
  });

  test('rounds are asked for as with a provider; a value is asked for only where a monitor is in use, and none is', () => {
    const keys = view.missing.map((m) => m.key);
    expect(keys).toEqual(['anesthesia_end', ...MONITOR_REASON_KEYS, 'pulse']);
    expect(view.missing.find((m) => m.key === 'pulse')?.text).toBe('Pulse not charted in 1 of 2 rounds');
    // No cuff and no oximeter are in use, so no pressure or SpO2 line; no "responds to voice" line.
    for (const absent of ['bp', 'spo2', 'etco2', 'temperature', 'voice']) expect(keys).not.toContain(absent);
  });

  test('a stretch without a round is listed, as with a provider', () => {
    const later = caseView({ response: res, templates: [], drugs: [], weightKg: 62, nowMs: at('14:30') });
    expect(later.missing.some((m) => m.key.startsWith('round_gap:'))).toBe(true);
  });

  test('the theatre list facts read it too', () => {
    const facts = listFacts({ response: res, templates: [], drugs: [], weightKg: 62, nowMs: at('14:12') });
    expect(facts.sinceStart).toBe('12 min');
    expect(facts.missingCount).toBe(view.missing.length);
    expect(facts.chartingBy).toBe('Dr Made-up Charter');
  });
});

describe('one of the two chosen, the other still null', () => {
  test('a mode with no monitors: the mode is named, the monitors read as none in use', () => {
    const c = plannedCase({ staffingMode: 'surgeon_led', noSeparateWatcher: true });
    const header = caseHeader(response(c), { name: 'x' });
    expect(header.mode).toBe('Surgeon-led');
    expect(caseListLine(c).mode).toBe('Surgeon-led · No separate person watching');
    expect(header.monitors.every((m) => !m.inUse)).toBe(true);
  });

  test('monitors with no mode: the monitors are read as stored, the staffing as not chosen', () => {
    const c = plannedCase({ monitors: monitors('pulse_oximeter') });
    const view = caseView({ response: response(c), templates: [], drugs: [], weightKg: 62, nowMs: at('15:00') });
    expect(view.header.mode).toBe('Staffing not chosen yet');
    expect(view.header.monitors.find((m) => m.key === 'pulse_oximeter')?.inUse).toBe(true);
    expect(view.header.monitors.find((m) => m.key === 'ecg')).toEqual({ key: 'ecg', label: 'ECG', inUse: false, reason: 'Not available here' });
    expect(view.missing.map((m) => m.key)).toEqual(['anesthesia_start', 'anesthesia_end', 'no_dose']);
  });
});
