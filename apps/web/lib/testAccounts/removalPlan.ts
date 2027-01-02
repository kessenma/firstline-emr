// apps/web/lib/testAccounts/removalPlan.ts
//
// What `firstline test-accounts remove` takes away, table by table. Two lists:
//
//   REMOVAL_STEPS     the statements, in the order they run (remove.ts runs them in one
//                     transaction). They read two temporary tables the removal fills first:
//                       ta_users     the accounts being removed, and the accounts those made
//                       ta_patients  the patients those accounts created (the set's made-up
//                                    patients among them)
//   TABLE_DECISIONS   one line for EVERY table of the schema: how its rows leave, or why they
//                     stay. removalPlan.test.ts fails for a table without a line, for a foreign
//                     key to `users` that would block the removal, and for a line that claims
//                     a cascade the schema does not have. A new table can't be forgotten.
//
// The order leaves no row pointing at a removed row: first what hangs on the patients without
// a cascade, then what the accounts made on other people's charts and records, then the
// patients, then the accounts (the database cascades the rest).
//
// What stays, on purpose:
//   - data_exchange_log: the record of who did what, the create and remove rows included.
//   - chart_access_log rows about patients that are NOT removed: who opened a real chart stays
//     on record even when it was a test account. (Rows about the removed patients go.)
//   - Settings a test admin changed (organization profile, feature switches, legal texts…): the
//     database clears "changed by", the setting itself stays as it was left.
//   - Changes a test account made to rows it did not make (an edited patient field).

export interface RemovalStep {
  table: string;
  /** "delete" removes rows, "clear" empties a column that named a removed account. */
  action: "delete" | "clear";
  sql: string;
}

const U = "(SELECT id FROM ta_users)";
const UT = "(SELECT id::text FROM ta_users)";
const P = "(SELECT id FROM ta_patients)";
const THREADS = `(SELECT id FROM internal_message_threads WHERE created_by IN ${U})`;
const CALLS = `(SELECT id FROM video_call_sessions WHERE started_by_id IN ${U})`;
const JOBS = `(SELECT id FROM fhir_jobs WHERE created_by_id IN ${U})`;
const BACKUPS = `(SELECT id FROM backups WHERE created_by IN ${U})`;
const NOTICES = `(SELECT id FROM notifications WHERE patient_id IN ${P})`;

const del = (table: string, where: string): RemovalStep => ({ table, action: "delete", sql: `DELETE FROM "${table}" WHERE ${where}` });
const clear = (table: string, column: string, where = `"${column}" IN ${U}`): RemovalStep => ({
  table,
  action: "clear",
  sql: `UPDATE "${table}" SET "${column}" = NULL WHERE ${where}`,
});

/** Tables whose rows carry an author (author_id): the anesthesia record's parts. */
export const AUTHORED_CASE_TABLES = [
  "anesthesia_assessments",
  "case_checklist",
  "case_controlled_drugs",
  "case_doses",
  "case_events",
  "case_fluids",
  "case_readings",
  "case_staff",
  // Anesthesia round 2: drips and the handoff are entries like the others.
  "case_infusion_steps",
  "case_handoffs",
] as const;

/** OIDC rows that carry the signed-in account in their payload. */
export const OIDC_ACCOUNT_TABLES = [
  "oidc_sessions",
  "oidc_grants",
  "oidc_access_tokens",
  "oidc_authorization_codes",
  "oidc_refresh_tokens",
  "oidc_device_codes",
  "oidc_interactions",
] as const;

