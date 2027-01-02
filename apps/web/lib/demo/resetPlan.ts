// apps/web/lib/demo/resetPlan.ts
//
// The parts of the demo reset that need no database, so they run in unit
// tests: which tables a reset empties and which it leaves, the order to empty
// them in, and when an entry resets first. lib/demo/reset.ts does the work.
//
// Plan: docs/features/demo-mode-plan.md (D4, D7, Reset edge cases).

/**
 * Tables a reset leaves alone. Everything here must hold nothing a visitor
 * can write and nothing that points at a row in a wiped table
 * (resetPlan.test.ts checks the second against the schema's foreign keys).
 *
 * The database's own migration bookkeeping (schema "drizzle") is not a table
 * of the app's schema and is never touched either.
 */
export const KEEP_TABLES = [
  // The marker itself. The reset updates its one row; deleting it would stop
  // the server being a demo (plan D2).
  "demo_state",
  // Medical code lists: reference data loaded by whoever runs the server, read
  // by the search routes and written by no route. The seed doesn't own them.
  "icd10_codes",
  "cpt_codes",
  // The code lists (ICD-10-CM, LOINC, RxNorm) that scripts/load-codes.ts fills at startup.
  "code_concepts",
  // The admin sign-in (OIDC) signing key: server configuration made once on
  // first use, not visitor data. The running server keeps it in memory, so
  // wiping it would only make the next restart sign with a different key.
  "oidc_signing_keys",
  // The specialty catalogue: fields and the specialties under them, the same built-in rows
  // on every server (db/migrations/specialties.sql). Only an admin applying a module preset
  // writes them (`in_use` of the fields, lib/moduleSwitches.ts), and the demo blocks that route,
  // so a visitor can't change them. The database adds
  // an `unsorted` specialty for a name on a person or patient that matches nothing; the reset
  // forgets those nobody holds (reset.ts).
  "specialty_fields",
  "specialties",
  // The kinds of care provider: built-in rows too (db/migrations/provider_kinds.sql), written
  // by no route. Seeded staff point at them.
  "provider_kinds",
  // The pool "Add demo patients" draws from (db/schema/demoPatientPool.ts): copied from the
  // files in lib/demo/pool by lib/demo/poolTable.ts, the same 200 cases whatever visitors do.
  // A visitor only reads it (by draws); the copy is written again when a file's version changes.
  "demo_patient_pool",
] as const;

/**
 * Tables a reset empties before it seeds again: everything else. Most are
 * filled by the seed or by visitors; the rest are empty on a demo anyway
 * (backups, legal documents, sign-in bookkeeping) and are listed so that the
 * database after a reset equals the database after the first seed.
 *
 * Order here doesn't matter: planWipeOrder() sorts by the foreign keys the
 * database really has.
 */
