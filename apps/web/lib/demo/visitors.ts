// apps/web/lib/demo/visitors.ts
//
// A demo account of one's own (docs/features/demo-per-visitor.md). On entry a visitor gets a
// copy of the seeded account of the role they picked (amira for "admin", sara for "doctor"),
// found again by the random id their browser or phone keeps. The patients stay shared with
// every other visitor and are reset every night as before; only the account is the visitor's.
//
//   copy        users row (same names, details and rights as the template, its own e-mail),
//               its user_settings and, for the admin, its admins row
//   links       the template's care-team places and notifications, copied for the visitor;
//               made again after every reset, which wipes them with the shared data
//   cleanup     the reset keeps the accounts of visitors who used the demo in the last 24 hours
//               and deletes every other copy (lib/demo/reset.ts); the nightly call runs it
//
// Nothing here runs on a server that isn't a demo: every caller checks isDemo() first.

import { and, desc, eq, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { DemoRole } from "@firstline/shared/demo";
import type { CareTeamMemberJSON } from "@firstline/shared/care-team";
import { db } from "@/db/connection";
import {
  admins,
  demoState,
  demoVisitors,
  patientCareTeam,
  patients,
  userNotifications,
  userSettings,
  users,
} from "@/db/schema";
import { DEMO_ADMIN_KEY, DEMO_DOCTOR_KEY, DEMO_DOMAIN, seedId, type SeedTx } from "./seed";
import type { LastCopyFacts } from "./visitorCheck";
import {
  demoDay,
  newAddressKey,
  visitorEmail,
  visitorIdleCutoff,
  visitorLimitDecision,
  type VisitorLimitDecision,
} from "./visitorRules";

/** Serialises the making of copies, so the limits hold when many visitors enter at once. */
const VISITOR_LOCK_KEY = 4_151_127;

type Tx = SeedTx;
type Db = Tx | typeof db;

const rowsOf = <T>(result: unknown): T[] => (result as { rows: T[] }).rows;

/**
 * The seeded account behind each role offered (DEMO_ROLES in ./info). A role is a word from that
 * list; which account it means is decided here and nowhere in a request.
 */
const ROLE_TEMPLATE: Partial<Record<DemoRole, string>> = {
  admin: DEMO_ADMIN_KEY,
  doctor: DEMO_DOCTOR_KEY,
  // The entry's "Triage" kind copies the same triage account as `admin`; whether the copy has
  // admin rights is the visitor's choice (./session).
  triage: DEMO_ADMIN_KEY,
};

/** The e-mail of the seeded account a role's copies are made from. */
export function templateAccountEmail(role: DemoRole): string | null {
  const key = ROLE_TEMPLATE[role];
  return key ? `${key}@${DEMO_DOMAIN}` : null;
}

/** The fixed id of the seeded account a role's copies are made from. */
export function templateAccountId(role: DemoRole): string | null {
  const key = ROLE_TEMPLATE[role];
  return key ? seedId("users", key) : null;
}

/**
 * Today's key for hashing addresses. Made when the demo day (from 03:00 UTC) has none yet, so
 * a key lasts one day; the old one is overwritten and can't be used again.
 */
export async function addressKey(handle: Db, now: Date): Promise<string> {
  const day = demoDay(now);
  const read = async () =>
    (
      await handle
        .select({ key: demoState.ipKey, day: demoState.ipKeyDay })
        .from(demoState)
        .where(eq(demoState.id, 1))
    )[0];
  const row = await read();
  if (row?.key && row.day === day) return row.key;
  // Two processes may get here together: only one update matches, both read the winner.
  await handle
    .update(demoState)
    .set({ ipKey: newAddressKey(), ipKeyDay: day })
    .where(and(eq(demoState.id, 1), sql`${demoState.ipKeyDay} is distinct from ${day}::date`));
  const after = await read();
  if (!after?.key) throw new Error("demo_state has no row: not a demo");
  return after.key;
}

/** The visitor's copy for this id and role, when it is still there. */
export async function findVisitorCopy(
  keyHash: string,
  role: DemoRole,
): Promise<{ visitorId: string; userId: string } | null> {
  const [row] = await db
    .select({ visitorId: demoVisitors.id, userId: users.id })
    .from(demoVisitors)
    .innerJoin(users, eq(users.demoVisitorId, demoVisitors.id))
    .where(
      and(
        eq(demoVisitors.keyHash, keyHash),
        eq(demoVisitors.role, role),
        isNull(demoVisitors.leftAt),
      ),
    )
    .limit(1);
  return row ?? null;
}

/**
 * The copy this id used last, whatever role it was made for: what "resume" enters and what the
 * visitor check describes. Null when the id finds no copy still in use.
 */
export async function findLastVisitorCopy(
  keyHash: string,
): Promise<{ visitorId: string; userId: string; role: string; lastSeenAt: Date } | null> {
  const [row] = await db
    .select({
      visitorId: demoVisitors.id,
      userId: users.id,
      role: demoVisitors.role,
      lastSeenAt: demoVisitors.lastSeenAt,
    })
    .from(demoVisitors)
    .innerJoin(users, eq(users.demoVisitorId, demoVisitors.id))
    .where(and(eq(demoVisitors.keyHash, keyHash), isNull(demoVisitors.leftAt)))
    .orderBy(desc(demoVisitors.lastSeenAt))
    .limit(1);
  return row ?? null;
}

/** What the visitor check tells about the copy an id used last (./visitorCheck). */
export async function lastCopyFacts(keyHash: string): Promise<LastCopyFacts | null> {
  const last = await findLastVisitorCopy(keyHash);
  if (!last) return null;
  const [account] = await db
    .select({ accountType: users.accountType, specialties: users.doctorSpecialty, adminId: admins.id })
    .from(users)
    .leftJoin(admins, eq(admins.userId, users.id))
    .where(eq(users.id, last.userId))
    .limit(1);
  if (!account) return null;
  return {
    role: last.role,
    accountType: account.accountType,
    specialties: account.specialties ?? [],
    adminRights: !!account.adminId,
    lastSeenAt: last.lastSeenAt,
  };
}

/** What entering sets on a visitor's copy (the `resume: false` half of DemoChoice). */
export interface CopyChoice {
  adminRights: boolean;
  accountType: "Doctor" | "Triage" | null;
  specialty: string | null;
}

/**
 * Give or take the admin rights of a visitor's own copy. Changes nothing for an account that
 * is not a visitor's copy: a seeded account keeps its rights whoever asks. Answers whether the
 * account is a copy.
 */
export async function setCopyAdminRights(handle: Db, userId: string, on: boolean, now: Date): Promise<boolean> {
  const [copy] = await handle
    .select({ firstName: users.firstName, lastName: users.lastName, email: users.email })
    .from(users)
    .where(and(eq(users.id, userId), isNotNull(users.demoVisitorId)))
    .limit(1);
  if (!copy) return false;
  if (on) {
    await handle
      .insert(admins)
      .values({ userId, ...copy, adminStartDate: now, createdAt: now })
      .onConflictDoNothing({ target: admins.userId });
  } else {
    await handle.delete(admins).where(eq(admins.userId, userId));
  }
  return true;
}

/**
 * Set what the visitor chose on their copy found again: admin rights, and for a kind of account
 * its type and one specialty. Writes only what differs, and only on a visitor's copy.
 */
export async function applyChoiceToCopy(userId: string, choice: CopyChoice, now: Date): Promise<void> {
  await db.transaction(async (tx) => {
    const [copy] = await tx
      .select({ accountType: users.accountType, doctorSpecialty: users.doctorSpecialty, adminId: admins.id })
      .from(users)
      .leftJoin(admins, eq(admins.userId, users.id))
      .where(and(eq(users.id, userId), isNotNull(users.demoVisitorId)))
      .limit(1);
    if (!copy) return;
    const changes: Partial<typeof users.$inferInsert> = {};
    if (choice.accountType && copy.accountType !== choice.accountType) {
      changes.accountType = choice.accountType;
    }
    const held = copy.doctorSpecialty ?? [];
    if (choice.specialty && !(held.length === 1 && held[0] === choice.specialty)) {
      changes.doctorSpecialty = [choice.specialty];
    }
    if (Object.keys(changes).length > 0) {
      await tx
        .update(users)
        .set({ ...changes, updatedAt: now })
        .where(and(eq(users.id, userId), isNotNull(users.demoVisitorId)));
    }
    if (!!copy.adminId !== choice.adminRights) {
      await setCopyAdminRights(tx, userId, choice.adminRights, now);
    }
  });
}

/** A copy was used: entering again or a signed-in request (lib/demo/activity.ts). */
export async function markVisitorSeen(visitorId: string, now: Date): Promise<void> {
  await db
    .update(demoVisitors)
    .set({ lastSeenAt: now })
    .where(and(eq(demoVisitors.id, visitorId), isNull(demoVisitors.leftAt)));
}

export type NewCopyResult =
  | { ok: true; visitorId: string; userId: string }
  | Exclude<VisitorLimitDecision, { ok: true }>
  | { ok: false; status: 503; error: string; templateMissing: true };

/**
 * Make a visitor's copy of the role's seeded account, within the limits. `keyHash` null: an
 * older phone that sends no id gets a copy nobody can find again (it is cleaned up like any
 * other). `choice` is what the visitor asked for: the copy has admin rights or not as chosen,
 * whatever the seeded account has, and for a kind of account its type and one specialty.
 * Without a choice the copy is the seeded account's twin, rights included.
 */
export async function makeVisitorCopy(args: {
  role: DemoRole;
  keyHash: string | null;
  ipHash: string;
  now: Date;
  choice?: CopyChoice;
}): Promise<NewCopyResult> {
  const { role, keyHash, ipHash, now, choice } = args;
  const templateId = templateAccountId(role);
  if (!templateId) {
    return { ok: false, status: 503, error: "The demo is not ready.", templateMissing: true };
  }

  return db.transaction(async (tx): Promise<NewCopyResult> => {
    await tx.execute(sql`select pg_advisory_xact_lock(${VISITOR_LOCK_KEY})`);

    // Another request with the same id may have made the copy while this one waited.
    if (keyHash) {
      const [existing] = await tx
        .select({ visitorId: demoVisitors.id, userId: users.id })
        .from(demoVisitors)
        .innerJoin(users, eq(users.demoVisitorId, demoVisitors.id))
        .where(
          and(eq(demoVisitors.keyHash, keyHash), eq(demoVisitors.role, role), isNull(demoVisitors.leftAt)),
        )
        .limit(1);
      if (existing) return { ok: true, ...existing };
    }

    const hourAgo = new Date(now.getTime() - 3_600_000);
    const [counts] = rowsOf<{ from_address: number; live: number }>(
      await tx.execute(sql`
        select
          (select count(*)::int from demo_visitors
            where ip_hash = ${ipHash} and created_at > ${hourAgo}) as from_address,
          (select count(*)::int from demo_visitors
            where left_at is null and last_seen_at > ${visitorIdleCutoff(now)}) as live
      `),
    );
    const decision = visitorLimitDecision({
      newFromAddress: counts?.from_address ?? 0,
      live: counts?.live ?? 0,
    });
    if (!decision.ok) return decision;

    const [template] = await tx.select().from(users).where(eq(users.id, templateId)).limit(1);
    if (!template || !template.authorized) {
      return { ok: false, status: 503, error: "The demo is not ready.", templateMissing: true };
    }

    // An existing copy for the same id that was left keeps its row until the cleanup; a key
    // is unique per role only among copies still in use (the index ignores null keys).
    const [visitor] = await tx
      .insert(demoVisitors)
      .values({ role, keyHash, ipHash, createdAt: now, lastSeenAt: now })
      .returning({ id: demoVisitors.id });

    const userId = randomUUID();
    const email = visitorEmail(role, visitor.id);
    await tx.insert(users).values({
      ...template,
      ...(choice?.accountType ? { accountType: choice.accountType } : {}),
      ...(choice?.specialty ? { doctorSpecialty: [choice.specialty] } : {}),
      id: userId,
      email,
      demoVisitorId: visitor.id,
      tokenVersion: 0,
      webSessionVersion: 0,
      lastLogin: now,
      updatedAt: now,
    });

    const [settings] = await tx
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, templateId))
      .limit(1);
    await tx.insert(userSettings).values(
      settings
        ? { ...settings, id: randomUUID(), userId, createdAt: now, updatedAt: now }
        : { userId },
    );

    const [adminRow] = await tx.select().from(admins).where(eq(admins.userId, templateId)).limit(1);
    if (adminRow && (choice?.adminRights ?? true)) {
      await tx.insert(admins).values({
        ...adminRow,
        id: randomUUID(),
        userId,
        email,
        createdAt: now,
      });
    } else if (choice?.adminRights) {
      // The seeded account has none: the visitor asked for them on their own copy.
      await setCopyAdminRights(tx, userId, true, now);
    }

    await linkVisitorCopies(tx, [{ userId, templateId }]);
    return { ok: true, visitorId: visitor.id, userId };
  });
}