export const REMOVAL_STEPS: readonly RemovalStep[] = [
  // ── 1. What hangs on the removed patients without a cascade ──
  del("chart_access_log", `patient_id IN ${P}`),
  del("notification_deliveries", `notification_id IN ${NOTICES}`),
  del("notifications", `patient_id IN ${P}`),
  del("telegram_threads", `patient_id IN ${P}`),
  del("fhir_deleted_resources", `patient_id IN ${P}`),
  del("external_identifiers", `local_id IN ${P}`),

  // ── 2. What the accounts made on charts they did not create ──
  del("note_edits", `editor_id IN ${U}`),
  del("notes", `author_id IN ${U}`),
  clear("notes", "attending_physician_id"),
  // A note someone else wrote and a removed account edited last: the name stays as text.
  clear("notes", "last_editor_id"),
  del("patient_observations", `recorded_by_id IN ${U}`),
  del("patient_encounters", `recorded_by_id IN ${U}`),
  del("patient_list_items", `recorded_by_id IN ${U}`),
  del("patient_clearances", `marked_by_id IN ${U}`),
  del("med_orders", `dr_id IN ${U}`),
  del("rx_orders", `dr_id IN ${UT}`),
  clear("rx_orders", "patient_link_sent_by"),
  clear("rx_orders", "cancelled_by_user_id"),
  del("patient_care_team", `assigned_by IN ${U}`),
  del("care_team_conflicts", `conflicting_user_ids && ARRAY${UT}`),
  clear("care_team_conflicts", "resolved_by"),
  ...AUTHORED_CASE_TABLES.map((t) => del(t, `author_id IN ${U}`)),
  del("surgical_cases", `created_by_id IN ${U}`),
  del("chart_changes", `actor_user_id IN ${U}`),
  del("patient_media", `video_call_session_id IN ${CALLS}`),
  del("video_call_sessions", `started_by_id IN ${U}`),
  del("telegram_link_codes", `created_by_id IN ${U}`),
  del("telegram_messages", `sender_id IN ${UT}`),
  {
    table: "telegram_threads",
    action: "clear",
    sql: `UPDATE "telegram_threads" SET "participants" = ARRAY(SELECT x FROM unnest("participants") x WHERE x NOT IN ${UT}) WHERE "participants" && ARRAY${UT}`,
  },
  del("patient_drafts", `created_by_id IN ${U}`),
  // The copy of the care team kept on the patient row, and two columns that name a person.
  {
    table: "patients",
    action: "clear",
    sql: `UPDATE "patients" SET "care_team" = COALESCE((SELECT json_agg(m) FROM json_array_elements("care_team") m WHERE (m->>'userId') NOT IN ${UT}), '[]'::json) WHERE id NOT IN ${P} AND "care_team" IS NOT NULL AND json_typeof("care_team") = 'array' AND EXISTS (SELECT 1 FROM json_array_elements("care_team") m WHERE (m->>'userId') IN ${UT})`,
  },
  clear("patients", "coordinator_id", `"coordinator_id" IN ${U} AND id NOT IN ${P}`),
  clear("patients", "triaged_by", `id NOT IN ${P} AND ("triaged_by"->>'email') IN (SELECT email FROM users WHERE id IN ${U})`),

  // ── 3. Staff messages, missions and admin records the accounts made ──
  clear("user_feedback", "thread_id", `"thread_id" IN ${THREADS}`),
  clear("missions", "group_chat_thread_id", `"group_chat_thread_id" IN ${THREADS}`),
  del("internal_messages", `sender_id IN ${U}`),
  del("internal_message_threads", `created_by IN ${U}`),
  {
    table: "internal_message_threads",
    action: "clear",
    sql: `UPDATE "internal_message_threads" SET "participants" = ARRAY(SELECT x FROM unnest("participants") x WHERE x NOT IN ${UT}) WHERE "participants" && ARRAY${UT}`,
  },
  del("mission_attachments", `uploaded_by IN ${U}`),
  del("missions", `created_by IN ${U}`),
  clear("mission_requests", "reviewed_by"),
  clear("user_feedback", "reviewed_by"),
  clear("user_follow_up_emails", "sent_by_admin_id"),
  del("user_profile_logs", `changed_by IN ${U}`),
  clear("user_profile_update_requests", "reviewed_by"),
  del("backup_restores", `restored_by IN ${U} OR backup_id IN ${BACKUPS}`),
  del("backups", `created_by IN ${U}`),
  del("admin_notifications", `sender_id IN ${U}`),

  // ── 4. Data exchange: clients, connections and jobs a test admin set up ──
  del("external_identifiers", `created_by_job_id IN ${JOBS}`),
  del("imported_practitioners", `created_by_job_id IN ${JOBS}`),
  del("fhir_jobs", `created_by_id IN ${U}`),
  del("fhir_api_clients", `created_by_id IN ${U}`),
  del("fhir_connections", `created_by_id IN ${U}`),

  // ── 5. Sign-ins to outside services (admin sign-in for Zitadel and the like) ──
  ...OIDC_ACCOUNT_TABLES.map((t) => del(t, `payload->>'accountId' IN ${UT}`)),

  // ── 6. The patients, then the accounts. The database cascades the rest. ──
  // ta_patients holds exactly the patients these accounts created; both are said so the link
  // from a patient to its creator is plainly dealt with here.
  del("patients", `id IN ${P} OR created_by_id IN ${U}`),
  // Notices whose every recipient is one of the accounts: nobody would read them after this.
  // (Notices that also reached someone else stay; their rows for the accounts cascade.)
  del(
    "notifications",
    `id IN (SELECT notification_id FROM user_notifications WHERE user_id IN ${U} UNION SELECT notification_id FROM notification_recipients WHERE user_id IN ${U}) AND NOT EXISTS (SELECT 1 FROM user_notifications o WHERE o.notification_id = notifications.id AND o.user_id NOT IN ${U}) AND NOT EXISTS (SELECT 1 FROM notification_recipients o WHERE o.notification_id = notifications.id AND o.user_id NOT IN ${U})`,
  ),
  del("users", `id IN ${U}`),
];