export const WIPE_TABLES = [
  // People and their sign-in records. users, admins and user_settings keep the rows of
  // visitors' own accounts still in use, and demo_visitors those visitors
  // (visitorAwareDeletes in lib/demo/visitors.ts); everything else in them goes.
  "demo_visitors",
  // Which pool cases each visitor's space has drawn: the draws of spaces still in use stay with
  // their patients (visitorAwareDeletes in lib/demo/visitors.ts), the rest go.
  "demo_pool_draws",
  // Temporary test accounts' rows (lib/testAccounts). Never written on a demo server, which
  // refuses test accounts; listed so a reset would empty it all the same.
  "test_accounts",
  "users",
  "admins",
  // What each person and patient holds of the specialty catalogue. The database makes these
  // rows from users.doctor_specialty and patients.specialties; the reset empties them like
  // every other table and has them made again at the end for the accounts it keeps (reset.ts).
  "user_specialties",
  "patient_specialties",
  "user_settings",
  "security_questions",
  "user_follow_up_emails",
  "user_agreements",
  "user_messages",
  "user_profile_logs",
  "user_profile_update_requests",
  "user_feedback",
  "passkey_credentials",
  "totp_credentials",
  "two_factor_recovery_codes",
  "two_factor_reset_requests",
  // Wrong sign-in tries and used one-time proofs (lib/signInLimits.ts)
  "sign_in_limits",
  // Staff sign-ins (lib/sessions/): visitors' rows still in use stay (visitorAwareDeletes).
  "staff_sessions",
  "staff_confirmations",
  "push_devices",
  // The identity provider's sessions, grants and tokens (they name accounts)
  "oidc_access_tokens",
  "oidc_authorization_codes",
  "oidc_backchannel_auth_requests",
  "oidc_client_credentials",
  "oidc_device_codes",
  "oidc_grants",
  "oidc_interactions",
  "oidc_pushed_authorization_requests",
  "oidc_refresh_tokens",
  "oidc_replay_detection",
  "oidc_sessions",
  // Patients and their charts
  "patients",
  "patient_care_team",
  "care_team_conflicts",
  "patient_drafts",
  "patient_media",
  "patient_consents",
  "patient_intakes",
  "patient_follow_ups",
  "patient_message_notices",
  "notes",
  "note_edits",
  "med_orders",
  "rx_orders",
  "rx_order_items",
  "patient_list_items",
  "patient_encounters",
  "patient_observations",
  "rx_order_access",
  "rx_order_access_attempts",
  // MedGemma's record of suggestions (patient data) and its settings: a demo connects no model.
  "medgemma_suggestions",
  "medgemma_settings",
  // Who opened which chart (and 24-hour looks): visitors' opens go with the reset.
  "chart_access_log",
  "chart_access_grants",
  // Which charts each phone holds (db/schema/chartSync.ts): kept current by triggers, so the
  // seed fills them again. Rows of visitors' copies still in use stay (visitorAwareDeletes).
  "sync_scope",
  "patient_access",
  // The anesthesia record and its switch. The seed writes the switch (on, for every visitor) and
  // one sample case again after every reset; what visitors charted or picked goes, so a pretend
  // case leaves nothing for the next visitor.
  "org_feature_flags",
  // Organization modules (docs/features/org-modules/README.md): the seed writes the demo's
  // switches again (everything on); visitors can't switch them (the policy blocks the route).
  "org_modules",
  "surgical_cases",
  "case_staff",
  "case_events",
  "case_doses",
  "case_fluids",
  "case_readings",
  "case_checklist",
  "case_controlled_drugs",
  "anesthesia_assessments",
  "case_templates",
  "drug_list",
  "la_limit_tables",
  "patient_clearances",
  // Anesthesia round 2 (docs/features/anesthesia/round-2/contract.md): drips, handoffs,
  // requests with their history, each mission's Anesthesia settings, the drugs sheet with its
  // history, and the history of the two lists a lead may change. The seed writes a handoff, one
  // request with its line, and three sample lines of the lists' history; what visitors made
  // goes. Rows of visitors' spaces still in use are set aside and put
  // back (lib/demo/spaces.ts), all but the lists' history, which has no space.
  "case_infusion_steps",
  "case_handoffs",
  "anesthesia_requests",
  "anesthesia_request_events",
  "mission_anesthesia_settings",
  "anesthesia_list_changes",
  "mission_drug_sheet_rows",
  "mission_drug_sheet_changes",
  // The page for local staff (drugs on a mission, phase DR5): the links visitors made and the
  // reports sent through them, with their record of use. The seed writes none; all of them go.
  "mission_drug_reports",
  "mission_drug_report_attempts",
  // My cases (docs/features/my-cases/contract.md): the seed writes its two sample missions'
  // settings, markers, cases, assignments and draft again; what visitors planned goes. Rows of
  // visitors' spaces still in use are set aside and put back (lib/demo/spaces.ts).
  "case_assignments",
  "case_calls",
  "case_list_drafts",
  "case_list_publications",
  "mission_case_settings",
  "mission_roles",
  "mission_local_staff",
  // My cases round 2: room teams and mission membership.
  "case_room_teams",
  "team_members",
  // Patient messaging (Telegram) and intake links
  "telegram_threads",
  "telegram_thread_participants",
  "telegram_messages",
  "telegram_intake_tokens",
  "telegram_link_codes",
  "pending_link_attempts",
  // Staff messages and calls
  "internal_message_threads",
  "internal_message_thread_participants",
  "internal_messages",
  "calls",
  "call_participants",
  "video_call_sessions",
  // Notifications and the staff bot
  "notifications",
  "user_notifications",
  "notification_recipients",
  "notification_deliveries",
  "admin_notifications",
  "staff_bot_settings",
  // iPhone push through the gateway (lib/push/settings.ts): a demo sends no push.
  "push_gateway_settings",
  "staff_bot_links",
  "staff_bot_link_tokens",
  // Missions
  "missions",
  "mission_attachments",
  "mission_requests",
  // The organization: name, colours and legal text (the seed writes the name)
  "organization_profile",
  "legal_documents",
  "legal_document_versions",
  // Data exchange with other systems (OpenEMR plan): links, jobs, the connection, automatic
  // sending, FHIR API clients and command-line keys. A demo blocks every way to fill the
  // outside-facing ones; a visitor's chart changes still leave deletion records.
  "external_identifiers",
  "data_exchange_log",
  "fhir_jobs",
  "imported_practitioners",
  "fhir_connections",
  "fhir_auto_send",
  "fhir_outbox",
  "fhir_deleted_resources",
  "fhir_api_clients",
  "fhir_api_tokens",
  "fhir_api_assertions",
  "fhir_api_usage",
  "cli_keys",
  "cli_tokens",
  "cli_assertions",
  // Server bookkeeping that names accounts
  "admin_setup_checklist",
  "backups",
  "backup_restores",
  // The patient portal (docs/features/patient-portal): settings, per-patient state, sign-ins,
  // bot notices, message routes and the chart change record. A reset empties all of them; with
  // no settings row every patient talks over Telegram, and the seed writes a portal mission's
  // settings again (Phase 10). The chart change record allows the reset's deletes.
  "portal_settings",
  "portal_mission_settings",
  "portal_notice_texts",
  "portal_patient_state",
  "portal_sessions",
  "portal_signin_links",
  "portal_pairings",
  "portal_code_attempts",
  "portal_notices",
  "portal_message_meta",
  "chart_changes",
] as const;

