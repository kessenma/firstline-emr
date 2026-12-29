// lib/my-cases/roomTeams.ts
// Room teams (round 2, Q37; contract: Round 2, Room teams). Published teams are rows of
// case_room_teams (one per mission key, day, room and role); a draft's team changes live in the
// day's draft. A case put in a room takes the room's team for the roles it has empty
// (teamFillFor, @firstline/shared/my-cases): on a live team change, on a live case move, and on
// Publish.
import { and, asc, desc, eq, gte, inArray, isNull, lt, lte } from "drizzle-orm";
import {
  applyDraftTeams,
  applyTeamChanges,
  decide,
  emptyDraft,
  MY_CASES_LIMITS,
  ROOM_TEAM_ASSIGNMENT_ROLE,
  ROOM_TEAM_ROLES,
  teamDuplicates,
  teamFillFor,
  teamsFromSlots,
  type DraftData,
  type TeamByRole,
  type RoomTeamSkip,
  type PlanTeamSlot,
  type RoomTeamCopyInput,
  type RoomTeamCopyResponse,
  type RoomTeamInput,
  type RoomTeamMemberInput,
  type RoomTeamRole,
  type RoomTeamsResponse,
  type RoomTeamWriteResponse,
} from "@firstline/shared/my-cases";
import { db } from "@/db";
import { caseAssignments, caseListDrafts, caseRoomTeams, missionLocalStaff, surgicalCases, users } from "@/db/schema";
import type { UserSession } from "@/lib/dal";
import { demoAccountFilter, demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { MyCasesError, invalid, notFound, sessionName } from "./http";
import { actorOf, iso, loadReadableScope, loadScope, loadWritableScope, type DbOrTx, type MissionScope, type MyCasesTx } from "./scope";
import { addCareTeamPlace, afterCareTeamAdds, type CareTeamAdd } from "./careTeam";
import { draftRow, saveInTx } from "./drafts";
import { sendCaseNotice, noticeText } from "./notices";
import { defaultRange, isLive as isLiveRow, staffImages } from "./list";
import { closeFilledCalls, tellCallers, type FilledCall } from "./filledCalls";

type TeamRow = typeof caseRoomTeams.$inferSelect;

const slotOf = (r: TeamRow): PlanTeamSlot => ({
  room: r.room,
  role: r.role,
  userId: r.userId,
  localStaffId: r.localStaffId,
  name: r.name,
});

async function teamRows(handle: DbOrTx, scope: MissionScope, from: string, to: string, session: Pick<UserSession, "demoSpace">) {
  return handle
    .select()
    .from(caseRoomTeams)
    .where(
      and(
        eq(caseRoomTeams.scopeKey, scope.scopeKey),
        gte(caseRoomTeams.day, from),
        lte(caseRoomTeams.day, to),
        demoSpaceFilter(caseRoomTeams.demoSpace, session),
      ),
    )
    .orderBy(asc(caseRoomTeams.day), asc(caseRoomTeams.room), asc(caseRoomTeams.role));
}

/** The published slots of one day (for fills and drafts). */
export async function liveSlots(handle: DbOrTx, scope: MissionScope, day: string, session: Pick<UserSession, "demoSpace">) {
  return (await teamRows(handle, scope, day, day, session)).map(slotOf);
}

async function asTeams(handle: DbOrTx, scope: MissionScope, rows: TeamRow[]) {
  const images = await staffImages(handle, rows.map((r) => r.userId));
  const byDay = new Map<string, TeamRow[]>();
  for (const r of rows) byDay.set(r.day, [...(byDay.get(r.day) ?? []), r]);
  return [...byDay.entries()].flatMap(([day, list]) =>
    teamsFromSlots(
      scope.missionId,
      day,
      list.map((r) => ({
        ...slotOf(r),
        image: r.userId ? (images.get(r.userId) ?? null) : null,
        publishedAt: iso(r.publishedAt),
        publishedByName: r.publishedByName,
      })),
    ),
  );
}

export async function getRoomTeams(missionId: string | null, from: string | undefined, to: string | undefined, session: UserSession): Promise<RoomTeamsResponse> {
  const scope = await loadReadableScope(db, missionId, session);
  const range = defaultRange(scope.settings.timeZone);
  const f = from ?? range.from;
  const t = to ?? (from ? from : range.to);
  if (t < f) throw invalid(["to must not be before from"]);
  const span = (Date.parse(`${t}T00:00:00Z`) - Date.parse(`${f}T00:00:00Z`)) / 86_400_000 + 1;
  if (span > MY_CASES_LIMITS.rangeDaysMax) throw invalid([`at most ${MY_CASES_LIMITS.rangeDaysMax} days`]);
  return { missionId, from: f, to: t, teams: await asTeams(db, scope, await teamRows(db, scope, f, t, session)) };
}

/** A slot input as the person it names: an approved account in the space, local staff, or a name. */
async function resolveMember(
  tx: MyCasesTx,
  scope: MissionScope,
  input: RoomTeamMemberInput,
  session: UserSession,
): Promise<Omit<PlanTeamSlot, "room" | "role">> {
  if (input.userId) {
    const [u] = await tx
      .select({ firstName: users.firstName, lastName: users.lastName })
      .from(users)
      .where(and(eq(users.id, input.userId), eq(users.authorized, true), demoAccountFilter(session)))
      .limit(1);
    if (!u) throw notFound("Account Not Found");
    return { userId: input.userId, localStaffId: null, name: [u.firstName, u.lastName].filter(Boolean).join(" ") };
  }
  if (input.localStaffId) {
    const [s] = await tx
      .select({ name: missionLocalStaff.name })
      .from(missionLocalStaff)
      .where(
        and(
          eq(missionLocalStaff.id, input.localStaffId),
          eq(missionLocalStaff.scopeKey, scope.scopeKey),
          demoSpaceFilter(missionLocalStaff.demoSpace, session),
        ),
      )
      .limit(1);
    if (!s) throw notFound("Local staff Not Found");
    return { userId: null, localStaffId: input.localStaffId, name: input.name ?? s.name };
  }
  return { userId: null, localStaffId: null, name: input.name! };
}

/** Writes published slots of one room-day: a person sets the role, null removes it. */
export async function writeSlots(
  tx: MyCasesTx,
  scope: MissionScope,
  day: string,
  room: string,
  changes: Partial<Record<RoomTeamRole, Omit<PlanTeamSlot, "room" | "role"> | null>>,
  session: UserSession,
  at: Date,
): Promise<number> {
  let n = 0;
  for (const role of ROOM_TEAM_ROLES) {
    if (!(role in changes)) continue;
    const person = changes[role];
    const where = and(
      eq(caseRoomTeams.scopeKey, scope.scopeKey),
      eq(caseRoomTeams.day, day),
      eq(caseRoomTeams.room, room),
      eq(caseRoomTeams.role, role),
      demoSpaceFilter(caseRoomTeams.demoSpace, session),
    );
    const [existing] = await tx.select().from(caseRoomTeams).where(where).for("update").limit(1);
    if (!person) {
      if (existing) {
        await tx.delete(caseRoomTeams).where(eq(caseRoomTeams.id, existing.id));
        n += 1;
      }
      continue;
    }
    const same =
      existing &&
      existing.userId === person.userId &&
      existing.localStaffId === person.localStaffId &&
      existing.name === person.name;
    if (same) continue;
    const values = {
      userId: person.userId,
      localStaffId: person.localStaffId,
      name: person.name,
      publishedAt: at,
      publishedById: session.userId,
      publishedByName: sessionName(session),
      updatedAt: at,
    };
    if (existing) await tx.update(caseRoomTeams).set(values).where(eq(caseRoomTeams.id, existing.id));
    else {
      await tx.insert(caseRoomTeams).values({
        missionId: scope.missionId,
        scopeKey: scope.scopeKey,
        day,
        room,
        role,
        demoSpace: scope.space,
        createdAt: at,
        ...values,
      });
    }
    n += 1;
  }
  // S2d: one person, one role of a room's team on a day. A change that names someone another
  // role of the room already holds is refused (the transaction rolls back). A team that named
  // someone twice before isn't blocked from being put right.
  const after = (await liveSlots(tx, scope, day, session)).filter((s) => s.room === room);
  const dup = teamDuplicates(byRole(after)).find((d) => changes[d.role] || changes[d.heldAs]);
  if (dup) {
    const [named, held] = changes[dup.role] ? [dup.role, dup.heldAs] : [dup.heldAs, dup.role];
    throw new MyCasesError("two_roles", `${dup.name} is already the ${held} of ${room} that day, so not the ${named} too.`);
  }
  return n;
}

/** One room's slots by role. */
export function byRole(slots: readonly PlanTeamSlot[]): TeamByRole {
  const out: TeamByRole = {};
  for (const s of slots) out[s.role] = { userId: s.userId, localStaffId: s.localStaffId, name: s.name };
  return out;
}

export interface TeamFillResult {
  filled: number;
  adds: (CareTeamAdd | null)[];
  /** Per account: the room and how many cases it was put on (for one notice per request). */
  told: Map<string, { room: string; day: string; n: number }>;
  /** Open calls the fill closed (S2d), for telling their senders after the transaction. */
  calls: FilledCall[];
}

export const emptyFill = (): TeamFillResult => ({ filled: 0, adds: [], told: new Map(), calls: [] });

/**
 * Fills the planned, not cancelled cases of the scope's day (one room, or all rooms) from the
 * day's published teams: one assignment per team role a case has nobody in. Adds to `into`.
 */
export async function fillFromTeams(
  tx: MyCasesTx,
  scope: MissionScope,
  day: string,
  room: string | null,
  session: UserSession,
  into: TeamFillResult,
  at = new Date(),
): Promise<void> {
  const slots = (await liveSlots(tx, scope, day, session)).filter((s) => room == null || s.room === room);
  if (slots.length === 0) return;
  const rooms = [...new Set(slots.map((s) => s.room))];
  const cases = await tx
    .select({ id: surgicalCases.id, patientId: surgicalCases.patientId, room: surgicalCases.room })
    .from(surgicalCases)
    .where(
      and(
        scope.missionId ? eq(surgicalCases.missionId, scope.missionId) : isNull(surgicalCases.missionId),
        eq(surgicalCases.plannedOn, day),
        inArray(surgicalCases.room, rooms),
        eq(surgicalCases.status, "planned"),
        isNull(surgicalCases.cancelledAt),
      ),
    )
    .for("update");
  if (cases.length === 0) return;
  const people = await tx.select().from(caseAssignments).where(inArray(caseAssignments.caseId, cases.map((c) => c.id)));
  const name = sessionName(session);
  for (const c of cases) {
    const live = people.filter((a) => a.caseId === c.id && isLiveRow(a));
    const adds = teamFillFor(live, slots.filter((s) => s.room === c.room));
    for (const add of adds) {
      await tx.insert(caseAssignments).values({
        caseId: c.id,
        patientId: c.patientId,
        missionId: scope.missionId,
        scopeKey: scope.scopeKey,
        userId: add.userId,
        name: add.name,
        localStaffId: add.localStaffId,
        role: add.role,
        state: "on",
        via: "planner",
        addedById: session.userId,
        addedByName: name,
        publishedAt: at,
        createdAt: at,
        updatedAt: at,
      });
      into.filled += 1;
      if (add.userId) {
        into.adds.push(await addCareTeamPlace(tx, c.patientId, add.userId, add.role, session.userId));
        const t = into.told.get(add.userId) ?? { room: c.room!, day, n: 0 };
        t.n += 1;
        into.told.set(add.userId, t);
      }
    }
    // S2d: a place the team filled closes its open call, as any fill does.
    if (adds.length > 0) into.calls.push(...(await closeFilledCalls(tx, c.id, session)));
  }
}

/** After the transaction: care-team copies and one notice per person put on. */
export async function afterFill(fill: TeamFillResult, scope: MissionScope, session: UserSession): Promise<void> {
  await afterCareTeamAdds(fill.adds);
  await tellCallers(fill.calls, session);
  const name = sessionName(session);
  for (const [userId, t] of fill.told) {
    await sendCaseNotice({
      kind: "put_on",
      to: [userId],
      actorId: session.userId,
      message: noticeText.putOnTeam(name, t.room, t.day, t.n),
      missionId: scope.missionId,
      day: t.day,
    });
  }
}

/**
 * The roles a write may change and how: live for the roles the caller may set live; else the
 * draft for the roles they plan (planners and admins every role, the anesthesia lead anesthesia);
 * else the first refusal.
 */
function teamRule(session: UserSession, scope: MissionScope, roles: readonly RoomTeamRole[]) {
  const actor = actorOf(session, scope);
  const ds = roles.map((role) => ({
    role,
    d: decide("set_room_team", actor, { settings: scope.settings, hasPlanner: scope.hasPlanner, role: ROOM_TEAM_ASSIGNMENT_ROLE[role] }),
  }));
  const live = ds.filter((x) => x.d.allowed).map((x) => x.role);
  const draft = ds.filter((x) => !x.d.allowed && x.d.code === "use_draft").map((x) => x.role);
  const refusal = ds.find((x) => !x.d.allowed)?.d;
  return { live, draft, refusal: refusal && !refusal.allowed ? refusal : null };
}

export async function putRoomTeam(input: RoomTeamInput, session: UserSession): Promise<RoomTeamWriteResponse> {
  const roles = ROOM_TEAM_ROLES.filter((r) => input[r] !== undefined);
  if (roles.length === 0) throw invalid(["name at least one of surgeon, anesthesia, assistant"]);
  const fill = emptyFill();
  const out = await db.transaction(async (tx) => {
    const scope = await loadWritableScope(tx, input.missionId, session);
    const rule = teamRule(session, scope, roles);
    // Every role named must be settable live (else 409 use_draft or 403, as for assignments).
    if (rule.refusal) throw new MyCasesError(rule.refusal.code, rule.refusal.reason);
    const at = new Date();
    const changes: Partial<Record<RoomTeamRole, Omit<PlanTeamSlot, "room" | "role"> | null>> = {};
    for (const role of roles) {
      const v = input[role];
      changes[role] = v ? await resolveMember(tx, scope, v, session) : null;
    }
    await writeSlots(tx, scope, input.day, input.room, changes, session, at);
    await fillFromTeams(tx, scope, input.day, input.room, session, fill, at);
    const rows = (await teamRows(tx, scope, input.day, input.day, session)).filter((r) => r.room === input.room);
    const [team] = await asTeams(tx, scope, rows);
    return {
      scope,
      team: team ?? {
        missionId: scope.missionId,
        day: input.day,
        room: input.room,
        surgeon: null,
        anesthesia: null,
        assistant: null,
        publishedAt: null,
        publishedByName: null,
      },
    };
  });
  await afterFill(fill, out.scope, session);
  return { team: out.team, filled: fill.filled };
}

export async function copyPreviousTeams(input: RoomTeamCopyInput, session: UserSession): Promise<RoomTeamCopyResponse> {
  const fill = emptyFill();
  const out = await db.transaction(async (tx) => {
    const scope = await loadWritableScope(tx, input.missionId, session);
    const rule = teamRule(session, scope, ROOM_TEAM_ROLES);
    // Live for the roles the caller may set live; else the draft for the roles they plan.
    const draftMode = rule.live.length === 0;
    const roles = draftMode ? rule.draft : rule.live;
    if (roles.length === 0) throw new MyCasesError(rule.refusal!.code, rule.refusal!.reason);
    // The nearest earlier day with a published team.
    const [prev] = await tx
      .select({ day: caseRoomTeams.day })
      .from(caseRoomTeams)
      .where(and(eq(caseRoomTeams.scopeKey, scope.scopeKey), lt(caseRoomTeams.day, input.day), demoSpaceFilter(caseRoomTeams.demoSpace, session)))
      .orderBy(desc(caseRoomTeams.day))
      .limit(1);
    if (!prev) return { scope, via: (draftMode ? "draft" : "live") as "live" | "draft", copiedFrom: null, draft: null, skipped: [] };
    const source = (await liveSlots(tx, scope, prev.day, session)).filter(
      (s) => roles.includes(s.role) && (!input.rooms || input.rooms.includes(s.room)),
    );
    // S2d: each room's copy goes onto the day's team as it stands (live, and in draft mode the
    // draft too), skipping a role whose person already holds another role of that room.
    const [stored] = draftMode
      ? await tx
          .select({ data: caseListDrafts.data })
          .from(caseListDrafts)
          .where(and(eq(caseListDrafts.scopeKey, scope.scopeKey), eq(caseListDrafts.day, input.day), demoSpaceFilter(caseListDrafts.demoSpace, session)))
          .limit(1)
      : [];
    const today = applyDraftTeams(await liveSlots(tx, scope, input.day, session), stored?.data ?? null);
    const byRoom = new Map<string, Partial<Record<RoomTeamRole, Omit<PlanTeamSlot, "room" | "role">>>>();
    for (const s of source) {
      const m = byRoom.get(s.room) ?? {};
      m[s.role] = { userId: s.userId, localStaffId: s.localStaffId, name: s.name };
      byRoom.set(s.room, m);
    }
    const skipped: RoomTeamSkip[] = [];
    for (const [room, changes] of byRoom) {
      const applied = applyTeamChanges(byRole(today.filter((s) => s.room === room)), changes);
      byRoom.set(room, applied.kept as typeof changes);
      skipped.push(...applied.skipped.map((d) => ({ room, ...d })));
    }
    if (draftMode) {
      const now = new Date().toISOString();
      const stamp = { by: session.userId, byName: sessionName(session), at: now };
      const data: DraftData = { ...emptyDraft(now), roomTeams: {} };
      for (const [room, changes] of byRoom) {
        for (const [role, p] of Object.entries(changes) as [RoomTeamRole, Omit<PlanTeamSlot, "room" | "role">][]) {
          const t = (data.roomTeams![room] ??= { slots: {}, stamps: {} });
          t.slots[role] = { userId: p.userId, localStaffId: p.localStaffId, name: p.name };
          t.stamps[role] = stamp;
        }
      }
      const saved = await saveInTx(tx, scope, { missionId: scope.missionId, day: input.day, data, editedOn: "web" }, session);
      return { scope, via: "draft" as const, copiedFrom: prev.day, draft: draftRow(saved.row), skipped };
    }
    const at = new Date();
    for (const [room, changes] of byRoom) await writeSlots(tx, scope, input.day, room, changes, session, at);
    await fillFromTeams(tx, scope, input.day, null, session, fill, at);
    return { scope, via: "live" as const, copiedFrom: prev.day, draft: null, skipped };
  });
  await afterFill(fill, out.scope, session);
  const teams = (await asTeams(db, out.scope, await teamRows(db, out.scope, input.day, input.day, session))).filter(
    (t) => !input.rooms || input.rooms.includes(t.room),
  );
  return { via: out.via, copiedFrom: out.copiedFrom, teams, filled: fill.filled, draft: out.draft, skipped: out.skipped };
}
