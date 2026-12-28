// lib/my-cases/drafts.ts
// A planner's drafts and Publish (contract: Drafts and Publish; D4, D17). Saving merges field by
// field (mergeDrafts). Publish applies each day's draft in one transaction after a conflict
// check against what changed since the draft's base, writes one publication row per day, removes
// the drafts, and tells each affected person once.
import { randomUUID } from "node:crypto";
import { and, eq, gte, inArray, lte } from "drizzle-orm";
import {
  ANESTHESIA_ROLES,
  applyDraft,
  decide,
  dayLabel,
  draftChangeCount,
  draftTouchedCases,
  mergeDrafts,
  MY_CASES_LIMITS,
  readDraftData,
  type AssignmentRole,
  type DraftData,
  type DraftRow,
  type DraftWriteResponse,
  type PlanAssignment,
  type PlanCase,
  type PublicationRow,
  type PublicationSummary,
  type PublishConflict,
  type PublishInput,
  type PublishResponse,
  type SaveDraftInput,
  type RoomTeamRole,
} from "@firstline/shared/my-cases";
import { db } from "@/db";
import { caseAssignments, caseListDrafts, caseListPublications, patients, surgicalCases, users } from "@/db/schema";
import type { UserSession } from "@/lib/dal";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { MyCasesError, invalid, sessionName } from "./http";
import { actorOf, iso, loadReadableScope, loadScope, loadWritableScope, type DbOrTx, type MissionScope, type MyCasesTx } from "./scope";
import { closeFilledCalls, tellCallers, type FilledCall } from "./filledCalls";
import { addCareTeamPlace, afterCareTeamAdds, type CareTeamAdd } from "./careTeam";
import { initialsOf } from "@firstline/shared/my-cases";
import { sendCaseNotice, noticeText } from "./notices";
import { postDayLists } from "./chat";
import { emptyFill, fillFromTeams, writeSlots } from "./roomTeams";

type DraftDb = typeof caseListDrafts.$inferSelect;

export function draftRow(d: DraftDb): DraftRow {
  return {
    id: d.id,
    missionId: d.missionId,
    day: d.day,
    data: d.data,
    editedById: d.editedById,
    editedByName: d.editedByName,
    editedAt: iso(d.editedAt)!,
    editedOn: d.editedOn,
  };
}

function allowDraft(session: UserSession, scope: MissionScope) {
  const d = decide("edit_draft", actorOf(session, scope), { settings: scope.settings, hasPlanner: scope.hasPlanner });
  if (!d.allowed) throw new MyCasesError(d.code === "use_draft" ? "not_allowed" : d.code, d.reason);
}

const draftWhere = (scope: MissionScope, day: string, session: UserSession) =>
  and(eq(caseListDrafts.scopeKey, scope.scopeKey), eq(caseListDrafts.day, day), demoSpaceFilter(caseListDrafts.demoSpace, session));

export async function getDrafts(missionId: string | null, from: string, to: string, session: UserSession) {
  const scope = await loadReadableScope(db, missionId, session);
  allowDraft(session, scope);
  const rows = await db
    .select()
    .from(caseListDrafts)
    .where(
      and(
        eq(caseListDrafts.scopeKey, scope.scopeKey),
        gte(caseListDrafts.day, from),
        lte(caseListDrafts.day, to),
        demoSpaceFilter(caseListDrafts.demoSpace, session),
      ),
    )
    .orderBy(caseListDrafts.day);
  return { drafts: rows.map(draftRow) };
}

/**
 * An anesthesia lead (not a planner or admin) changes anesthesia only: every change they stamp
 * names an anesthesia role, and no case field, new case or cancel carries their stamp.
 */
