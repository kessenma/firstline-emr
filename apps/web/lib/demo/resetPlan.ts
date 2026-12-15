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
  // People and their sign-in records
  "users",
  "admins",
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
  "visits",
  "med_orders",
  "rx_orders",
  "rx_order_access",
  "rx_order_access_attempts",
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
  // Server bookkeeping that names accounts
  "admin_setup_checklist",
  "backups",
  "backup_restores",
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

/** The columns of demo_state the decisions below read. */
export interface DemoStateFacts {
  seedVersion: string;
  lastResetAt: Date | null;
  lastActivityAt: Date | null;
}

export type ResetReason = "seed_version" | "idle";

/**
 * Should the data be reset before this visitor enters?
 *
 * - The seed in the code differs from the seed in the database: yes, always
 *   (a deploy changed the demo data).
 * - Nobody has done anything for 30 minutes: yes, unless a reset already ran
 *   in the last 30 minutes. So entering can cause at most one reset per 30
 *   minutes, however often it is called.
 */
export function entryResetReason(
  state: DemoStateFacts,
  currentSeedVersion: string,
  now: Date = new Date(),
): ResetReason | null {
  if (state.seedVersion !== currentSeedVersion) return "seed_version";
  const quietSince = state.lastActivityAt?.getTime() ?? null;
  const idle = quietSince === null || now.getTime() - quietSince > ENTRY_IDLE_MS;
  if (!idle) return null;
  const resetAt = state.lastResetAt?.getTime() ?? null;
  const resetRecently = resetAt !== null && now.getTime() - resetAt < ENTRY_IDLE_MS;
  return resetRecently ? null : "idle";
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
