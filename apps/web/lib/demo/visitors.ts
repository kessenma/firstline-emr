// apps/web/lib/demo/visitors.ts
//
// A demo of one's own (docs/features/demo-per-visitor.md). On entry a visitor gets a copy of
// the seeded account of the role they picked (amira for "admin", sara for "doctor"), found again
// by the random id their browser or phone keeps, and a space: their own copy of the made-up
// patients and charts (lib/demo/spaces.ts), shared by the visitor's admin and doctor accounts.
//
//   copy        users row (same names, details and rights as the template, its own e-mail),
//               its user_settings and, for the admin, its admins row
//   space       made with the visitor's first account; a later account of the same visitor
//               takes over its template's places in it
//   links       the template's notifications (those about a patient point at the patient's copy);
//               made again after every reset, which wipes them with the shared data
//   samples     one notice of each kind the copy's role gets, pointing at its own records
//               (./sampleNotices.ts); given with the links, and again when the role changes
//   cleanup     the reset keeps the accounts and spaces of visitors who used the demo in the last
//               24 hours and deletes every other copy (lib/demo/reset.ts); the nightly call runs it
//
// Nothing here runs on a server that isn't a demo: every caller checks isDemo() first.

import { and, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { DemoRole, DemoSetup } from "@firstline/shared/demo";
import { db } from "@/db/connection";
import {
  admins,
  demoState,
  demoVisitors,
  notifications,
  patients,
  userNotifications,
  userSettings,
  users,
} from "@/db/schema";
import { DEMO_ADMIN_KEY, DEMO_ANESTHESIA_KEY, DEMO_DOCTOR_KEY, DEMO_DOMAIN, seedId, type SeedTx } from "./seed";
import type { LastCopyFacts } from "./visitorCheck";
import {
  adoptAccountInSpace,
  copyTemplateIntoSpace,
  demoCopyId,
  newSpaceId,
  type AccountSwap,
} from "./spaces";
import {
  demoDay,
  newAddressKey,
  visitorEmail,
  visitorIdleCutoff,
  visitorLimitDecision,
  type VisitorLimitDecision,
} from "./visitorRules";
import { type StoredAccountType } from "@firstline/shared/user";
import { assignPersonSpecialties, type SpecialtyWriter } from "@/lib/specialties/assign";
import { DEMO_SAMPLE_SOURCE, giveSampleNotices } from "./sampleNotices";
import { personSpecialtyNames } from "@/lib/specialties/read";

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
  // The entry's anesthesia clinician: a clinician who holds Anesthesia and leads the Amman
  // mission's anesthesia (./seed). The kind takes no specialty: the copy keeps the template's.
  anesthesia: DEMO_ANESTHESIA_KEY,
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
    .select({ accountType: users.accountType, specialties: personSpecialtyNames(), adminId: admins.id })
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
  accountType: StoredAccountType | null;
  specialty: string | null;
  /** "Surgical missions or telehealth?", when the entry asked it: a telehealth answer offers Medicine names. */
  setup?: DemoSetup;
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
 * The one specialty a visitor chose at the entry, on their own copy. The entry's choices are
 * a closed list of this server's (./info.ts); which names an account may hold is decided, and
 * the list written, by lib/specialties/assign.ts.
 */
async function giveCopyOneSpecialty(
  handle: SpecialtyWriter,
  userId: string,
  specialty: string,
  now: Date,
  setup?: DemoSetup,
): Promise<void> {
  // The fields in use for the entry's answer: a telehealth clinician holds a Medicine name
  // (./info.ts, forSetup), which the server's own fields need not have in use.
  const given = await assignPersonSpecialties(handle, userId, [specialty], now, setup ? { setup } : {});
  if (!given.ok) throw new Error(`The demo entry offers a specialty this server does not take: ${given.message}`);
}

/**
 * Set what the visitor chose on their copy found again: admin rights, and for a kind of account
 * its type and one specialty. Writes only what differs, and only on a visitor's copy.
 */
export async function applyChoiceToCopy(userId: string, choice: CopyChoice, now: Date): Promise<void> {
  await db.transaction(async (tx) => {
    const [copy] = await tx
      .select({
        accountType: users.accountType,
        doctorSpecialty: personSpecialtyNames(),
        adminId: admins.id,
        space: users.demoSpace,
      })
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
      await giveCopyOneSpecialty(tx, userId, choice.specialty, now, choice.setup);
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
    // Another role gets other kinds of notice: its samples follow.
    if (changes.accountType || !!copy.adminId !== choice.adminRights) {
      await giveSampleNotices(tx, userId, copy.space, now);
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
    // The visitor's other account (the other role), if any, already has a space: join it.
    const joined = keyHash ? await spaceOfVisitorKey(tx, keyHash) : null;
    const space = joined ?? newSpaceId();
    await tx.insert(users).values({
      ...template,
      ...(choice?.accountType ? { accountType: choice.accountType } : {}),
      // The entry does not ask what kind of care provider the visitor is: not stated, whatever
      // the seeded account they copy holds.
      providerKindId: null,
      providerKindOther: null,
      trainingStage: null,
      id: userId,
      email,
      demoVisitorId: visitor.id,
      demoSpace: space,
      tokenVersion: 0,
      webSessionVersion: 0,
      lastLogin: now,
      updatedAt: now,
    });
    // The copy holds what its template holds: until the cutover the list travelled inside
    // the row (`...template`); now the template's rows are copied.
    await tx.execute(sql`
      insert into user_specialties (user_id, specialty_id, position)
      select ${userId}::uuid, held.specialty_id, held.position
        from user_specialties held where held.user_id = ${templateId}::uuid
      on conflict do nothing`);
    if (choice?.specialty) await giveCopyOneSpecialty(tx, userId, choice.specialty, now, choice.setup);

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

    const swap: AccountSwap = { templateId, copyId: userId };
    if (joined) await adoptAccountInSpace(tx, space, swap);
    else await copyTemplateIntoSpace(tx, space, [swap]);
    await linkVisitorCopies(tx, [{ userId, templateId, space }]);
    return { ok: true, visitorId: visitor.id, userId };
  });
}

/** The space of a visitor's accounts still in use, found by the visitor id's hash. */
async function spaceOfVisitorKey(tx: Tx, keyHash: string): Promise<string | null> {
  const [row] = await tx
    .select({ space: users.demoSpace })
    .from(users)
    .innerJoin(demoVisitors, eq(users.demoVisitorId, demoVisitors.id))
    .where(
      and(eq(demoVisitors.keyHash, keyHash), isNull(demoVisitors.leftAt), isNotNull(users.demoSpace)),
    )
    .limit(1);
  return row?.space ?? null;
}

/**
 * Give each copy the template's notifications with their read state. A notification about a
 * patient points at that patient's copy in the visitor's space (one copy of the notification per
 * space, shared by the visitor's accounts). Run when a copy is made and again after every reset,
 * which wipes these rows with the rest of the shared data.
 *
 * A notification about a patient the copy's own space does not hold is left out: not copied
 * and not linked. The template can hold one about a patient of another visitor's space (a
 * notice sent to every account of a type before lib/demo/notificationSpace.ts kept them
 * apart, or a row written by hand). It was never this visitor's to read, and the row it would
 * point at does not exist. What decides is whether the patient is there, not how the
 * notification came to be: an entry never fails over a notification.
 *
 * Then each copy gets its own sample notices (./sampleNotices.ts). The template's own samples,
 * should it hold any, are never copied: they fit the template's role, not the copy's.
 */
export async function linkVisitorCopies(
  tx: Tx,
  pairs: ReadonlyArray<{ userId: string; templateId: string; space: string | null }>,
): Promise<void> {
  for (const pair of pairs) {
    await linkTemplateNotifications(tx, pair);
    await giveSampleNotices(tx, pair.userId, pair.space);
  }
}

async function linkTemplateNotifications(
  tx: Tx,
  { userId, templateId, space }: { userId: string; templateId: string; space: string | null },
): Promise<void> {
  const links = await tx
    .select()
    .from(userNotifications)
    .where(eq(userNotifications.userId, templateId));
  if (links.length === 0) return;
  const ids = [...new Set(links.map((l) => l.notificationId))];
  const originals = (await tx.select().from(notifications).where(inArray(notifications.id, ids))).filter(
    (n) => n.sourceId !== DEMO_SAMPLE_SOURCE,
  );
  // The patient each one is about, as this copy sees them: the patient's copy in its space,
  // or for a copy without a space the patient itself, among those without one.
  const patientHere = (patientId: string) => (space ? demoCopyId(space, patientId) : patientId);
  const wanted = [...new Set(originals.flatMap((n) => (n.patientId ? [patientHere(n.patientId)] : [])))];
  const held = new Set(
    wanted.length === 0
      ? []
      : (
          await tx
            .select({ id: patients.id })
            .from(patients)
            .where(and(inArray(patients.id, wanted), space ? eq(patients.demoSpace, space) : isNull(patients.demoSpace)))
        ).map((p) => p.id),
  );
  const target = new Map<string, string>();
  for (const n of originals) {
    if (n.patientId && !held.has(patientHere(n.patientId))) continue;
    if (!space || !n.patientId) {
      target.set(n.id, n.id);
      continue;
    }
    const copyId = demoCopyId(space, n.id);
    const patientCopy = demoCopyId(space, n.patientId);
    await tx
      .insert(notifications)
      .values({
        ...n,
        id: copyId,
        patientId: patientCopy,
        redirectTo: n.redirectTo ? n.redirectTo.split(n.patientId).join(patientCopy) : n.redirectTo,
      })
      .onConflictDoNothing();
    target.set(n.id, copyId);
  }
  const mine = links.filter((l) => target.has(l.notificationId));
  if (mine.length === 0) return;
  await tx.insert(userNotifications).values(
    mine.map((n) => ({
      userId,
      notificationId: target.get(n.notificationId) ?? n.notificationId,
      read: n.read,
      readAt: n.readAt,
      dismissed: n.dismissed,
      dismissedAt: n.dismissedAt,
      createdAt: n.createdAt,
    })),
  );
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
  // The spaces of copies still in use, and the accounts kept: those copies, and the other
  // accounts of their spaces (a telehealth visitor's clinicians, lib/demo/telehealthClinicians.ts).
  const liveSpaces = sql`select demo_space from users where demo_visitor_id in (${live}) and demo_space is not null`;
  const liveUsers = sql`select id from users
    where demo_visitor_id in (${live}) or (demo_visitor_id is null and demo_space in (${liveSpaces}))`;
  return {
    demo_visitors: sql`delete from demo_visitors where id not in (${live})`,
    users: sql`delete from users where id not in (${liveUsers})`,
    admins: sql`delete from admins where user_id not in (${liveUsers})`,
    user_settings: sql`delete from user_settings where user_id not in (${liveUsers})`,
    // What a kept account holds stays with it (the rows are the only place it is written).
    user_specialties: sql`delete from user_specialties where user_id not in (${liveUsers})`,
    // Derived from the rows above by triggers (db/migrations/chart_sync_scope.sql): a kept copy
    // keeps its sync scope; its charts follow the patients the seed writes again.
    sync_scope: sql`delete from sync_scope where user_id not in (${liveUsers})`,
    patient_access: sql`delete from patient_access where user_id not in (${liveUsers})`,
    // A visitor still using their own account stays signed in through the reset.
    staff_sessions: sql`delete from staff_sessions where user_id not in (${liveUsers})`,
    // A kept space keeps its patients, so it keeps the record of which pool cases it drew
    // ("Add demo patients", lib/demo/addPatients.ts): no repeats across a nightly reset.
    demo_pool_draws: sql`delete from demo_pool_draws where space not in (${liveSpaces})`,
  };
}

/** After a reset seeded again: give the copies still in use their links back. */
export async function relinkLiveVisitors(tx: Tx, now: Date): Promise<number> {
  const rows = rowsOf<{ user_id: string; role: string; demo_space: string | null }>(
    await tx.execute(sql`
      select u.id as user_id, v.role, u.demo_space
        from users u join demo_visitors v on v.id = u.demo_visitor_id
       where v.left_at is null and v.last_seen_at > ${visitorIdleCutoff(now)}
    `),
  );
  const pairs = rows.flatMap((r) => {
    const templateId = templateAccountId(r.role as DemoRole);
    return templateId ? [{ userId: r.user_id, templateId, space: r.demo_space }] : [];
  });
  await linkVisitorCopies(tx, pairs);
  return pairs.length;
}

/**
 * Copies still in use that have no space yet (made before spaces existed): one new space per
 * visitor id, holding a copy of the template with each of the visitor's accounts in place of
 * its seeded one. `keyHash` limits it to one visitor. Answers how many spaces were made.
 */
export async function giveSpacesToLiveCopies(
  tx: Tx,
  now: Date,
  keyHash: string | null = null,
): Promise<number> {
  const rows = rowsOf<{ user_id: string; role: string; key_hash: string | null; visitor_id: string }>(
    await tx.execute(sql`
      select u.id as user_id, v.role, v.key_hash, v.id as visitor_id
        from users u join demo_visitors v on v.id = u.demo_visitor_id
       where u.demo_space is null
         and v.left_at is null and v.last_seen_at > ${visitorIdleCutoff(now)}
         ${keyHash ? sql`and v.key_hash = ${keyHash}` : sql``}
       order by v.created_at
    `),
  );
  // Copies sharing a visitor id share a space; a copy without an id has its own.
  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    const group = r.key_hash ?? `copy:${r.visitor_id}`;
    groups.set(group, [...(groups.get(group) ?? []), r]);
  }
  let made = 0;
  for (const [group, members] of groups) {
    const existing = group.startsWith("copy:") ? null : await spaceOfVisitorKey(tx, group);
    const space = existing ?? newSpaceId();
    const swaps: AccountSwap[] = members.flatMap((m) => {
      const templateId = templateAccountId(m.role as DemoRole);
      return templateId ? [{ templateId, copyId: m.user_id }] : [];
    });
    for (const m of members) {
      await tx.update(users).set({ demoSpace: space }).where(eq(users.id, m.user_id));
    }
    if (existing) {
      for (const swap of swaps) await adoptAccountInSpace(tx, space, swap);
    } else {
      await copyTemplateIntoSpace(tx, space, swaps);
      made += 1;
    }
  }
  return made;
}

/**
 * A visitor entering again with an account made before spaces existed: give it one now (the
 * reset does the same for every such account). Under the visitor lock, like making a copy.
 */
export async function ensureVisitorSpace(keyHash: string, now: Date): Promise<void> {
  const [row] = await db
    .select({ id: users.id })
    .from(users)
    .innerJoin(demoVisitors, eq(users.demoVisitorId, demoVisitors.id))
    .where(and(eq(demoVisitors.keyHash, keyHash), isNull(demoVisitors.leftAt), isNull(users.demoSpace)))
    .limit(1);
  if (!row) return;
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${VISITOR_LOCK_KEY})`);
    await giveSpacesToLiveCopies(tx, now, keyHash);
  });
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