/**
 * Give each copy the template's places in the shared data: its care-team memberships (never as
 * the lead, so a patient never gets a second lead surgeon) and its notifications with their
 * read state. Run when a copy is made and again after every reset, which wipes these rows with
 * the rest of the shared data.
 */
export async function linkVisitorCopies(
  tx: Tx,
  pairs: ReadonlyArray<{ userId: string; templateId: string }>,
): Promise<void> {
  const touchedPatients = new Set<string>();
  const byTemplate = new Map<string, string[]>();
  for (const { userId, templateId } of pairs) {
    byTemplate.set(templateId, [...(byTemplate.get(templateId) ?? []), userId]);
  }

  for (const [templateId, copies] of byTemplate) {
    const places = await tx
      .select()
      .from(patientCareTeam)
      .where(and(eq(patientCareTeam.userId, templateId), isNull(patientCareTeam.removedAt)));
    const notes = await tx
      .select()
      .from(userNotifications)
      .where(eq(userNotifications.userId, templateId));
    for (const userId of copies) {
      if (places.length > 0) {
        await tx.insert(patientCareTeam).values(
          places.map((p) => ({
            patientId: p.patientId,
            userId,
            role: p.role,
            isLead: false,
            assignedAt: p.assignedAt,
            assignedBy: p.assignedBy,
          })),
        );
        for (const p of places) touchedPatients.add(p.patientId);
      }
      if (notes.length > 0) {
        await tx.insert(userNotifications).values(
          notes.map((n) => ({
            userId,
            notificationId: n.notificationId,
            read: n.read,
            readAt: n.readAt,
            dismissed: n.dismissed,
            dismissedAt: n.dismissedAt,
            createdAt: n.createdAt,
          })),
        );
      }
    }
  }

  for (const patientId of touchedPatients) await copyCareTeamToPatient(tx, patientId);
}