/** One foreign key: rows of `child` point at rows of `parent`. */
export interface ForeignKeyEdge {
  child: string;
  parent: string;
}

/**
 * The order to empty `tables` in so that no DELETE meets a row that still
 * points at it: a table comes before every table it references. A table
 * pointing at itself is fine (one DELETE removes all its rows together).
 * Throws when two tables point at each other, since no order works then.
 */
export function planWipeOrder(
  tables: readonly string[],
  foreignKeys: readonly ForeignKeyEdge[],
): string[] {
  const wanted = new Set(tables);
  // parentsOf.get(t): tables t points at (within the set).
  const parentsOf = new Map<string, Set<string>>();
  // waitingOn.get(t): how many tables still point at t.
  const waitingOn = new Map<string, number>();
  for (const table of wanted) {
    parentsOf.set(table, new Set());
    waitingOn.set(table, 0);
  }
  for (const { child, parent } of foreignKeys) {
    if (child === parent || !wanted.has(child) || !wanted.has(parent)) continue;
    const parents = parentsOf.get(child)!;
    if (parents.has(parent)) continue;
    parents.add(parent);
    waitingOn.set(parent, waitingOn.get(parent)! + 1);
  }

  // Tables nothing points at go first; names sorted so the order is the same
  // on every run.
  const ready = [...wanted].filter((t) => waitingOn.get(t) === 0).sort();
  const order: string[] = [];
  while (ready.length > 0) {
    const table = ready.shift()!;
    order.push(table);
    const freed: string[] = [];
    for (const parent of parentsOf.get(table)!) {
      const left = waitingOn.get(parent)! - 1;
      waitingOn.set(parent, left);
      if (left === 0) freed.push(parent);
    }
    ready.push(...freed.sort());
  }

  if (order.length !== wanted.size) {
    const stuck = [...wanted].filter((t) => !order.includes(t)).sort();
    throw new Error(
      `Demo reset: no order empties these tables, they point at each other: ${stuck.join(", ")}`,
    );
  }
  return order;
}

