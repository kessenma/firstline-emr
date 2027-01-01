// apps/mobile/src/db/anesthesiaSchema.ts
/**
 * Anesthesia record (docs/features/anesthesia/contract.md). Twelve synced tables, filled by the
 * `anesthesia_record` bucket; the names and columns are the server's. No `id` column: PowerSync
 * adds it. jsonb columns are text (JSON), booleans 0/1, times text, numeric columns REAL.
 *
 * Read and written only through utils/anesthesia/rows.ts and services/anesthesiaCases.ts, and
 * only while the organization has the beta feature on. The phone never deletes these rows: a
 * wrong entry is struck (`entered_in_error`) and stays. Uploads:
 * services/powersync/anesthesiaUpload.ts.
 */
import { column, Table } from '@powersync/react-native';

// What every charted entry carries (plan D8): when it happened, when it was typed, who typed
// it, on which device, whether it was struck, and what the server adds (`received_at` is null
// until the server has stored the row). Exported for the round 2 entry tables
// (anesthesiaRound2Schema.ts).
export const caseEntryColumns = {
  case_id: column.text,
  patient_id: column.text,
  happened_at: column.text, // ISO timestamp
  entered_at: column.text, // ISO timestamp
  received_at: column.text, // set by the server
  author_id: column.text,
  author_name: column.text,
  device_id: column.text,
  uploaded_by_id: column.text, // set by the server
  status: column.text, // 'final' | 'entered_in_error'
  struck_at: column.text, // ISO timestamp
  struck_by_id: column.text, // set by the server
  struck_by_name: column.text,
  replaces: column.text, // the entry this one corrects (same table, same case)
  addendum: column.integer, // boolean as 0/1: entered after the case was signed
  updated_at: column.text, // ISO timestamp
};

export const caseEntryOptions = {
  indexes: {
    case_idx: ['case_id'],
  },
};

const surgical_cases = new Table(
  {
    patient_id: column.text,
    encounter_id: column.text,
    mission_id: column.text,
    hospital: column.text,
    operation: column.text,
    staffing_mode: column.text, // 'provider' | 'surgeon_led' | 'local_only'
    technique: column.text,
    template_key: column.text,
    monitors: column.text, // JSON: { <monitor>: { inUse, reason } }
    skipped_steps: column.text, // JSON array of step kinds
    no_separate_watcher: column.integer, // boolean as 0/1
    status: column.text, // 'planned' | 'running' | 'recovery' | 'signed'
    charting_user_id: column.text, // who is charting now (plan D2)
    charting_user_name: column.text,
    charting_device_id: column.text,
    charting_since: column.text, // ISO timestamp
    created_at: column.text, // ISO timestamp
    created_by_id: column.text,
    created_by_name: column.text,
    device_id: column.text, // the device the case was made on
    signed_at: column.text, // ISO timestamp
    signed_by_id: column.text,
    signed_by_name: column.text,
    // Set once by the server when the case starts and ends (My cases round 2, Q38).
    started_at: column.text,
    ended_at: column.text,
    received_at: column.text, // set by the server
    updated_at: column.text, // ISO timestamp
    // The plan (My cases, docs/features/my-cases/contract.md); read-only on the phone, changed
    // through /api/my-cases routes. Dates as text (YYYY-MM-DD), booleans as 0/1.
    planned_on: column.text,
    room: column.text,
    list_position: column.integer,
    planned_minutes: column.integer,
    standby: column.integer,
    confirmed_at: column.text,
    confirmed_by_id: column.text,
    confirmed_by_name: column.text,
    cancelled_at: column.text,
    cancelled_by_id: column.text,
    cancelled_by_name: column.text,
    cancel_reason: column.text,
    plan_changed_at: column.text,
    plan_changed_by_name: column.text,
    // Round 2 (docs/features/anesthesia/round-2/contract.md): 'operation' or 'short', and what
    // a short case was for. Read with caseKindOf (@firstline/shared/anesthesia): null on a row
    // made on this phone, and a value this build does not know, both read as an operation.
    kind: column.text,
    short_kind: column.text,
  },
  {
    indexes: {
      patient_idx: ['patient_id'],
    },
  },
);

const case_staff = new Table(
  {
    case_id: column.text,
    patient_id: column.text,
    user_id: column.text, // an account, or null for a typed name
    name: column.text,
    role: column.text, // 'surgeon' | 'anesthesia_provider' | 'watcher' | 'supervisor' | 'nurse'
    provider_type: column.text,
    from_at: column.text, // ISO timestamp
    until_at: column.text, // ISO timestamp, set once
    created_at: column.text, // ISO timestamp
    author_id: column.text,
    author_name: column.text,
    device_id: column.text,
    uploaded_by_id: column.text,
    status: column.text, // 'final' | 'entered_in_error'
    struck_at: column.text,
    struck_by_id: column.text,
    struck_by_name: column.text,
    received_at: column.text,
    updated_at: column.text,
  },
  caseEntryOptions,
);

const case_events = new Table(
  {
    ...caseEntryColumns,
    kind: column.text, // a step, 'note', 'help_called', or a kind the server writes
    detail: column.text,
  },
  caseEntryOptions,
);

const case_doses = new Table(
  {
    ...caseEntryColumns,
    drug: column.text, // as shown: a list name or free text
    drug_key: column.text, // key in the drug list, when it came from there
    strength: column.text, // as typed, never parsed
    dose: column.real,
    unit: column.text, // as typed, never converted
    route: column.text,
    called_out_by: column.text, // mode 2: who called the dose out
    read_back: column.integer, // boolean as 0/1
    with_epinephrine: column.integer, // boolean as 0/1: a local anesthetic given with epinephrine
    volume_ml: column.real, // set when the dose was entered as a volume and a strength
    mg_per_ml: column.real, // the strength of that entry, in mg per mL
  },
  caseEntryOptions,
);

