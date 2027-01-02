// Docs: https://docs.firstline.care/developers/offline-sync/
// apps/mobile/src/services/powersync/uploadRoutes.ts
// How each synced table's local writes reach the server: one registry that the upload
// connector (PowerSyncService.processChange) reads, and that a test checks against
// powerSyncSchema and sync-rules.yaml (__tests__/uploadRoutes.test.ts), so a new synced
// table can't be skipped silently. Pure: no React Native imports.

/** Table name → API path (prefixed with the server's `/api` by getApiUrl). */
export type UploadRoute =
  /** Standard mapping: PUT → POST/PATCH `{endpoint}`, PATCH → PATCH `{endpoint}/{id}`. */
  | { kind: 'route'; endpoint: string }
  /** Its own handler in PowerSyncService (the path needs a patient id, or the API differs). */
  | { kind: 'special'; handler: SpecialUploadHandler; uploadsAfter?: readonly string[] }
  /** The phone only reads this table; a local write to it is logged and skipped. */
  | { kind: 'serverWrittenOnly'; reason: string };

export type SpecialUploadHandler =
  | 'notes'
  | 'patient_care_team'
  | 'telegram_link_codes'
  | 'patient_list_items'
  | 'patient_encounters'
  | 'patient_observations'
  | 'anesthesia'
  | 'case_list_drafts';

const readOnly = (reason: string): UploadRoute => ({ kind: 'serverWrittenOnly', reason });
const VIA_API = 'the phone only reads it; changes go through the API and sync back';

// The anesthesia record (docs/features/anesthesia/contract.md, "What the phone changes"): one
// handler (anesthesiaUpload.ts) for the case table and every entry table. Order in a batch:
// patients → visits → the case → who is on it → the entries → assessments.
const anesthesiaEntry = (...extra: string[]): UploadRoute => ({
  kind: 'special',
  handler: 'anesthesia',
  uploadsAfter: ['patients', 'patient_encounters', 'surgical_cases', 'case_staff', ...extra],
});
const ANESTHESIA_LIST = 'admins change it through /api/anesthesia; the phone reads the synced rows';
const MY_CASES = 'changed through the My cases routes; the phone reads the synced rows';

/**
 * Every synced (not localOnly) table in powerSyncSchema, and only those.
 *
 * Adding a synced table? Add it here too: as `route` / `special` if the phone writes it (and
 * write the upload), or as `serverWrittenOnly` with the reason. The guard test fails otherwise.
 */
