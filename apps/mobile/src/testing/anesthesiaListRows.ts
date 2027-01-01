// apps/mobile/src/testing/anesthesiaListRows.ts
// For tests only: two running cases as the phone's Theatre list shows them and the rows of the
// one whose chart this phone holds (snake_case columns, JSON as text, booleans as 0 and 1).
// Made-up people and numbers only.
import { iso } from '@firstline/shared/anesthesia/testing';

type Row = Record<string, unknown>;

export const MISSION_ID = 'mission-1';
/** A chart this phone holds, and its running case. */
export const HELD_PATIENT = 'patient-held';
export const HELD_CASE = 'case-held';
/** A chart this phone does not hold, and its running case. */
export const AWAY_PATIENT = 'patient-away';
export const AWAY_CASE = 'case-away';
export const LEAD_USER = 'user-lina';
export const LEAD_NAME = 'Dr Lina Made-up';

/** The moment the tests read at: 42 minutes after the anesthesia start, 6 after the last round. */
export const NOW_MS = Date.parse(iso('14:42'));

/** The two cases as a list hands them over. */
export const listedCases = [
  { id: HELD_CASE, patientId: HELD_PATIENT, missionId: MISSION_ID, status: 'running', cancelledAt: null, plannedOn: '2026-03-03', startedAt: iso('13:55') },
  { id: AWAY_CASE, patientId: AWAY_PATIENT, missionId: MISSION_ID, status: 'recovery', cancelledAt: null, plannedOn: '2026-03-03', startedAt: iso('13:20') },
];
/** Cases that carry no line: planned, signed, and one cancelled while running. */
export const otherCases = [
  { id: 'case-planned', patientId: HELD_PATIENT, missionId: MISSION_ID, status: 'planned', cancelledAt: null, plannedOn: '2026-03-03', startedAt: null },
  { id: 'case-signed', patientId: HELD_PATIENT, missionId: MISSION_ID, status: 'signed', cancelledAt: null, plannedOn: '2026-03-03', startedAt: iso('08:00') },
  { id: 'case-cancelled', patientId: HELD_PATIENT, missionId: MISSION_ID, status: 'running', cancelledAt: iso('09:00'), plannedOn: '2026-03-03', startedAt: iso('08:30') },
];

const entry = (id: string, clock: string, more: Row = {}): Row => ({
  id,
  case_id: HELD_CASE,
  patient_id: HELD_PATIENT,
  happened_at: iso(clock),
  entered_at: iso(clock),
  author_id: LEAD_USER,
  author_name: LEAD_NAME,
  device_id: 'device-1',
  status: 'final',
  received_at: iso(clock),
  ...more,
});

export const heldCaseRows: Row[] = [
  {
    id: HELD_CASE,
    patient_id: HELD_PATIENT,
    mission_id: MISSION_ID,
    operation: 'Made-up wound washout',
    staffing_mode: 'provider',
    technique: 'Sedation',
    template_key: 'ketamine',
    monitors: '{}',
    skipped_steps: '[]',
    no_separate_watcher: 0,
    status: 'running',
    started_at: iso('13:55'),
    created_at: iso('13:50'),
    created_by_name: LEAD_NAME,
    charting_user_id: LEAD_USER,
    charting_user_name: LEAD_NAME,
    device_id: 'device-1',
  },
];

export const heldEventRows: Row[] = [entry('e1', '14:00', { kind: 'anesthesia_start' })];

/** Three rounds: an early one, the last one, and a later one that was struck. */
export const heldReadingRows: Row[] = [
  entry('r1', '14:20', { systolic: 130, diastolic: 80, pulse: 90, spo2: 99 }),
  entry('r2', '14:36', { systolic: 121, diastolic: 77, pulse: 81, spo2: 97 }),
  entry('r3', '14:40', { systolic: 60, diastolic: 30, pulse: 150, spo2: 80, status: 'entered_in_error', struck_at: iso('14:41'), struck_by_name: LEAD_NAME }),
];

/** One assessment made for the case: ASA 4, the airway tick answered yes. */
export const heldAssessmentRows: Row[] = [
  entry('a1', '13:30', {
    asa_class: 4,
    asa_emergency: 0,
    airway: JSON.stringify({ mallampati: '3', expected_difficult: 'yes' }),
    history: '{}',
  }),
];

export const markerRows: Row[] = [
  { mission_id: MISSION_ID, scope_key: MISSION_ID, user_id: LEAD_USER, role: 'anesthesia_lead' },
  // The same person leads another mission's surgeons: not this mission's label.
  { mission_id: 'mission-2', scope_key: 'mission-2', user_id: LEAD_USER, role: 'surgical_lead' },
];

export const settingsRow = (listLastRound: 0 | 1, missionId: string = MISSION_ID): Row => ({
  id: `settings-${missionId}`,
  mission_id: missionId,
  scope_key: missionId,
  list_last_round: listLastRound,
});

/** Everything the phone read for the held case; `more` replaces single tables. */
export const heldRows = (more: Record<string, Row[] | undefined> = {}) => ({
  cases: heldCaseRows,
  events: heldEventRows,
  doses: [] as Row[],
  fluids: [] as Row[],
  readings: heldReadingRows,
  checklists: [] as Row[],
  assessments: heldAssessmentRows,
  typedWeights: [{ id: HELD_PATIENT, weight_value: 62, weight_unit: 'kg' }] as Row[],
  weightReadings: [] as Row[],
  templates: [] as Row[],
  drugs: [] as Row[],
  missionSettings: [] as Row[],
  ...more,
});

/** The server's answer for the case this phone does not hold: the round already left out. */
export const awayAnswer = {
  readAt: new Date(NOW_MS).toISOString(),
  cases: [
    {
      caseId: AWAY_CASE,
      caseStartedAt: iso('13:20'),
      lastRoundShown: false,
      facts: { startedAt: iso('13:30'), sinceStartMs: 72 * 60_000, sinceStart: '72 min', chartingBy: 'Dr Sami Made-up', missingCount: 0, asa: null, lastRound: null },
      chartingLead: null,
      airway: null,
    },
  ],
};