/** Kept tables that point at a wiped table. Must be empty for a reset to work. */
export function keptTablesPointingAtWiped(
  foreignKeys: readonly ForeignKeyEdge[],
  keep: readonly string[] = KEEP_TABLES,
  wipe: readonly string[] = WIPE_TABLES,
): string[] {
  const kept = new Set(keep);
  const wiped = new Set(wipe);
  return [
    ...new Set(
      foreignKeys
        .filter((fk) => kept.has(fk.child) && wiped.has(fk.parent))
        .map((fk) => `${fk.child} -> ${fk.parent}`),
    ),
  ].sort();
}

/** A visitor who enters after this long with no activity gets fresh data. */
export const ENTRY_IDLE_MS = 30 * 60_000;
/** Signed-in requests record activity at most this often. */
export const ACTIVITY_TOUCH_MS = 60_000;

/**
 * Seeded dates are relative to the moment of seeding ("admitted two days
 * ago"), so untouched data still goes stale. After this long a reset runs even
 * when nobody changed anything. Under a day on purpose: a call scheduled every
 * 24 hours must find last night's reset old enough.
 */
export const STALE_AFTER_MS = 20 * 60 * 60_000;

/** The columns of demo_state the decisions below read. */
export interface DemoStateFacts {
  seedVersion: string;
  lastResetAt: Date | null;
  lastActivityAt: Date | null;
  /** When a request that can change data last passed (null: never). */
  lastWriteAt: Date | null;
  /**
   * Visitors' own accounts that are due to go: left, or unused for a day
   * (lib/demo/visitors.ts). Missing means none.
   */
  expiredVisitors?: number;
}

/**
 * Why a reset runs:
 * - seed_version  the seed in the code differs from the one in the database
 * - written       visitors changed something since the last reset
 * - stale         nothing changed, but the seeded dates are a day old
 * - visitors      visitors' own accounts are due to go (left, or unused for a day)
 */
export type ResetReason = "seed_version" | "written" | "stale" | "visitors";

/** Has a request that can change data passed since the last reset? */
export function writtenSinceReset(state: DemoStateFacts): boolean {
  if (state.lastWriteAt === null) return false;
  return state.lastResetAt === null || state.lastWriteAt.getTime() > state.lastResetAt.getTime();
}

/**
 * Is there anything for a reset to do? Null means the data is the seed and
 * fresh enough: the reset is skipped.
 *
 * A reset that changes nothing is not free. With phones syncing from this
 * database, every reset is replayed to them as some hundreds of row changes,
 * and a newly installed phone downloads all of them. So a reset runs only for
 * one of the three reasons above.
 */
export function resetReason(
  state: DemoStateFacts,
  currentSeedVersion: string,
  now: Date = new Date(),
): ResetReason | null {
  if (state.seedVersion !== currentSeedVersion) return "seed_version";
  if (writtenSinceReset(state)) return "written";
  if ((state.expiredVisitors ?? 0) > 0) return "visitors";
  const resetAt = state.lastResetAt?.getTime() ?? null;
  if (resetAt === null || now.getTime() - resetAt > STALE_AFTER_MS) return "stale";
  return null;
}

/**
 * Should the data be reset before this visitor enters?
 *
 * - The seed in the code differs from the seed in the database: yes, always
 *   (a deploy changed the demo data).
 * - Nobody has done anything for 30 minutes, and there is something to undo
 *   (resetReason above): yes, unless a reset already ran in the last 30
 *   minutes. So entering can cause at most one reset per 30 minutes, however
 *   often it is called, and none at all after a visitor who only looked.
 */