export const UPLOAD_ROUTES = {
  // Mapped through the standard handler
  patients: { kind: 'route', endpoint: '/patient' },
  // The patient list row of a chart this phone doesn't hold (schema note on `patient_list`):
  // dashboard edits (status, priority, notes) upload as PATCH /patient/{id}, which accepts
  // those fields from every staff member. The phone never creates or deletes list rows.
  patient_list: { kind: 'route', endpoint: '/patient' },
  users: { kind: 'route', endpoint: '/user' },
  // Specialties (db/specialtySql.ts): the phone reads the rows.
  // A pick of a patient's specialties made here travels on the patient's own row.
  specialty_fields: readOnly('the catalogue is changed by admins on the web'),
  specialties: readOnly('the catalogue is changed by admins on the web'),
  user_specialties: readOnly('a person\'s specialties change through the profile and request routes'),
  patient_specialties: readOnly('a patient\'s specialties are sent with the patient row (POST and PATCH /patient); the server writes the rows'),

  // Own handlers
  // After visits (Q110): a note can point at a visit made offline, and the server links it only
  // when it already has that visit (else it keeps the note without one).
  notes: { kind: 'special', handler: 'notes', uploadsAfter: ['patients', 'patient_encounters'] },
  patient_care_team: { kind: 'special', handler: 'patient_care_team' },
  // Only the server makes link codes (rig finding F2): the screen asks it while connected. A row
  // here was queued offline by an earlier build; it is not sent, and the sync sheet says so.
  telegram_link_codes: { kind: 'special', handler: 'telegram_link_codes' },
  // Uploads after `patients` in a batch: an item for a patient created offline needs the
  // patient on the server first (the list-item routes answer 404 for an unknown patient).
  patient_list_items: {
    kind: 'special',
    handler: 'patient_list_items',
    uploadsAfter: ['patients'],
  },
  // Visits and vitals (Phase 4, Q80: vitals are added offline): visitUpload.ts. A visit made on
  // the phone uploads after its patient, and its vitals after the visit.
  patient_encounters: {
    kind: 'special',
    handler: 'patient_encounters',
    uploadsAfter: ['patients'],
  },
  patient_observations: {
    kind: 'special',
    handler: 'patient_observations',
    uploadsAfter: ['patients', 'patient_encounters'],
  },

  // Anesthesia record: the case, who is on it, then the entries (anesthesiaUpload.ts). The
  // phone never deletes these rows and never sends a delete.
  surgical_cases: { kind: 'special', handler: 'anesthesia', uploadsAfter: ['patients', 'patient_encounters'] },
  case_staff: { kind: 'special', handler: 'anesthesia', uploadsAfter: ['patients', 'patient_encounters', 'surgical_cases'] },
  case_events: anesthesiaEntry(),
  case_doses: anesthesiaEntry(),
  case_fluids: anesthesiaEntry(),
  case_readings: anesthesiaEntry(),
  case_checklist: anesthesiaEntry(),
  case_controlled_drugs: anesthesiaEntry(),
  // After the entries: an assessment may point at a case.
  anesthesia_assessments: anesthesiaEntry(
    'case_events',
    'case_doses',
    'case_fluids',
    'case_readings',
    'case_checklist',
    'case_controlled_drugs',
  ),

  // Read-only on the phone
  case_templates: readOnly(ANESTHESIA_LIST),
  drug_list: readOnly(ANESTHESIA_LIST),
  la_limit_tables: readOnly('an admin picks the limit table with POST /api/anesthesia/limit-table'),
  // Anesthesia round 2 (docs/features/anesthesia/round-2/contract.md, "What the phone changes").
  // A drip's steps and the handoff are entries of the record: they upload after their case,
  // like doses (anesthesiaUpload.ts), and are never deleted. The other three are read-only.
  case_infusion_steps: anesthesiaEntry(),
  case_handoffs: anesthesiaEntry(),
  anesthesia_requests: readOnly('asked and taken through /api/anesthesia/requests, online; the phone reads the synced rows'),
  mission_anesthesia_settings: readOnly('the anesthesia lead and admins change them through /api/anesthesia/mission-settings'),
  mission_drug_sheet_rows: readOnly('read-only on the phone until the drugs sheet is built for it'),
  // My cases (docs/features/my-cases/contract.md): changes go through /api/my-cases and sync back.
  case_list: readOnly(MY_CASES),
  case_assignments: readOnly(MY_CASES),
  case_calls: readOnly(MY_CASES),
  // A planner's draft, edited offline on the phone: the whole draft goes to PUT
  // /api/my-cases/drafts (a local delete to POST /drafts/discard). draftUpload.ts.
  case_list_drafts: { kind: 'special', handler: 'case_list_drafts' },
  mission_case_settings: readOnly('admins change them with PUT /api/my-cases/settings'),
  mission_roles: readOnly('admins mark planners and anesthesia leads with POST /api/my-cases/roles'),
  mission_local_staff: readOnly('planners and admins change the list with POST /api/my-cases/local-staff'),
  case_room_teams: readOnly('planners set room teams in the draft or with PUT /api/my-cases/room-teams'),
  team_members: readOnly('admins change mission members on the web (lib/missions/membership.ts)'),
  care_team_conflicts: readOnly('written by the server on care-team changes; admins resolve them through the API'),
  user_profile_update_requests: readOnly('approve, deny and delete go through /api/admin/profile-update-requests/{id}'),
  note_edits: readOnly('audit trail the server writes on each note save'),
  med_orders: readOnly(VIA_API),
  rx_orders: readOnly(VIA_API),
  rx_order_items: readOnly('the server rewrites prescription lines from rx_orders.prescriptions (Q71)'),
  patient_media: readOnly('media uploads go through the offline queue and the media API'),
  missions: readOnly(VIA_API),
  mission_attachments: readOnly(VIA_API),
  internal_message_threads: readOnly('staff threads are created through the messaging API (offline queue)'),
  internal_message_thread_participants: readOnly(VIA_API),
  internal_messages: readOnly('staff messages are sent through the messaging API (offline queue)'),
  telegram_threads: readOnly('written by the server from the Telegram bot'),
  telegram_messages: readOnly('patient messages are sent through the Telegram API (offline queue)'),
  telegram_thread_participants: readOnly('written by the server'),
  user_messages: readOnly(VIA_API),
  patient_follow_ups: readOnly('written by the server'),
  notifications: readOnly('written by the server'),
  notification_recipients: readOnly('written by the server'),
  video_call_sessions: readOnly('written by the server from LiveKit webhooks'),
  admins: readOnly(VIA_API),
  user_settings: readOnly('settings are saved with PATCH /api/user-settings/{userId}'),
  admin_notifications: readOnly(VIA_API),
  user_profile_logs: readOnly('audit trail the server writes on profile changes'),
  user_feedback: readOnly(VIA_API),
  // Read by the admin's phone backup (P3B); admins change them on the web.
  legal_documents: readOnly('admins edit and publish them on the web'),
  legal_document_versions: readOnly('written by the server when an admin publishes a document'),
  user_agreements: readOnly('written by the server when someone accepts a document'),
  patient_consents: readOnly('written by the server from the patient intake form'),
  mission_requests: readOnly('asked and reviewed through the mission request routes'),
} as const satisfies Record<string, UploadRoute>;

