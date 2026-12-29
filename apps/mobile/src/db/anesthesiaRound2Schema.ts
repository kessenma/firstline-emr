// apps/mobile/src/db/anesthesiaRound2Schema.ts
/**
 * Anesthesia record, round 2 (docs/features/anesthesia/round-2/contract.md, "What the phone
 * changes"). Five synced tables; the names and columns are the server's. No `id` column:
 * PowerSync adds it. jsonb columns are text (JSON), booleans 0/1, times text, numeric columns
 * REAL.
 *
 * NAMES ONLY FOR NOW. The rows arrive and are kept; no screen, hook or upload reads or writes
 * them yet, and every one is `serverWrittenOnly` in services/powersync/uploadRoutes.ts. The
 * phone phases of round 2 build on these: drips and the handoff are charted like doses; requests
 * and settings stay read-only on the phone; the drugs sheet is read-only at first.
 *
 * The new columns on tables that were there are in their own files: `kind` and `short_kind` on
 * surgical_cases (anesthesiaSchema.ts), `case_id` on patient_media (powerSyncSchema.ts).
 */
import { column, Table } from '@powersync/react-native';
import { caseEntryColumns, caseEntryOptions } from './anesthesiaSchema';

// Drips: one entry per start, change of rate and stop. `infusion_id` is the start entry's id.
// The rate and its unit are as typed; the total is what a person filled in. Never converted.
const case_infusion_steps = new Table(
  {
    ...caseEntryColumns,
    infusion_id: column.text,
    step: column.text, // 'start' | 'rate' | 'stop'
    drug: column.text, // as shown: a list name or free text
    drug_key: column.text, // key in the drug list, when it came from there
    strength: column.text, // as typed, never parsed
    route: column.text,
    rate: column.real, // on a start and a change of rate
    rate_unit: column.text, // as typed, never converted
    total: column.real, // on a stop only
    total_unit: column.text,
    total_source: column.text, // 'typed' | 'taken'
  },
  {
    indexes: {
      ...caseEntryOptions.indexes,
      infusion_idx: ['infusion_id'],
    },
  },
);

// After the case: where the patient went and who took over.
const case_handoffs = new Table(
  {
    ...caseEntryColumns,
    went_to: column.text, // a destination key
    went_to_label: column.text, // the destination as it was shown then
    went_to_note: column.text,
    receiver_user_id: column.text,
    receiver_name: column.text,
    receiver_role: column.text, // as typed: a label, never a right
  },
  caseEntryOptions,
);

// A request for anesthesia. Read-only on the phone: it changes through the routes, online.
const anesthesia_requests = new Table(
  {
    patient_id: column.text,
    mission_id: column.text,
    scope_key: column.text, // the mission id, or 'org'
    reason: column.text, // a draft list: REQUEST_REASONS in @firstline/shared/anesthesia
    reason_other: column.text, // only with the reason 'other'
    urgency: column.text, // 'now' | 'later'
    wanted_on: column.text, // YYYY-MM-DD, only with 'later'
    asked_by_id: column.text,
    asked_by_name: column.text,
    asked_at: column.text, // ISO timestamp
    held_by_id: column.text,
    held_by_name: column.text,
    held_since: column.text, // ISO timestamp
    told_again_at: column.text, // ISO timestamp
    closed_at: column.text, // ISO timestamp; null while open
    closed_by_id: column.text,
    closed_by_name: column.text,
    close_reason: column.text, // 'case_made' | 'done' | 'withdrawn'
    case_id: column.text, // the case that closed it
    recipient_count: column.integer,
    created_at: column.text,
    updated_at: column.text,
  },
  {
    indexes: {
      patient_idx: ['patient_id'],
      scope_idx: ['scope_key'],
    },
  },
);

// A mission's Anesthesia settings: one row per mission key, none means the defaults
// (missionAnesthesiaSettingsOf in @firstline/shared/anesthesia). Read-only on the phone.
const mission_anesthesia_settings = new Table(
  {
    mission_id: column.text,
    scope_key: column.text, // the mission id, or 'org'
    drip_figure: column.integer, // boolean as 0/1
    list_last_round: column.integer, // boolean as 0/1
    recovery_round_minutes: column.integer,
    destinations: column.text, // JSON: [{ key, label }]; empty means the built-in list
    sheet_keepers: column.text, // 'lead' | 'anesthesia_staff'
    updated_by_id: column.text,
    updated_by_name: column.text,
    updated_at: column.text,
    created_at: column.text,
  },
  {
    indexes: {
      scope_idx: ['scope_key'],
    },
  },
);

// The drugs sheet of a mission (docs/features/anesthesia/drugs-on-a-mission/README.md): one row
// per drug and strength. An amount is a number, a note or both; both numbers of a row are in
// its one count unit. Stored fields only: nothing is added up here.
const mission_drug_sheet_rows = new Table(
  {
    mission_id: column.text,
    scope_key: column.text, // the mission id, or 'org'
    drug_key: column.text, // key in the drug list; null for a typed name
    name: column.text,
    strength: column.text, // as typed, never parsed
    amount_unit: column.text, // the row's one count unit
    on_site: column.text, // 'yes' | 'no' | 'not_known'
    amount: column.real, // how many are on site; may be null
    amount_note: column.text,
    on_site_by_name: column.text,
    on_site_at: column.text, // ISO timestamp: when it was typed
    needed: column.integer, // boolean as 0/1
    needed_amount: column.real, // how many are needed; may be null
    needed_note: column.text,
    needed_by_name: column.text,
    needed_at: column.text, // ISO timestamp: when it was typed
    note: column.text,
    source: column.text, // 'team' | 'local_report'
    reported_by_name: column.text,
    updated_by_id: column.text,
    updated_by_name: column.text,
    updated_at: column.text,
    created_at: column.text,
  },
  {
    indexes: {
      scope_idx: ['scope_key'],
    },
  },
);

/** The five synced tables round 2 adds, by the server's names. */
export const anesthesiaRound2SyncedTables = {
  case_infusion_steps,
  case_handoffs,
  anesthesia_requests,
  mission_anesthesia_settings,
  mission_drug_sheet_rows,
};
