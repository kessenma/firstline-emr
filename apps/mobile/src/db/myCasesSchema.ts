// apps/mobile/src/db/myCasesSchema.ts
/**
 * My cases (docs/features/my-cases/contract.md, Sync). Nine synced tables, filled by the
 * `case_list`, `case_list_mission`, `case_list_admin`, `case_drafts`, `case_drafts_admin` and
 * `demo_case_list` buckets (round 2 adds `case_room_teams` and `team_members`); the names and
 * columns are the server's. No `id` column: PowerSync adds it. jsonb columns are text (JSON),
 * booleans 0/1, dates (YYYY-MM-DD) and times text.
 *
 * `case_list` is the slim copy of `surgical_cases` (`FROM surgical_cases AS case_list`) that
 * every approved account gets; the full rows stay in `surgical_cases` (anesthesia record).
 *
 * Read-only on the phone except `case_list_drafts`, which a planner edits offline and uploads
 * with PUT /api/my-cases/drafts (the phone package wires that upload). Every other change goes
 * through the /api/my-cases routes and syncs back.
 */
import { column, Table } from '@powersync/react-native';

const case_list = new Table(
  {
    patient_id: column.text,
    mission_id: column.text,
    operation: column.text,
    hospital: column.text,
    status: column.text, // 'planned' | 'running' | 'recovery' | 'signed'
    planned_on: column.text, // YYYY-MM-DD, mission time
    room: column.text,
    list_position: column.integer,
    planned_minutes: column.integer,
    standby: column.integer, // boolean as 0/1
    confirmed_at: column.text, // null = To confirm (D17)
    confirmed_by_name: column.text,
    cancelled_at: column.text,
    cancelled_by_name: column.text,
    cancel_reason: column.text,
    created_by_id: column.text,
    created_at: column.text,
    updated_at: column.text,
    // Round 2 (Q38): set once by the server when the case starts and ends.
    started_at: column.text,
    ended_at: column.text,
    // Anesthesia round 2 (docs/features/anesthesia/round-2/contract.md, Sync): names only,
    // no screen, hook or type reads them yet.
    kind: column.text, // 'operation' | 'short'
    short_kind: column.text, // which short case; null for an operation
  },
  { indexes: { mission_day_idx: ['mission_id', 'planned_on'], patient_idx: ['patient_id'] } },
);

const case_assignments = new Table(
  {
    case_id: column.text,
    patient_id: column.text,
    mission_id: column.text,
    scope_key: column.text, // the mission id, or 'org'
    user_id: column.text, // null for a typed or local staff name
    name: column.text,
    local_staff_id: column.text,
    role: column.text, // 'surgeon' | 'assistant' | 'anesthesia_provider' | 'supervisor' | 'nurse'
    state: column.text, // 'asked' | 'on'
    via: column.text, // 'self' | 'planner' | 'call'
    added_by_id: column.text,
    added_by_name: column.text,
    published_at: column.text, // null: not live yet (an ask)
    removed_at: column.text, // taken off; kept so lists can say by whom
    removed_by_id: column.text,
    removed_by_name: column.text,
    created_at: column.text,
    updated_at: column.text,
  },
  { indexes: { case_idx: ['case_id'], user_idx: ['user_id'] } },
);

const case_calls = new Table(
  {
    case_id: column.text,
    patient_id: column.text,
    mission_id: column.text,
    scope_key: column.text,
    gap: column.text, // 'surgeon' | 'assistant' | 'anesthesia'
    sent_by_id: column.text,
    sent_by_name: column.text,
    sent_at: column.text,
    recipient_count: column.integer,
    closed_at: column.text,
    closed_by_id: column.text,
    closed_by_name: column.text,
    close_reason: column.text, // 'filled' | 'withdrawn' | 'expired'
  },
  { indexes: { case_idx: ['case_id'] } },
);

const case_list_drafts = new Table(
  {
    mission_id: column.text,
    scope_key: column.text,
    day: column.text, // YYYY-MM-DD
    data: column.text, // JSON: DraftData (@firstline/shared/my-cases draft.ts)
    edited_by_id: column.text,
    edited_by_name: column.text,
    edited_at: column.text,
    edited_on: column.text, // 'web' | 'phone'
    reminded_at: column.text,
    created_at: column.text,
  },
  { indexes: { scope_day_idx: ['scope_key', 'day'] } },
);