async function leadProblems(handle: DbOrTx, data: DraftData, userId: string): Promise<string[]> {
  const out: string[] = [];
  for (const [id, c] of Object.entries(data.cases)) {
    const mine = Object.values(c.stamps).some((s) => s?.by === userId) || c.new?.stamp.by === userId || c.cancel?.stamp.by === userId;
    if (mine) out.push(`case ${id}: the anesthesia lead plans anesthesia only`);
  }
  const mineA = Object.entries(data.assignments).filter(([, a]) => a.stamp.by === userId);
  const needRole = mineA.filter(([, a]) => !a.role).map(([id]) => id);
  const known = needRole.length
    ? await handle.select({ id: caseAssignments.id, role: caseAssignments.role }).from(caseAssignments).where(inArray(caseAssignments.id, needRole))
    : [];
  for (const [id, a] of mineA) {
    const role = (a.role ?? known.find((k) => k.id === id)?.role) as AssignmentRole | undefined;
    if (!role || !ANESTHESIA_ROLES.includes(role)) out.push(`assignment ${id}: the anesthesia lead plans anesthesia only`);
  }
  // Round 2: room team roles other than anesthesia.
  for (const [room, t] of Object.entries(data.roomTeams ?? {})) {
    for (const [role, s] of Object.entries(t.stamps)) {
      if (s?.by === userId && role !== "anesthesia") out.push(`room ${room}: the anesthesia lead plans anesthesia only`);
    }
  }
  return out;
}

/** An approved account in the caller's space (a drafted team slot naming someone gone is skipped). */
async function approvedInSpace(tx: MyCasesTx, userId: string, session: UserSession): Promise<boolean> {
  const [u] = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.authorized, true), demoSpaceFilter(users.demoSpace, session)))
    .limit(1);
  return !!u;
}

export async function saveInTx(tx: MyCasesTx, scope: MissionScope, input: SaveDraftInput, session: UserSession) {
  const read = readDraftData(input.data);
  if (!read.ok) throw invalid(read.details);
  const me = actorOf(session, scope);
  if (me.isAnesthesiaLead && !me.isPlanner && !me.isAdmin) {
    const problems = await leadProblems(tx, read.draft, session.userId);
    if (problems.length) throw invalid(problems);
  }
  const [stored] = await tx.select().from(caseListDrafts).where(draftWhere(scope, input.day, session)).for("update").limit(1);
  const now = new Date();
  const merged = mergeDrafts(stored?.data ?? null, read.draft, input.seenEditedAt ?? null);
  if (input.rebase) merged.baseAt = now.toISOString();
  const values = {
    data: merged,
    editedById: session.userId,
    editedByName: sessionName(session),
    editedAt: now,
    editedOn: input.editedOn,
  };
  const [row] = stored
    ? await tx.update(caseListDrafts).set(values).where(eq(caseListDrafts.id, stored.id)).returning()
    : await tx
        .insert(caseListDrafts)
        .values({ missionId: scope.missionId, scopeKey: scope.scopeKey, day: input.day, demoSpace: scope.space, ...values })
        .returning();
  const alsoEditing =
    stored &&
    stored.editedById !== session.userId &&
    now.getTime() - stored.editedAt.getTime() < MY_CASES_LIMITS.alsoEditingMinutes * 60_000 &&
    stored.editedByName
      ? [stored.editedByName]
      : [];
  return { row: row!, alsoEditing };
}

export async function saveDraft(input: SaveDraftInput, session: UserSession): Promise<DraftWriteResponse> {
  const out = await db.transaction(async (tx) => {
    const scope = await loadWritableScope(tx, input.missionId, session);
    allowDraft(session, scope);
    return saveInTx(tx, scope, input, session);
  });
  return { draft: draftRow(out.row), alsoEditing: out.alsoEditing };
}

export async function discardDraft(missionId: string | null, day: string, session: UserSession) {
  const scope = await loadWritableScope(db, missionId, session);
  allowDraft(session, scope);
  const gone = await db.delete(caseListDrafts).where(draftWhere(scope, day, session)).returning({ id: caseListDrafts.id });
  return { discarded: gone.length > 0 };
}

// ── Publish ────────────────────────────────────────────────────────────────────────────────

interface PersonLines {
  lines: string[];
}