/**
 * The patient row's copy of its care team (what the chart screens read), rebuilt from
 * patient_care_team as lib/server/syncCareTeamToPatient.ts does, inside the caller's
 * transaction. Other visitors' accounts in it are left out when shown
 * (isOtherDemoVisitor in @firstline/shared/demo).
 */
async function copyCareTeamToPatient(tx: Tx, patientId: string): Promise<void> {
  const members = await tx
    .select({
      userId: patientCareTeam.userId,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
      role: patientCareTeam.role,
      isLead: patientCareTeam.isLead,
    })
    .from(patientCareTeam)
    .innerJoin(users, eq(patientCareTeam.userId, users.id))
    .where(and(eq(patientCareTeam.patientId, patientId), isNull(patientCareTeam.removedAt)));
  const careTeam: CareTeamMemberJSON[] = members.map((m) => ({
    userId: m.userId,
    firstName: m.firstName || "",
    lastName: m.lastName || "",
    email: m.email || "",
    role: m.role,
    isLead: m.isLead,
  }));
  await tx.update(patients).set({ careTeam }).where(eq(patients.id, patientId));
}

/** SQL for "copies still in use at `now`": not left, used within the last day. */
function liveVisitorIds(now: Date): SQL {
  return sql`select id from demo_visitors where left_at is null and last_seen_at > ${visitorIdleCutoff(now)}`;
}