const mission_case_settings = new Table(
  {
    mission_id: column.text,
    scope_key: column.text,
    style: column.text, // 'pick_own' | 'picks_need_ok' | 'planner_assigns'
    itinerary: column.text, // 'before_arrival' | 'on_ground'
    day_arranged_by: column.text, // 'on_case' | 'anyone'
    anesthesia_source: column.text, // 'visiting' | 'local_staff'
    time_zone: column.text, // IANA name, or null (UTC until set)
    rooms: column.text, // JSON array of room names
    reminder_time: column.text, // HH:MM, mission time
    reminder_push: column.integer, // boolean as 0/1
    no_list_reminded_on: column.text,
    pre_arrival_reminded_at: column.text,
    // Round 2 (Q33, Q35, Q36, Q40, Q41): day start and end, the scheduling assistant.
    day_start: column.text, // HH:MM, mission time
    day_end: column.text, // HH:MM
    assistant_rules: column.text, // JSON: { <rule>: { on, weight } }
    people_mode: column.text, // 'room_teams' | 'by_load'
    packing: column.text, // 'spread' | 'fill'
    fill_target_percent: column.integer,
    use_clearing_plan: column.integer, // boolean as 0/1
    specialty_minutes: column.text, // JSON: { <specialty>: minutes }
    updated_by_id: column.text,
    updated_at: column.text,
    created_at: column.text,
  },
  { indexes: { scope_idx: ['scope_key'] } },
);

const mission_roles = new Table(
  {
    mission_id: column.text,
    scope_key: column.text,
    user_id: column.text,
    role: column.text, // 'planner' | 'anesthesia_lead'
    added_by_id: column.text,
    created_at: column.text,
  },
  { indexes: { scope_idx: ['scope_key'], user_idx: ['user_id'] } },
);

const mission_local_staff = new Table(
  {
    mission_id: column.text,
    scope_key: column.text,
    name: column.text,
    role: column.text, // a label such as "Nurse anesthetist", never a right
    active: column.integer, // boolean as 0/1
    created_by_id: column.text,
    created_at: column.text,
    updated_at: column.text,
  },
  { indexes: { scope_idx: ['scope_key'] } },
);

// Round 2 (Q37): one row per mission key, day, room and role of a published room team.
const case_room_teams = new Table(
  {
    mission_id: column.text,
    scope_key: column.text,
    day: column.text, // YYYY-MM-DD
    room: column.text,
    role: column.text, // 'surgeon' | 'anesthesia' | 'assistant'
    user_id: column.text,
    local_staff_id: column.text,
    name: column.text,
    published_at: column.text,
    published_by_id: column.text,
    published_by_name: column.text,
    created_at: column.text,
    updated_at: column.text,
  },
  { indexes: { scope_day_idx: ['scope_key', 'day'] } },
);

// Round 2 (Q24): mission membership. `left_at` null while a member.
const team_members = new Table(
  {
    kind: column.text, // 'mission'
    mission_id: column.text,
    user_id: column.text,
    joined_at: column.text,
    left_at: column.text,
    added_by_id: column.text,
    added_by_name: column.text,
    left_by_id: column.text,
    how: column.text,
    created_at: column.text,
    updated_at: column.text,
  },
  { indexes: { mission_idx: ['mission_id'], user_idx: ['user_id'] } },
);

export const myCasesSyncedTables = {
  case_list,
  case_assignments,
  case_calls,
  case_list_drafts,
  mission_case_settings,
  mission_roles,
  mission_local_staff,
  case_room_teams,
  team_members,
};

// Local only (services/powersync/draftUpload.ts): one row per draft this phone edited, keyed by
// the draft row's id. `seen_edited_at` is the server's edited_at the phone had before it edited
// (sent as seenEditedAt, so the server's merge drops changes the planner took back);
// `local_edited_at` is the edited_at this phone wrote last, which tells a synced copy from the
// phone's own. Mission and day stay here after a local delete, for the discard upload.
const case_draft_seen = new Table(
  {
    mission_id: column.text,
    scope_key: column.text,
    day: column.text,
    seen_edited_at: column.text,
    local_edited_at: column.text,
  },
  { localOnly: true },
);

export const myCasesLocalTables = { case_draft_seen };