export type Decision =
  /** Goes with the account: a foreign key to `users` that cascades. */
  | "with-account"
  /** Goes with the patient: a foreign key to `patients` that cascades. */
  | "with-patient"
  /** Goes with another row that is removed (the table named in `via`). */
  | "with-parent"
  /** Has statements in REMOVAL_STEPS and nothing else decides it. */
  | "steps"
  /** Rows stay; a column naming the account is cleared by the database (ON DELETE SET NULL). */
  | "name-cleared"
  /** Rows stay on purpose; the note says why. */
  | "kept"
  /** Holds nothing an account or a patient made. */
  | "no-link";

export interface TableDecision {
  how: Decision;
  /** For with-parent: the parent table. */
  via?: string;
  note?: string;
}

const account: TableDecision = { how: "with-account" };
const patient: TableDecision = { how: "with-patient" };
const parent = (via: string): TableDecision => ({ how: "with-parent", via });
const steps = (note: string): TableDecision => ({ how: "steps", note });
const setting = (note = "a setting or shared record; who changed it last is cleared"): TableDecision => ({ how: "name-cleared", note });
const noLink = (note: string): TableDecision => ({ how: "no-link", note });

export const TABLE_DECISIONS: Readonly<Record<string, TableDecision>> = {
  admin_notifications: steps("those the accounts sent"),
  admin_setup_checklist: setting(),
  admins: account,
  anesthesia_assessments: { ...patient, note: "and rows the accounts wrote on other charts (steps)" },
  backup_restores: steps("restores the accounts ran, and restores of their backups"),
  backups: steps("backups the accounts made (the stored file too)"),
  call_participants: account,
  calls: account,
  care_team_conflicts: { ...patient, note: "and conflicts naming the accounts (steps)" },
  case_checklist: { ...patient, note: "and rows the accounts wrote on other charts (steps)" },
  case_controlled_drugs: { ...patient, note: "and rows the accounts wrote on other charts (steps)" },
  case_doses: { ...patient, note: "and rows the accounts wrote on other charts (steps)" },
  case_events: { ...patient, note: "and rows the accounts wrote on other charts (steps)" },
  case_fluids: { ...patient, note: "and rows the accounts wrote on other charts (steps)" },
  case_readings: { ...patient, note: "and rows the accounts wrote on other charts (steps)" },
  // My cases (docs/features/my-cases/contract.md): a place on another patient's case keeps the
  // name it was written with; mission rows go with a removed mission.
  case_assignments: { ...patient, note: "places on other charts keep their name; the account link is cleared" },
  case_calls: { ...patient, note: "calls on other charts keep their sender's name; the link is cleared" },
  case_list_drafts: setting("a mission's draft for a day; who saved it last is cleared"),
  case_list_publications: setting("the record of a publish; the name stays as text"),
  case_room_teams: setting("a mission's room team for a day; the account is cleared, the name stays as text"),
  team_members: { how: "with-account", note: "memberships go with the account; those of a removed mission go with it" },
  mission_case_settings: setting(),
  mission_local_staff: setting("a mission's local staff list; who added a name is cleared"),
  mission_roles: account,
  case_staff: { ...patient, note: "and rows the accounts wrote on other charts (steps)" },
  // Anesthesia round 2 (docs/features/anesthesia/round-2/contract.md): entries go like the
  // record's other entries; a request on another patient's chart keeps the names it was written
  // with; a mission's settings and drugs sheet go with a removed mission, else they stay with
  // the account links cleared.
  case_infusion_steps: { ...patient, note: "and rows the accounts wrote on other charts (steps)" },
  case_handoffs: { ...patient, note: "and rows the accounts wrote on other charts (steps); a receiver's link is cleared" },
  anesthesia_requests: { ...patient, note: "requests on other charts keep the names of who asked, held and closed; the links are cleared" },
  anesthesia_request_events: { ...parent("anesthesia_requests"), note: "lines about other charts' requests keep their names; the links are cleared" },
  mission_anesthesia_settings: setting(),
  anesthesia_list_changes: setting("the history of the drug list and the templates; the name stays as text"),
  mission_drug_sheet_rows: setting("a mission's drugs sheet; who changed a row last is cleared, the names stay as text"),
  mission_drug_sheet_changes: setting("the sheet's history; the account is cleared, the name stays as text"),
  mission_drug_reports: setting("links for local staff and their reports; who made and who reviewed one is cleared, the names stay as text"),
  mission_drug_report_attempts: noLink("the record of use of a link for local staff: it names no account, and goes with its link"),
  case_templates: setting(),
  chart_access_grants: account,
  chart_access_log: { how: "kept", note: "rows about removed patients go (steps); looks at other charts stay on record" },
  chart_changes: { ...patient, note: "and changes the accounts made on other charts (steps)" },
  cli_assertions: parent("cli_keys"),
  cli_keys: account,
  cli_tokens: parent("cli_keys"),
  code_concepts: noLink("code list"),
  cpt_codes: noLink("code list"),
  data_exchange_log: { how: "kept", note: "the record of admin actions; the account's name stays as text" },
  demo_state: noLink("demo servers only"),
  demo_patient_pool: noLink("demo servers only"),
  demo_pool_draws: noLink("demo servers only"),
  demo_visitors: noLink("demo servers only"),
  drug_list: setting(),
  external_identifiers: steps("links of removed patients and of jobs the accounts ran"),
  fhir_api_assertions: parent("fhir_api_clients"),
  fhir_api_clients: steps("API clients a test admin registered"),
  fhir_api_tokens: parent("fhir_api_clients"),
  fhir_api_usage: parent("fhir_api_clients"),
  fhir_auto_send: parent("fhir_connections"),
  fhir_connections: steps("an OpenEMR connection a test admin made"),
  fhir_deleted_resources: steps("records about removed patients"),
  fhir_jobs: steps("jobs the accounts started"),
  fhir_outbox: patient,
  icd10_codes: noLink("code list"),
  imported_practitioners: steps("people from files the accounts imported"),
  internal_message_thread_participants: account,
  internal_message_threads: steps("threads the accounts started; their ids leave other threads' lists"),
  internal_messages: steps("messages the accounts sent"),
  la_limit_tables: setting(),
  legal_document_versions: setting(),
  legal_documents: setting(),
  med_orders: { ...patient, note: "and orders the accounts wrote on other charts (steps)" },
  medgemma_settings: setting(),
  medgemma_suggestions: { ...patient, note: "on other patients, who took a suggestion is cleared" },
  mission_attachments: steps("files the accounts uploaded"),
  mission_requests: account,
  missions: steps("missions a test admin created"),
  note_edits: parent("notes"),
  notes: { ...patient, note: "and notes the accounts wrote on other charts (steps)" },
  notification_deliveries: account,
  notification_recipients: account,
  notifications: steps("those about removed patients, and those whose every recipient is removed"),
  oidc_access_tokens: steps("the accounts' sign-ins to outside services"),
  oidc_authorization_codes: steps("the accounts' sign-ins to outside services"),
  oidc_backchannel_auth_requests: noLink("not used for accounts"),
  oidc_client_credentials: noLink("service credentials"),
  oidc_device_codes: steps("the accounts' sign-ins to outside services"),
  oidc_grants: steps("the accounts' sign-ins to outside services"),
  oidc_interactions: steps("the accounts' sign-ins to outside services"),
  oidc_pushed_authorization_requests: noLink("short-lived, no account"),
  oidc_refresh_tokens: steps("the accounts' sign-ins to outside services"),
  oidc_replay_detection: noLink("token ids only"),
  oidc_sessions: steps("the accounts' sign-ins to outside services"),
  oidc_signing_keys: noLink("the server's key"),
  org_feature_flags: setting(),
  org_modules: setting(),
  organization_profile: setting(),
  passkey_credentials: account,
  patient_access: account,
  patient_care_team: account,
  patient_clearances: { ...patient, note: "and clearances the accounts marked on other charts (steps)" },
  patient_consents: patient,
  patient_drafts: steps("drafts the accounts started"),
  patient_encounters: { ...patient, note: "and visits the accounts recorded on other charts (steps)" },
  patient_follow_ups: parent("telegram_threads"),
  patient_intakes: setting(),
  patient_list_items: { ...patient, note: "and entries the accounts recorded on other charts (steps)" },
  patient_media: { ...patient, note: "and pictures from calls the accounts started (steps)" },
  patient_message_notices: account,
  patient_observations: { ...patient, note: "and readings the accounts recorded on other charts (steps)" },
  patient_specialties: patient,
  patients: steps("patients the accounts created; on other patients, the accounts leave the care-team copy"),
  pending_link_attempts: noLink("Telegram linking attempts, no account"),
  portal_code_attempts: noLink("patient portal attempts, no account"),
  portal_message_meta: parent("telegram_messages"),
  portal_mission_settings: parent("missions"),
  portal_notice_texts: setting(),
  portal_notices: patient,
  portal_pairings: patient,
  portal_patient_state: patient,
  portal_sessions: patient,
  portal_settings: setting(),
  portal_signin_links: patient,
  provider_kinds: noLink("built-in list"),
  push_devices: account,
  push_gateway_settings: setting(),
  rx_order_access: parent("rx_orders"),
  rx_order_access_attempts: parent("rx_orders"),
  rx_order_items: patient,
  rx_orders: { ...patient, note: "and prescriptions the accounts wrote on other charts (steps)" },
  security_questions: account,
  sign_in_limits: noLink("counted tries by account id or address, no key to users; rows run out on their own"),
  specialties: noLink("the catalogue; a set only uses names it already holds"),
  specialty_fields: noLink("the catalogue"),
  staff_bot_link_tokens: account,
  staff_bot_links: account,
  staff_bot_settings: setting(),
  staff_confirmations: account,
  staff_sessions: account,
  surgical_cases: { ...patient, note: "and cases the accounts created on other charts (steps)" },
  sync_scope: account,
  telegram_intake_tokens: patient,
  telegram_link_codes: { ...patient, note: "and codes the accounts made for other patients (steps)" },
  telegram_messages: parent("telegram_threads"),
  telegram_thread_participants: account,
  telegram_threads: steps("threads of removed patients; the accounts' ids leave other threads' lists"),
  test_accounts: account,
  totp_credentials: account,
  two_factor_recovery_codes: account,
  two_factor_reset_requests: account,
  user_agreements: account,
  user_feedback: account,
  user_follow_up_emails: account,
  user_messages: account,
  user_notifications: account,
  user_profile_logs: account,
  user_profile_update_requests: account,
  user_settings: account,
  user_specialties: account,
  users: steps("the accounts themselves, and accounts a test admin created"),
  video_call_sessions: { ...patient, note: "and calls the accounts started with other patients (steps)" },
};

/** Columns holding stored files, read before the rows go (remove.ts deletes the files after). */
export const FILE_COLUMNS: ReadonlyArray<{ table: string; column: string; where: string }> = [
  { table: "users", column: "image", where: `id IN ${U}` },
  { table: "patient_media", column: "url", where: `patient_id IN ${P} OR video_call_session_id IN ${CALLS}` },
  { table: "internal_messages", column: "media_url", where: `sender_id IN ${U} OR thread_id IN ${THREADS}` },
  { table: "telegram_messages", column: "media_url", where: `sender_id IN ${UT} OR thread_id IN (SELECT id FROM telegram_threads WHERE patient_id IN ${P})` },
  { table: "mission_attachments", column: "file_path", where: `uploaded_by IN ${U} OR mission_id IN (SELECT id FROM missions WHERE created_by IN ${U})` },
  { table: "backups", column: "file_path", where: `created_by IN ${U}` },
  { table: "backups", column: "auth_dump_path", where: `created_by IN ${U}` },
];