const case_fluids = new Table(
  {
    ...caseEntryColumns,
    kind: column.text, // 'fluid_in' | 'blood_product' | 'blood_loss' | 'urine'
    label: column.text,
    volume_ml: column.real,
  },
  caseEntryOptions,
);

// One row per round (plan D10), during the case and in recovery.
const case_readings = new Table(
  {
    ...caseEntryColumns,
    pulse: column.real,
    systolic: column.real,
    diastolic: column.real,
    spo2: column.real,
    etco2: column.real,
    respiration: column.real,
    temperature: column.real, // °C
    responds_to_voice: column.text, // 'yes' | 'no' (mode 2)
  },
  caseEntryOptions,
);

const case_checklist = new Table(
  {
    ...caseEntryColumns,
    pause: column.text, // 'checklist_1' | 'checklist_2' | 'checklist_3'
    answers: column.text, // JSON: { <item>: 'done' | <answer> }
  },
  caseEntryOptions,
);

// The controlled-drug log (plan D18). The amount given is added up from case_doses.
const case_controlled_drugs = new Table(
  {
    ...caseEntryColumns,
    drug: column.text,
    drug_key: column.text,
    drawn_up: column.real,
    wasted: column.real,
    unit: column.text, // as typed, never converted
    witness_user_id: column.text,
    witness_name: column.text,
  },
  caseEntryOptions,
);

// The assessment before. Written on the phone too (utils/anesthesia/assessment.ts): a new row per
// assessment, and a correction strikes the one before it. Never deleted.
const anesthesia_assessments = new Table(
  {
    patient_id: column.text,
    case_id: column.text,
    happened_at: column.text,
    entered_at: column.text,
    received_at: column.text,
    author_id: column.text,
    author_name: column.text,
    device_id: column.text,
    uploaded_by_id: column.text,
    status: column.text,
    struck_at: column.text,
    struck_by_id: column.text,
    struck_by_name: column.text,
    replaces: column.text,
    updated_at: column.text,
    asa_class: column.integer,
    asa_emergency: column.integer, // boolean as 0/1
    airway: column.text, // JSON
    last_solids_at: column.text,
    last_clear_fluids_at: column.text,
    history: column.text, // JSON
    plan: column.text,
    consent_noted: column.integer, // boolean as 0/1
    ready: column.integer, // boolean as 0/1
    note: column.text,
  },
  {
    indexes: {
      patient_idx: ['patient_id'],
      case_idx: ['case_id'],
    },
  },
);

// The organization's own lists. Read-only on the phone: admins change them through the routes.
// While a list has no rows the app uses the built-in one (@firstline/shared/anesthesia).
const case_templates = new Table({
  key: column.text,
  name: column.text,
  technique: column.text,
  steps: column.text, // JSON array of step kinds
  drug_buttons: column.text, // JSON array of drug keys
  reminders: column.text, // JSON array
  active: column.integer, // boolean as 0/1
  position: column.integer,
  updated_by_id: column.text,
  updated_by_name: column.text,
  created_at: column.text,
  updated_at: column.text,
});

const drug_list = new Table({
  key: column.text,
  name: column.text,
  strengths: column.text, // JSON array, as typed
  unit: column.text,
  route: column.text,
  drug_class: column.text,
  controlled: column.integer, // boolean as 0/1: counts for the controlled-drug log
  antibiotic: column.integer, // boolean as 0/1
  active: column.integer, // boolean as 0/1
  position: column.integer,
  updated_by_id: column.text,
  updated_by_name: column.text,
  created_at: column.text,
  updated_at: column.text,
});

// Which table of local anesthetic limits the organization picked (plan D22). Every choice is a
// row; the newest `picked_at` is in use. No row, or a null `table_id`: the check is off.
const la_limit_tables = new Table({
  table_id: column.text, // 'load_calc' | 'statpearls' | 'own' | null
  own_rows: column.text, // JSON array, as typed
  picked_by_id: column.text,
  picked_by_name: column.text,
  picked_at: column.text,
});

/**
 * Anesthesia changes the server refused for good (the feature was switched off, the case was
 * signed elsewhere, …). Local-only. PowerSync puts the server's state back on the phone after an
 * upload, which would remove a row the server never stored; the change is kept here instead, so
 * nothing charted is lost and the case can show it as "Not on the server"
 * (utils/anesthesia/unsent.ts).
 */
const anesthesia_unsent = new Table(
  {
    table_name: column.text, // the synced table the change belongs to
    row_id: column.text,
    case_id: column.text,
    patient_id: column.text,
    op: column.text, // 'PUT' (a new row) | 'PATCH' (a change to a row)
    data: column.text, // JSON: the row's columns (PUT) or the changed columns (PATCH)
    code: column.text, // the server's code: 'feature_off', 'case_signed', 'invalid', …
    message: column.text, // the server's sentence
    http_status: column.integer,
    refused_at: column.text, // ISO timestamp
  },
  {
    localOnly: true,
    indexes: {
      case_idx: ['case_id'],
    },
  },
);

/** The twelve synced tables of the record, by the server's names. */
export const anesthesiaSyncedTables = {
  surgical_cases,
  case_staff,
  case_events,
  case_doses,
  case_fluids,
  case_readings,
  case_checklist,
  case_controlled_drugs,
  anesthesia_assessments,
  case_templates,
  drug_list,
  la_limit_tables,
};

/** Local-only: never uploaded, needs no upload route. */
export const anesthesiaLocalTables = {
  anesthesia_unsent,
};
