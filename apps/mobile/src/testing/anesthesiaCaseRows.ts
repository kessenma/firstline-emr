// apps/mobile/src/testing/anesthesiaCaseRows.ts
// For tests only: the rows of one made-up patient's anesthesia record as the phone's tables
// hold them (snake_case columns, JSON as text, booleans as 0/1). Two cases that have started
// and one the case list only planned, their doses (one struck), fluids, steps, the people on
// the first case and three assessments. Made-up people and numbers only.
import { iso } from '@firstline/shared/anesthesia/testing';

type Row = Record<string, unknown>;

export const PATIENT_ID = 'patient-1';
/** The older case: signed, with everything charted. */
export const CASE_ID = 'case-1';
/** The newer case: running, one dose. */
export const NEWER_CASE_ID = 'case-2';
export const PLANNED_CASE_ID = 'case-3';

const entry = (id: string, caseId: string, clock: string, more: Row = {}): Row => ({
  id,
  case_id: caseId,
  patient_id: PATIENT_ID,
  happened_at: iso(clock),
  entered_at: iso(clock),
  author_id: 'user-1',
  author_name: 'Dr Amira Haddad',
  device_id: 'device-1',
  status: 'final',
  received_at: iso(clock),
  ...more,
});

export const caseRows: Row[] = [
  {
    id: CASE_ID,
    patient_id: PATIENT_ID,
    operation: 'Made-up tibial nail',
    staffing_mode: 'provider',
    technique: 'Spinal',
    template_key: 'spinal',
    monitors: '{}',
    skipped_steps: '[]',
    no_separate_watcher: 0,
    status: 'signed',
    created_at: '2026-03-03T08:00:00.000Z',
    created_by_name: 'Dr Amira Haddad',
    device_id: 'device-1',
  },
  {
    id: NEWER_CASE_ID,
    patient_id: PATIENT_ID,
    operation: 'Made-up wound washout',
    staffing_mode: 'surgeon_led',
    technique: 'Sedation',
    template_key: 'ketamine',
    monitors: '{}',
    skipped_steps: '[]',
    no_separate_watcher: 0,
    status: 'running',
    created_at: '2026-03-09T08:00:00.000Z',
    created_by_name: 'Dr Omar Khalil',
    device_id: 'device-1',
  },
  {
    id: PLANNED_CASE_ID,
    patient_id: PATIENT_ID,
    operation: 'Made-up second look',
    staffing_mode: null,
    technique: '',
    template_key: '',
    monitors: null,
    skipped_steps: '[]',
    status: 'planned',
    created_at: '2026-03-10T08:00:00.000Z',
  },
];

export const staffRows: Row[] = [
  { id: 's1', case_id: CASE_ID, patient_id: PATIENT_ID, name: 'Dr Omar Khalil', role: 'surgeon', from_at: iso('13:50'), status: 'final' },
  { id: 's2', case_id: CASE_ID, patient_id: PATIENT_ID, name: 'Dr Amira Haddad', role: 'anesthesia_provider', from_at: iso('13:50'), status: 'final' },
  { id: 's3', case_id: CASE_ID, patient_id: PATIENT_ID, name: 'Struck Name', role: 'surgeon', from_at: iso('13:51'), status: 'entered_in_error' },
];

export const eventRows: Row[] = [
  entry('e1', CASE_ID, '14:00', { kind: 'anesthesia_start' }),
  entry('e2', CASE_ID, '14:20', { kind: 'incision' }),
  entry('e3', CASE_ID, '15:05', { kind: 'surgery_end' }),
  entry('e4', CASE_ID, '15:15', { kind: 'anesthesia_end' }),
  entry('e5', CASE_ID, '14:30', { kind: 'note', detail: 'A made-up note' }),
];

export const doseRows: Row[] = [
  entry('d2', CASE_ID, '14:25', { drug: 'Samplecillin', dose: 1.5, unit: 'g', route: 'IV' }),
  entry('d1', CASE_ID, '14:05', { drug: 'Bupivacaine heavy', dose: '12.5', unit: 'mg', route: 'Spinal' }),
  entry('d3', CASE_ID, '14:40', { drug: 'Struckamine', dose: 99, unit: 'mg', route: 'IV', status: 'entered_in_error', struck_at: iso('14:41'), struck_by_name: 'Dr Amira Haddad' }),
  entry('d4', CASE_ID, '14:50', { drug: 'Noroutine', dose: 4, unit: 'mcg', route: null }),
  entry('d5', NEWER_CASE_ID, '09:10', { drug: 'Ketamine', dose: 50, unit: 'mg', route: 'IV' }),
];

export const fluidRows: Row[] = [
  entry('f1', CASE_ID, '14:10', { kind: 'fluid_in', label: 'Saline', volume_ml: 500 }),
  entry('f2', CASE_ID, '14:45', { kind: 'fluid_in', label: 'Saline', volume_ml: 250 }),
  entry('f3', CASE_ID, '15:00', { kind: 'blood_loss', volume_ml: 300 }),
  entry('f4', CASE_ID, '15:01', { kind: 'urine', volume_ml: 200 }),
];

/** Three assessments: one made for the older case, a newer one for no case, and a struck one. */
export const assessmentRows: Row[] = [
  entry('a1', CASE_ID, '12:00', {
    asa_class: 3,
    asa_emergency: 0,
    airway: JSON.stringify({ mallampati: '3', mouth_opening: 'limited', neck_movement: 'normal', teeth: 'loose', expected_difficult: 'yes' }),
    history: JSON.stringify({ heart: 'no', diabetes: 'yes', reflux: 'yes', smoker: 'no' }),
  }),
  {
    ...entry('a2', '', '12:30', {
      asa_class: 2,
      asa_emergency: 1,
      airway: JSON.stringify({ mallampati: '1', mouth_opening: 'normal', teeth: 'nothing' }),
      history: JSON.stringify({ lungs: 'yes' }),
    }),
    case_id: null,
  },
  {
    ...entry('a3', '', '13:00', { asa_class: 5, airway: '{}', history: '{}', status: 'entered_in_error' }),
    case_id: null,
  },
];

/** Everything one fill reads for the older case, as services/anesthesiaCases.ts hands it over. */
export const noteCaseRows = {
  case: caseRows.filter((r) => r.id === CASE_ID),
  staff: staffRows,
  events: eventRows,
  doses: doseRows.filter((r) => r.case_id === CASE_ID),
  fluids: fluidRows,
  readings: [] as Row[],
  checklists: [] as Row[],
  assessments: assessmentRows,
};