const planOf = (c: typeof surgicalCases.$inferSelect): PlanCase => ({
  id: c.id,
  patientId: c.patientId,
  operation: c.operation,
  hospital: c.hospital,
  plannedOn: c.plannedOn,
  room: c.room,
  listPosition: c.listPosition,
  plannedMinutes: c.plannedMinutes,
  standby: c.standby,
  cancelledAt: iso(c.cancelledAt),
  cancelReason: c.cancelReason,
  status: c.status,
});

const assignmentPlanOf = (a: typeof caseAssignments.$inferSelect): PlanAssignment => ({
  id: a.id,
  caseId: a.caseId,
  userId: a.userId,
  name: a.name,
  localStaffId: a.localStaffId,
  role: a.role,
  state: a.state,
  publishedAt: iso(a.publishedAt),
  removedAt: iso(a.removedAt),
});

export async function publish(input: PublishInput, session: UserSession): Promise<PublishResponse> {
  const name = sessionName(session);
  // Drafts sent with the publish are saved first, on their own: a refused publish keeps them.
  if (input.drafts) {
    for (const [day, data] of Object.entries(input.drafts)) {
      if (!input.days.includes(day)) throw invalid([`drafts names ${day}, which is not in days`]);
      await saveDraft({ missionId: input.missionId, day, data, editedOn: "phone", seenEditedAt: null }, session);
    }
  }
  const adds: (CareTeamAdd | null)[] = [];
  const people = new Map<string, PersonLines>();
  // Open calls the publish filled (its drafted people or the room team): their senders are told.
  const filledCalls: FilledCall[] = [];
  const tell = (userId: string | null, line: string) => {
    if (!userId) return;
    const p = people.get(userId) ?? { lines: [] };
    if (!p.lines.includes(line)) p.lines.push(line);
    people.set(userId, p);
  };
  const out = await db.transaction(async (tx) => {
    const scope = await loadWritableScope(tx, input.missionId, session);
    const d = decide("publish", actorOf(session, scope), { settings: scope.settings, hasPlanner: scope.hasPlanner });
    if (!d.allowed) throw new MyCasesError(d.code === "use_draft" ? "not_allowed" : d.code, d.reason);
    const nowDate = new Date();
    const now = nowDate.toISOString();
    const conflicts: PublishConflict[] = [];
    const publications: PublicationRow[] = [];
    let changes = 0;
    const plans: Array<{ day: string; draft: DraftDb; applied: ReturnType<typeof applyDraft>; liveCases: Map<string, typeof surgicalCases.$inferSelect>; liveAssignments: Map<string, typeof caseAssignments.$inferSelect>; foreign: Set<string> }> = [];

    for (const day of input.days) {
      const [draft] = await tx.select().from(caseListDrafts).where(draftWhere(scope, day, session)).for("update").limit(1);
      if (!draft || draftChangeCount(draft.data) === 0) continue;
      const touched = draftTouchedCases(draft.data);
      const rows = touched.length
        ? await tx
            .select({ c: surgicalCases, space: patients.demoSpace })
            .from(surgicalCases)
            .innerJoin(patients, eq(patients.id, surgicalCases.patientId))
            .where(inArray(surgicalCases.id, touched))
            .for("update", { of: surgicalCases })
        : [];
      // A case of another mission or another space is not this draft's: its changes are skipped.
      const foreign = new Set(
        rows.filter((r) => r.c.missionId !== scope.missionId || (r.space ?? null) !== scope.space).map((r) => r.c.id),
      );
      const liveCases = new Map(rows.filter((r) => !foreign.has(r.c.id)).map((r) => [r.c.id, r.c]));
      const assignmentRows = liveCases.size
        ? await tx.select().from(caseAssignments).where(inArray(caseAssignments.caseId, [...liveCases.keys()]))
        : [];
      const liveAssignments = new Map(assignmentRows.map((a) => [a.id, a]));
      const base = Date.parse(draft.data.baseAt);
      for (const c of liveCases.values()) {
        if (c.planChangedAt && c.planChangedAt.getTime() > base && !input.override?.includes(c.id)) {
          conflicts.push({
            day,
            caseId: c.id,
            changedAt: iso(c.planChangedAt),
            changedByName: c.planChangedByName,
            what: `${c.operation} changed after this draft was started`,
            overridable: true,
          });
        }
      }
      for (const [id, a] of Object.entries(draft.data.assignments)) {
        if (a.op !== "accept") continue;
        const row = liveAssignments.get(id);
        if (row?.removedAt) {
          conflicts.push({
            day,
            caseId: a.caseId,
            changedAt: iso(row.removedAt),
            changedByName: row.removedByName,
            what: `${row.name} withdrew the ask`,
            overridable: false,
          });
        }
      }
      // Draft changes to foreign cases are dropped from the apply (no new case may reuse their ids).
      const own: DraftData = {
        ...draft.data,
        cases: Object.fromEntries(Object.entries(draft.data.cases).filter(([id]) => !foreign.has(id))),
        assignments: Object.fromEntries(Object.entries(draft.data.assignments).filter(([, a]) => !foreign.has(a.caseId))),
      };
      const applied = applyDraft(
        [...liveCases.values()].map(planOf),
        [...liveAssignments.values()].map(assignmentPlanOf),
        own,
        now,
      );
      plans.push({ day, draft, applied, liveCases, liveAssignments, foreign });
    }
    if (conflicts.length) {
      throw new MyCasesError("publish_conflict", "Changes were published meanwhile.", undefined, conflicts);
    }

    for (const { day, draft, applied, liveCases, liveAssignments } of plans) {
      const summary: PublicationSummary = { newCases: 0, moved: 0, cancelled: 0, putOn: 0, takenOff: 0, told: [] };
      const caseInfo = new Map<string, { operation: string; initials: string; plannedOn: string | null; room: string | null }>();
      const patientIds = [...new Set(applied.cases.map((c) => c.patientId))];
      const pats = patientIds.length
        ? await tx
            .select({ id: patients.id, firstName: patients.firstName, lastName: patients.lastName, space: patients.demoSpace })
            .from(patients)
            .where(inArray(patients.id, patientIds))
        : [];
      const okPatient = new Map(pats.filter((p) => (p.space ?? null) === scope.space).map((p) => [p.id, initialsOf(p.firstName, p.lastName)]));
      const madeCases = new Set<string>();
      for (const c of applied.cases) {
        const before = liveCases.get(c.id);
        if (!before) {
          if (!okPatient.has(c.patientId)) continue; // a patient outside the space or gone
          const [clash] = await tx.select({ id: surgicalCases.id }).from(surgicalCases).where(eq(surgicalCases.id, c.id)).limit(1);
          if (clash) continue;
          await tx.insert(surgicalCases).values({
            id: c.id,
            patientId: c.patientId,
            missionId: scope.missionId,
            hospital: c.hospital,
            operation: c.operation,
            status: "planned",
            createdAt: nowDate,
            createdById: session.userId,
            createdByName: name,
            deviceId: "web",
            plannedOn: c.plannedOn ?? day,
            room: c.room,
            listPosition: c.listPosition,
            plannedMinutes: c.plannedMinutes,
            standby: c.standby,
            ...(scope.settings.itinerary === "on_ground" ? { confirmedAt: nowDate, confirmedById: session.userId, confirmedByName: name } : {}),
            ...(c.cancelledAt ? { cancelledAt: nowDate, cancelledById: session.userId, cancelledByName: name, cancelReason: c.cancelReason } : {}),
            planChangedAt: nowDate,
            planChangedByName: name,
          });
          madeCases.add(c.id);
          summary.newCases += 1;
          changes += 1;
        } else {
          const patch: Partial<typeof surgicalCases.$inferInsert> = {};
          let fieldChanges = 0;
          for (const f of ["operation", "hospital", "plannedOn", "room", "listPosition", "plannedMinutes", "standby"] as const) {
            if (c[f] !== before[f]) {
              (patch as Record<string, unknown>)[f] = c[f];
              fieldChanges += 1;
            }
          }
          const cancelledNow = !!c.cancelledAt && !before.cancelledAt;
          if (cancelledNow) Object.assign(patch, { cancelledAt: nowDate, cancelledById: session.userId, cancelledByName: name, cancelReason: c.cancelReason });
          if (Object.keys(patch).length === 0) continue;
          await tx
            .update(surgicalCases)
            .set({ ...patch, planChangedAt: nowDate, planChangedByName: name, updatedAt: nowDate })
            .where(eq(surgicalCases.id, c.id));
          // One per field, one for a cancel (draftChangeCount counts the same way).
          changes += fieldChanges + (cancelledNow ? 1 : 0);
          const moved = c.plannedOn !== before.plannedOn || c.room !== before.room || c.listPosition !== before.listPosition;
          const initials = okPatient.get(c.patientId) ?? "?";
          const onIt = [...liveAssignments.values()].filter((a) => a.caseId === c.id && a.state === "on" && a.publishedAt && !a.removedAt);
          if (cancelledNow) {
            summary.cancelled += 1;
            for (const a of onIt) tell(a.userId, `cancelled ${c.operation} (${initials})`);
          } else if (moved) {
            summary.moved += 1;
            for (const a of onIt) tell(a.userId, `${c.operation} (${initials}) moved to ${c.plannedOn ? dayLabel(c.plannedOn) : "no day"}, ${c.room ?? "no room yet"}`);
          }
        }
        caseInfo.set(c.id, { operation: c.operation, initials: okPatient.get(c.patientId) ?? "?", plannedOn: c.plannedOn, room: c.room });
      }
      const exists = (caseId: string) => liveCases.has(caseId) || madeCases.has(caseId);
      for (const a of applied.assignments) {
        if (!exists(a.caseId)) continue;
        const before = liveAssignments.get(a.id);
        const info = caseInfo.get(a.caseId) ?? (() => {
          const lc = liveCases.get(a.caseId)!;
          return { operation: lc.operation, initials: okPatient.get(lc.patientId) ?? "?", plannedOn: lc.plannedOn, room: lc.room };
        })();
        const patientId = (liveCases.get(a.caseId)?.patientId ?? applied.cases.find((c) => c.id === a.caseId)?.patientId)!;
        if (!before) {
          let userId = a.userId;
          let personName = a.name;
          if (userId) {
            const [u] = await tx
              .select({ firstName: users.firstName, lastName: users.lastName })
              .from(users)
              .where(and(eq(users.id, userId), eq(users.authorized, true), demoSpaceFilter(users.demoSpace, session)))
              .limit(1);
            if (!u) continue;
            personName = [u.firstName, u.lastName].filter(Boolean).join(" ");
          }
          if (!personName) continue;
          await tx.insert(caseAssignments).values({
            id: a.id,
            caseId: a.caseId,
            patientId,
            missionId: scope.missionId,
            scopeKey: scope.scopeKey,
            userId,
            name: personName,
            localStaffId: a.localStaffId,
            role: a.role,
            state: "on",
            via: "planner",
            addedById: session.userId,
            addedByName: name,
            publishedAt: nowDate,
          });
          summary.putOn += 1;
          changes += 1;
          if (userId) {
            adds.push(await addCareTeamPlace(tx, patientId, userId, a.role, session.userId));
            tell(userId, `put on ${info.operation} (${info.initials}), ${dayLabel(info.plannedOn ?? day)}, ${info.room ?? "no room yet"}`);
          }
          userId = null;
        } else if (a.removedAt && !before.removedAt) {
          await tx
            .update(caseAssignments)
            .set({ removedAt: nowDate, removedById: session.userId, removedByName: name, updatedAt: nowDate })
            .where(eq(caseAssignments.id, a.id));
          changes += 1;
          if (before.state === "on" && before.publishedAt) {
            summary.takenOff += 1;
            tell(before.userId, `taken off ${info.operation} (${info.initials})`);
          }
        } else if (a.state === "on" && (before.state !== "on" || !before.publishedAt || a.role !== before.role)) {
          await tx
            .update(caseAssignments)
            .set({ state: "on", publishedAt: before.publishedAt ?? nowDate, role: a.role, updatedAt: nowDate })
            .where(eq(caseAssignments.id, a.id));
          changes += 1;
          if (before.state !== "on" || !before.publishedAt) {
            summary.putOn += 1;
            if (before.userId) {
              adds.push(await addCareTeamPlace(tx, patientId, before.userId, a.role, session.userId));
              tell(before.userId, `put on ${info.operation} (${info.initials}), ${dayLabel(info.plannedOn ?? day)}, ${info.room ?? "no room yet"}`);
            }
          }
        }
      }
      for (const caseId of new Set([...liveCases.keys(), ...madeCases])) filledCalls.push(...(await closeFilledCalls(tx, caseId, session)));
      // Round 2 (Q37): the day's drafted team changes go live, then the day's planned cases
      // take the team for the roles they have empty (one line per person in the notice).
      for (const [room, change] of Object.entries(draft.data.roomTeams ?? {})) {
        const slots: Parameters<typeof writeSlots>[4] = {};
        for (const [role, slot] of Object.entries(change.slots) as [RoomTeamRole, (typeof change.slots)[RoomTeamRole]][]) {
          if (slot === undefined) continue;
          if (slot === null) slots[role] = null;
          else if (slot.userId && !(await approvedInSpace(tx, slot.userId, session))) continue;
          else slots[role] = { userId: slot.userId ?? null, localStaffId: slot.localStaffId ?? null, name: slot.name };
        }
        changes += await writeSlots(tx, scope, day, room, slots, session, nowDate);
      }
      const fill = emptyFill();
      await fillFromTeams(tx, scope, day, null, session, fill, nowDate);
      adds.push(...fill.adds);
      filledCalls.push(...fill.calls);
      summary.putOn += fill.filled;
      for (const [userId, t] of fill.told) {
        tell(userId, `put on the ${t.room} team for ${dayLabel(t.day)}: ${t.n} ${t.n === 1 ? "case" : "cases"}`);
      }
      const [pub] = await tx
        .insert(caseListPublications)
        .values({
          id: randomUUID(),
          missionId: scope.missionId,
          scopeKey: scope.scopeKey,
          day,
          publishedById: session.userId,
          publishedByName: name,
          publishedAt: nowDate,
          summary,
          sentToChat: false,
          demoSpace: scope.space,
        })
        .returning();
      await tx.delete(caseListDrafts).where(eq(caseListDrafts.id, draft.id));
      publications.push({
        id: pub!.id,
        missionId: pub!.missionId,
        day: pub!.day,
        publishedById: pub!.publishedById,
        publishedByName: pub!.publishedByName,
        publishedAt: iso(pub!.publishedAt)!,
        summary: pub!.summary,
        sentToChat: pub!.sentToChat,
      });
    }
    return { scope, publications, changes };
  });

  await afterCareTeamAdds(adds);
  await tellCallers(filledCalls, session);
  people.delete(session.userId);
  let told = 0;
  const days = out.publications.map((p) => p.day);
  for (const [userId, p] of people) {
    told += await sendCaseNotice({
      kind: "published",
      to: [userId],
      actorId: session.userId,
      message: noticeText.published(name, days, p.lines),
      missionId: out.scope.missionId,
      day: days[0] ?? null,
    });
  }
  // The names told, on each publication row (summary.told).
  if (people.size && out.publications.length) {
    const ids = [...people.keys()];
    const named = await db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName }).from(users).where(inArray(users.id, ids));
    const names = named.map((u) => [u.firstName, u.lastName].filter(Boolean).join(" ")).sort();
    for (const p of out.publications) {
      p.summary = { ...p.summary, told: names };
      await db.update(caseListPublications).set({ summary: p.summary }).where(eq(caseListPublications.id, p.id));
    }
  }
  let chat: PublishResponse["chat"] = null;
  if (input.sendToChat && out.publications.length) {
    const posted = await postDayLists(out.scope, days, session);
    if (posted > 0) {
      await db
        .update(caseListPublications)
        .set({ sentToChat: true })
        .where(inArray(caseListPublications.id, out.publications.map((p) => p.id)));
      for (const p of out.publications) p.sentToChat = true;
    }
    chat = { posted };
  }
  return { publications: out.publications, told, changes: out.changes, chat };
}