export type UploadRoutedTable = keyof typeof UPLOAD_ROUTES;

/** The registry entry for a table, or undefined for a table the registry doesn't know. */
export function uploadRouteFor(table: string): UploadRoute | undefined {
  return Object.prototype.hasOwnProperty.call(UPLOAD_ROUTES, table)
    ? (UPLOAD_ROUTES as Record<string, UploadRoute>)[table]
    : undefined;
}

/**
 * Thrown by an upload handler when the change must be sent again later (401, a 404 that may
 * clear, 5xx, network). The connector then leaves the whole batch in PowerSync's queue
 * instead of completing it, so nothing after it is lost; the SDK calls uploadData again.
 * Every route a batch touches must therefore be safe to call twice.
 */
export class UploadRetryError extends Error {
  /** The HTTP status that asked for the retry, when a server answered. */
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'UploadRetryError';
    this.status = status;
  }
}

/**
 * Group a batch's changes by table, keeping each table's changes in their original order.
 *
 * Tables come in first-seen order, except that a table with `uploadsAfter` moves behind the
 * tables it names when they are in the batch too. First-seen order alone isn't enough: an
 * item for an existing patient, then a new patient, then an item for that new patient would
 * otherwise upload the second item before its patient.
 */
export function groupChangesByTable<T extends { table: string }>(
  changes: readonly T[],
): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const change of changes) {
    const list = grouped.get(change.table);
    if (list) list.push(change);
    else grouped.set(change.table, [change]);
  }

  const order = [...grouped.keys()];
  // Each pass moves a dependent table right behind the last of its dependencies; a few passes
  // settle any chain. A cycle would never settle, so the pass count is bounded.
  for (let pass = 0; pass < order.length; pass++) {
    let moved = false;
    for (const table of [...order]) {
      const route = uploadRouteFor(table);
      const after = route && route.kind === 'special' ? route.uploadsAfter ?? [] : [];
      const lastDep = Math.max(-1, ...after.map(dep => order.indexOf(dep)));
      const at = order.indexOf(table);
      if (lastDep > at) {
        order.splice(at, 1);
        order.splice(lastDep, 0, table);
        moved = true;
      }
    }
    if (!moved) break;
  }

  return new Map(order.map(table => [table, grouped.get(table)!]));
}