/**
 * How the reset empties the tables that hold visitors' accounts: every row except those of
 * copies still in use. Every other wiped table is emptied completely (resetPlan.ts).
 */
export function visitorAwareDeletes(now: Date): Record<string, SQL> {
  const live = liveVisitorIds(now);
  const liveUsers = sql`select id from users where demo_visitor_id in (${live})`;
  return {
    demo_visitors: sql`delete from demo_visitors where id not in (${live})`,
    users: sql`delete from users where demo_visitor_id is null or demo_visitor_id not in (${live})`,
    admins: sql`delete from admins where user_id not in (${liveUsers})`,
    user_settings: sql`delete from user_settings where user_id not in (${liveUsers})`,
    // Derived from the rows above by triggers (db/migrations/chart_sync_scope.sql): a kept copy
    // keeps its sync scope; its charts follow the patients the seed writes again.
    sync_scope: sql`delete from sync_scope where user_id not in (${liveUsers})`,
    patient_access: sql`delete from patient_access where user_id not in (${liveUsers})`,
  };
}

/** After a reset seeded again: give the copies still in use their links back. */
export async function relinkLiveVisitors(tx: Tx, now: Date): Promise<number> {
  const rows = rowsOf<{ user_id: string; role: string }>(
    await tx.execute(sql`
      select u.id as user_id, v.role
        from users u join demo_visitors v on v.id = u.demo_visitor_id
       where v.left_at is null and v.last_seen_at > ${visitorIdleCutoff(now)}
    `),
  );
  const pairs = rows.flatMap((r) => {
    const templateId = templateAccountId(r.role as DemoRole);
    return templateId ? [{ userId: r.user_id, templateId }] : [];
  });
  await linkVisitorCopies(tx, pairs);
  return pairs.length;
}

/** Copies the next reset deletes: left, or unused for a day. */
export async function countExpiredVisitors(handle: Db, now: Date): Promise<number> {
  const [row] = rowsOf<{ n: number }>(
    await handle.execute(sql`
      select count(*)::int as n from demo_visitors
       where left_at is not null or last_seen_at <= ${visitorIdleCutoff(now)}
    `),
  );
  return row?.n ?? 0;
}

/**
 * "Leave the demo": the id no longer finds its copies (any role), and their sessions end. The
 * accounts go at the next cleanup. Answers how many copies were let go.
 */
export async function forgetVisitor(keyHash: string, now: Date): Promise<number> {
  return db.transaction(async (tx) => {
    const left = await tx
      .update(demoVisitors)
      .set({ keyHash: null, leftAt: now })
      .where(and(eq(demoVisitors.keyHash, keyHash), isNull(demoVisitors.leftAt)))
      .returning({ id: demoVisitors.id });
    for (const { id } of left) {
      await tx
        .update(users)
        .set({
          tokenVersion: sql`${users.tokenVersion} + 1`,
          webSessionVersion: sql`${users.webSessionVersion} + 1`,
        })
        .where(eq(users.demoVisitorId, id));
    }
    return left.length;
  });
}