export function entryResetReason(
  state: DemoStateFacts,
  currentSeedVersion: string,
  now: Date = new Date(),
): ResetReason | null {
  const reason = resetReason(state, currentSeedVersion, now);
  if (reason === null || reason === "seed_version") return reason;
  const quietSince = state.lastActivityAt?.getTime() ?? null;
  const idle = quietSince === null || now.getTime() - quietSince > ENTRY_IDLE_MS;
  if (!idle) return null;
  const resetAt = state.lastResetAt?.getTime() ?? null;
  const resetRecently = resetAt !== null && now.getTime() - resetAt < ENTRY_IDLE_MS;
  return resetRecently ? null : reason;
}

/**
 * Requests that may change data without being a GET: the ones that set
 * demo_state.last_write_at when the demo lets them through (proxy.ts).
 *
 * Decided on the method and the address alone, before the route runs, so it
 * errs on the side of "written": a POST that only reads, or one its route then
 * refuses, still counts, and costs one reset that was not needed. The other
 * way round (a change that goes unnoticed) would leave one visitor's data for
 * the next, so nothing that can write is left out. The two prefixes below are
 * signing in and the demo's own routes: entering must not count as a change,
 * or every visit would.
 */
const NEVER_A_WRITE = ["/api/auth/", "/api/demo/"] as const;

/**
 * Lookups that happen to use POST and that the screens send while someone
 * only looks around (the patient dashboard asks for unread counts on every
 * load). Without this list every visit would count as a change. Each route
 * here only reads; resetPlan.test.ts fails when one gains a write.
 */
export const POSTS_THAT_ONLY_READ: readonly string[] = [
  "/api/telegram/unread-messages/batch",
  "/api/user-settings/get-by-specialty",
  "/api/doctors/available-specialties",
];

/**
 * A person's own settings: PATCH /api/user-settings/{id}, which the route lets through for the
 * caller's own id only (their user_settings row, and countries and languages on their own users
 * row). The What's new page sends one each time it shows new lines (whats-new-in-the-apps.md
 * W6), so marking it would make reading the page force a reset. A reset would undo nothing of
 * it either: a visitor's own accounts and settings are kept while the visitor is active and go
 * with the visitor's copy otherwise (visitorAwareDeletes in lib/demo/visitors.ts); a seeded
 * account signed in by password gets its row back at the nightly reset. resetPlan.test.ts
 * fails when the route stops refusing another person's id.
 */
const OWN_SETTINGS_WRITE = /^\/api\/user-settings\/[^/]+$/;

export function countsAsDemoWrite(method: string, pathname: string): boolean {
  const verb = method.toUpperCase();
  if (verb === "GET" || verb === "HEAD" || verb === "OPTIONS") return false;
  if (!pathname.startsWith("/api/")) return false;
  if (NEVER_A_WRITE.some((prefix) => pathname.startsWith(prefix))) return false;
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (verb === "PATCH" && OWN_SETTINGS_WRITE.test(path)) return false;
  return !POSTS_THAT_ONLY_READ.includes(path);
}

/**
 * Is it time to run the "something was written" statement again? Straight
 * away the first time after a reset (`lastMarkMs` null), then at most once a
 * minute: the statement changes the row only once per reset, the repeat is
 * for a second server process that never saw the reset.
 */
export function writeMarkDue(lastMarkMs: number | null, nowMs: number): boolean {
  return lastMarkMs === null || nowMs - lastMarkMs >= ACTIVITY_TOUCH_MS;
}

/**
 * Is it time to write "someone is active" again? `lastTouchMs` is when this
 * process last wrote it (null: never).
 */
export function activityTouchDue(lastTouchMs: number | null, nowMs: number): boolean {
  return lastTouchMs === null || nowMs - lastTouchMs >= ACTIVITY_TOUCH_MS;
}

/** "2026-12-15": the day (UTC) the daily entry count belongs to. */
export function entryDay(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}
