// lib/anesthesia/requests.ts
// Asking for anesthesia (docs/features/anesthesia/round-2/contract.md, "anesthesia_requests" and
// Routes; plan D14, D26): ask, take, give back, give to a named person, withdraw, close, and the
// one "still not taken" notice. Every move writes one line to the request's history.
//
// Who may do what is decided by pure rules (@firstline/shared/anesthesia leadRights.ts) on
// facts read here on every request (leadStanding.ts). What the rules never do:
//   - An open request opens no chart, for anyone (Kyle, Q71). Taking it puts the taker on the
//     patient's care team, as being put on a case does; the chart then opens by the rule that
//     exists. Nothing here grants chart access any other way.
//   - Giving a request back takes the taker off the care team again ONLY when taking put them
//     there: the request's `held_since` is set to the care-team row's `assigned_at` in the
//     taking transaction, so a current row with that exact time, still an assistant's and not
//     the patient's lead, is the one taking added. A person who was on the team before keeps
//     their row (its time is older), and so does one who was meanwhile put on a case.
//   - A request, or a mission's queue, that the caller may not see is answered like one that
//     does not exist.
//   - Every answer says what the caller may do with each request (`about.moves`), worked out by
//     the same pure rules PATCH decides by. A screen shows a button from that list and decides
//     nothing itself. Beside it: only what a queue line may say of the patient (initials and
//     record number), and whether the caller can open the chart by the rule as it is.
import { and, asc, desc, eq, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import {
  ANESTHESIA_LEAD_MARKER,
  GIVE_TO_TARGET_MESSAGE,
  REQUEST_TOLD_AGAIN_MINUTES,
  allowedRequestMoves,
  decideGiveToOwnRight,
  decideRequestMove,
  isShortCase,
  isToldAgain,
  leadsMission,
  mayTakeRequest,
  type AnesthesiaRequestActionInput,
  type AnesthesiaRequestEventRow,
  type AnesthesiaRequestInput,
  type AnesthesiaRequestResponse,
  type AnesthesiaRequestsResponse,
  type RequestAbout,
  type RequestCandidate,
  type RequestEventKind,
  type RequestStanding,
} from "@firstline/shared/anesthesia";
import { LEAD_ROLES, ORG_SCOPE, callRecipients, initialsOf } from "@firstline/shared/my-cases";
import { isClinician } from "@firstline/shared/user";
import { db } from "@/db";
import {
  anesthesiaRequestEvents,
  anesthesiaRequests,
  caseAssignments,
  caseStaff,
  patientCareTeam,
  patients,
  surgicalCases,
  users,
  type AnesthesiaRequestDb,
} from "@/db/schema";
import { isBetaFeatureEnabled } from "@/lib/betaFeatures";
import type { UserSession } from "@/lib/dal";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { errorSummary } from "@/lib/errorSummary";
import { missionIdsSql } from "@/lib/missions/membership";
import { addCareTeamPlace, afterCareTeamAdds, type CareTeamAdd } from "@/lib/my-cases/careTeam";
import { sessionName } from "@/lib/my-cases/http";
import type { DbOrTx, MissionScope, MyCasesTx } from "@/lib/my-cases/scope";
import { checkChartAccess } from "@/lib/patient/chartAccessDb";
import { lockCareTeamPlace } from "@/lib/server/careTeamPlace";
import { syncCareTeamToPatient } from "@/lib/server/syncCareTeamToPatient";
import { personSpecialtyNames } from "@/lib/specialties/read";
import { removeUserFromPatientTelegramThread } from "@/lib/telegram-thread-sync";
import { mayOpen } from "./http";
import {
  ANESTHESIA_SPECIALTY,
  requestStandingOf,
  scopeOrNull,
  seenMission,
  standingOf,
} from "./leadStanding";
import { round2NoticeText, sendRound2Notice, tellAdminsNobodyWasTold } from "./round2Notices";
import { toRequestEventRow, toRequestRow } from "./round2Rows";
import { AnesthesiaError } from "./service";

const NOT_FOUND = () => new AnesthesiaError("not_found", "Not Found");
const LIST_LIMIT = 200;
/** At most this many people are read for "Give it to". */
const CANDIDATE_LIMIT = 200;
/** The care-team role taking a request gives: an anesthesia provider's, as on a case (MC D8). */
const TAKER_ROLE = "anesthesia_provider" as const;

// ── Reading ────────────────────────────────────────────────────────────────────────────────

/** A request whose mission was deleted keeps its row and its key: it belongs to no list any more. */
const missionGone = (r: Pick<AnesthesiaRequestDb, "missionId" | "scopeKey">) => r.missionId === null && r.scopeKey !== ORG_SCOPE;

async function requestInSpace(handle: DbOrTx, id: string, session: Pick<UserSession, "demoSpace">, lock = false) {
  const query = handle
    .select()
    .from(anesthesiaRequests)
    .where(and(eq(anesthesiaRequests.id, id), demoSpaceFilter(anesthesiaRequests.demoSpace, session)))
    .limit(1);
  const [row] = lock ? await query.for("update") : await query;
  return row ?? null;
}

/** The request's mission as the caller may see it (null: not at all, or the mission is gone). */
async function missionOf(handle: DbOrTx, r: AnesthesiaRequestDb, session: UserSession) {
  return missionGone(r) ? null : seenMission(handle, r.missionId, session);
}

/**
 * May the caller see this request? Whoever may see its mission's queue (the mission's current
 * members and admins), or open its patient's chart. The chart rule is asked through the record's
 * own check, which writes the record of chart access when it lets someone through.
 */
async function maySee(handle: DbOrTx, r: AnesthesiaRequestDb, session: UserSession, request: Request): Promise<boolean> {
  if (await missionOf(handle, r, session)) return true;
  return mayOpen(session, r.patientId, request);
}

async function eventsOf(handle: DbOrTx, requestId: string): Promise<AnesthesiaRequestEventRow[]> {
  const rows = await handle
    .select()
    .from(anesthesiaRequestEvents)
    .where(eq(anesthesiaRequestEvents.requestId, requestId))
    .orderBy(asc(anesthesiaRequestEvents.at), asc(anesthesiaRequestEvents.id));
  return rows.map(toRequestEventRow);
}

/** Someone the rules give nothing: not approved, of another space, or on a list whose mission is gone. */
const OUTSIDER: Omit<RequestStanding, "userId"> = {
  isAdmin: false,
  markers: [],
  isCurrentMember: false,
  missionCompleted: true,
  isClinician: false,
  holdsAnesthesia: false,
};

/**
 * The caller as the request rules see them on a request's list (`scope` null: its mission is
 * gone, and only an admin's standing is left). Read on every call. Whether the caller is an
 * admin is the session's to say, as at every other gate.
 */
async function actorOn(handle: DbOrTx, scope: MissionScope | null, session: UserSession): Promise<RequestStanding> {
  const read = scope
    ? await requestStandingOf(handle, scope, session.userId, session)
    : { ...OUTSIDER, userId: session.userId, isClinician: isClinician(session.accountType) };
  return { ...(read ?? { ...OUTSIDER, userId: session.userId }), isAdmin: session.isAdmin === true };
}

/** The lead markers a person carries on a list, by name: for a label after the name, nothing else. */
function leadsOf(scope: MissionScope | null, userId: string | null): string[] {
  if (!scope || !userId) return [];
  const held = scope.roles.filter((r) => r.userId === userId).map((r) => String(r.role));
  return LEAD_ROLES.filter((role) => held.includes(role));
}

/**
 * What a screen needs beside each request (RequestAbout), for the caller. `chartOpen`: the
 * route has already applied the chart rule to these requests' patient.
 */
async function aboutOf(
  handle: DbOrTx,
  rows: readonly AnesthesiaRequestDb[],
  session: UserSession,
  opts: { chartOpen?: boolean } = {},
): Promise<Record<string, RequestAbout>> {
  const out: Record<string, RequestAbout> = {};
  if (rows.length === 0) return out;
  const patientIds = [...new Set(rows.map((r) => r.patientId))];
  const named = await handle
    .select({ id: patients.id, firstName: patients.firstName, lastName: patients.lastName, mrn: patients.mrn })
    .from(patients)
    .where(inArray(patients.id, patientIds));
  const patientOf = new Map(named.map((p) => [p.id, p]));
  const openPatientIds = [...new Set(rows.filter((r) => r.closedAt === null).map((r) => r.patientId))];
  const planned =
    openPatientIds.length === 0
      ? []
      : await handle
          .select({ patientId: surgicalCases.patientId, missionId: surgicalCases.missionId, plannedOn: surgicalCases.plannedOn, kind: surgicalCases.kind })
          .from(surgicalCases)
          .where(
            and(
              inArray(surgicalCases.patientId, openPatientIds),
              eq(surgicalCases.status, "planned"),
              isNull(surgicalCases.cancelledAt),
              isNotNull(surgicalCases.plannedOn),
            ),
          )
          .orderBy(asc(surgicalCases.plannedOn));
  const lists = new Map<string, { scope: MissionScope | null; actor: RequestStanding }>();
  for (const r of rows) {
    const key = missionGone(r) ? "gone" : r.scopeKey;
    if (!lists.has(key)) {
      const scope = missionGone(r) ? null : await scopeOrNull(handle, r.missionId, session);
      lists.set(key, { scope, actor: await actorOn(handle, scope, session) });
    }
    const { scope, actor } = lists.get(key)!;
    const open = r.closedAt === null;
    const p = patientOf.get(r.patientId);
    // The patient's next planned operation on the request's own list: its members see that list.
    const next = open ? planned.find((c) => c.patientId === r.patientId && c.missionId === r.missionId && !isShortCase(c)) : undefined;
    out[r.id] = {
      moves: allowedRequestMoves(actor, r),
      patientInitials: initialsOf(p?.firstName, p?.lastName),
      recordNumber: p?.mrn == null ? null : String(p.mrn),
      askedByLeads: leadsOf(scope, r.askedById),
      heldByLeads: leadsOf(scope, r.heldById),
      // The chart rule as it is, asked without writing a record of chart access: nothing is opened here.
      canOpenChart: opts.chartOpen === true || (open && (await checkChartAccess(session, r.patientId)).status === "allowed"),
      casePlannedOn: next?.plannedOn ?? null,
      localStaff: scope?.settings.anesthesiaSource === "local_staff",
    };
  }
  return out;
}

/**
 * The people a request can be given to: the approved accounts of the caller's space who could
 * take it, without the one who holds it. Each is read and asked exactly as PATCH reads and asks
 * the named person, so a name offered here is never refused for who they are.
 */
async function candidatesFor(handle: DbOrTx, r: AnesthesiaRequestDb, session: UserSession): Promise<RequestCandidate[]> {
  const scope = missionGone(r) ? null : await scopeOrNull(handle, r.missionId, session);
  if (!scope) return [];
  const all = await handle
    .select({
      id: users.id,
      accountType: users.accountType,
      missions: missionIdsSql(users.id),
      // Table names written out: see the note in leadStanding.ts.
      isAdmin: sql<boolean>`EXISTS (SELECT 1 FROM admins a WHERE a.user_id = users.id)`,
    })
    .from(users)
    .where(and(eq(users.authorized, true), demoSpaceFilter(users.demoSpace, session)));
  const near = all
    .filter((u) => u.id !== r.heldById && isClinician(u.accountType))
    .filter((u) => u.isAdmin === true || scope.missionId === null || (u.missions ?? []).includes(scope.missionId))
    .slice(0, CANDIDATE_LIMIT);
  const out: RequestCandidate[] = [];
  for (const u of near) {
    const standing = await requestStandingOf(handle, scope, u.id, session);
    if (standing && mayTakeRequest(standing)) out.push({ userId: u.id, name: standing.name, leads: leadsOf(scope, u.id) });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name) || a.userId.localeCompare(b.userId));
}

async function answer(
  handle: DbOrTx,
  r: AnesthesiaRequestDb,
  session: UserSession,
  opts: { told?: number; people?: boolean; chartOpen?: boolean } = {},
): Promise<AnesthesiaRequestResponse> {
  const about = (await aboutOf(handle, [r], session, { chartOpen: opts.chartOpen }))[r.id];
  return {
    request: toRequestRow(r),
    events: await eventsOf(handle, r.id),
    about,
    ...(opts.told === undefined ? {} : { told: opts.told }),
    ...(opts.people && about.moves.includes("give_to") ? { giveTo: await candidatesFor(handle, r, session) } : {}),
  };
}

const openFirst = [sql`${anesthesiaRequests.closedAt} IS NULL DESC`, desc(anesthesiaRequests.askedAt), desc(anesthesiaRequests.id)];

/** A mission's queue, open requests first. Null when the caller may not see the mission. */
export async function listMissionRequests(missionId: string | null, session: UserSession): Promise<AnesthesiaRequestsResponse | null> {
  const seen = await seenMission(db, missionId, session);
  if (!seen) return null;
  const rows = await db
    .select()
    .from(anesthesiaRequests)
    .where(and(eq(anesthesiaRequests.scopeKey, seen.scope.scopeKey), demoSpaceFilter(anesthesiaRequests.demoSpace, session)))
    .orderBy(...openFirst)
    .limit(LIST_LIMIT);
  return { requests: rows.map(toRequestRow), about: await aboutOf(db, rows, session) };
}

/**
 * A patient's requests, open one first. The route has applied the chart rule, which is also
 * all that asking needs: `mayAsk` is false only while the patient has an open request.
 */
export async function listPatientRequests(patientId: string, session: UserSession): Promise<AnesthesiaRequestsResponse> {
  const rows = await db
    .select()
    .from(anesthesiaRequests)
    .where(and(eq(anesthesiaRequests.patientId, patientId), demoSpaceFilter(anesthesiaRequests.demoSpace, session)))
    .orderBy(...openFirst)
    .limit(LIST_LIMIT);
  // The list a new request would be on: the patient's mission, or the organization's own.
  const [patient] = await db
    .select({ missionId: patients.missionId })
    .from(patients)
    .where(and(eq(patients.id, patientId), demoSpaceFilter(patients.demoSpace, session)))
    .limit(1);
  const scope = patient ? ((await scopeOrNull(db, patient.missionId ?? null, session)) ?? (await scopeOrNull(db, null, session))) : null;
  return {
    requests: rows.map(toRequestRow),
    about: await aboutOf(db, rows, session, { chartOpen: true }),
    mayAsk: !!scope && !rows.some((r) => r.closedAt === null),
    localStaff: scope?.settings.anesthesiaSource === "local_staff",
  };
}

/**
 * One request with its history. Null: no such request, or one the caller may not see.
 * `people`: also who it can be given to, for a caller who may give it to someone.
 */
export async function getRequest(
  id: string,
  session: UserSession,
  request: Request,
  opts: { people?: boolean } = {},
): Promise<AnesthesiaRequestResponse | null> {
  const r = await requestInSpace(db, id, session);
  if (!r || !(await maySee(db, r, session, request))) return null;
  return answer(db, r, session, { people: opts.people });
}

// ── History and notices ────────────────────────────────────────────────────────────────────

/**
 * One line of a request's history. The history is read in the order of its times, and the table
 * has nothing else to order by: a line is therefore always stored later than the request's last
 * line, by a millisecond when the clock would have made them equal.
 */
async function line(
  tx: DbOrTx,
  requestId: string,
  what: RequestEventKind,
  by: { id: string; name: string } | null,
  to?: { id: string; name: string } | null,
  at: Date = new Date(),
): Promise<void> {
  const given = sql`${at.toISOString()}::timestamptz`;
  await tx.insert(anesthesiaRequestEvents).values({
    requestId,
    what,
    byId: by?.id ?? null,
    byName: by?.name ?? null,
    toId: to?.id ?? null,
    toName: to?.name ?? null,
    at: sql`GREATEST(${given}, COALESCE((SELECT max(e.at) + interval '1 millisecond' FROM anesthesia_request_events e WHERE e.request_id = ${requestId}::uuid), ${given}))`,
  });
}

async function initialsFor(handle: DbOrTx, patientId: string): Promise<string> {
  const [p] = await handle
    .select({ firstName: patients.firstName, lastName: patients.lastName })
    .from(patients)
    .where(eq(patients.id, patientId))
    .limit(1);
  return initialsOf(p?.firstName, p?.lastName);
}

/**
 * Who a "now" request is told to: the people `callRecipients` names for the anesthesia gap
 * among the mission's current members (approved clinicians holding Anesthesia; on the
 * organization's own list, among every approved account), and the mission's anesthesia leads.
 * These are the people who could take it.
 */
async function recipientsOfAsk(handle: DbOrTx, scope: MissionScope, session: Pick<UserSession, "demoSpace">): Promise<string[]> {
  const all = await handle
    .select({ id: users.id, accountType: users.accountType, missions: missionIdsSql(users.id), specialties: personSpecialtyNames("users") })
    .from(users)
    .where(and(eq(users.authorized, true), demoSpaceFilter(users.demoSpace, session)));
  const candidates = all
    .filter((u) => scope.missionId === null || (u.missions ?? []).includes(scope.missionId))
    .map((u) => ({ userId: u.id, isClinician: isClinician(u.accountType), approved: true, specialties: u.specialties ?? [] }));
  const staff = callRecipients(candidates, "anesthesia", [], [], ANESTHESIA_SPECIALTY);
  const leads: string[] = [];
  for (const r of scope.roles) {
    if (r.role !== ANESTHESIA_LEAD_MARKER) continue;
    if (leadsMission(await standingOf(handle, scope, { userId: r.userId, isAdmin: false }))) leads.push(r.userId);
  }
  return [...new Set([...staff, ...leads])];
}

// ── Asking ─────────────────────────────────────────────────────────────────────────────────

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" && error !== null && ((error as { code?: string }).code === "23505" || (error as { cause?: { code?: string } }).cause?.code === "23505");

/** POST /requests. The route has checked the feature and that the caller may write this chart. */
export async function askForAnesthesia(input: AnesthesiaRequestInput, session: UserSession): Promise<AnesthesiaRequestResponse> {
  const me = { id: session.userId, name: sessionName(session) };
  const [patient] = await db
    .select({ id: patients.id, missionId: patients.missionId, firstName: patients.firstName, lastName: patients.lastName, demoSpace: patients.demoSpace })
    .from(patients)
    .where(and(eq(patients.id, input.patientId), demoSpaceFilter(patients.demoSpace, session)))
    .limit(1);
  if (!patient) throw NOT_FOUND();
  // The patient's mission when it was asked. A patient of no mission is on the organization's list.
  const scope = (await scopeOrNull(db, patient.missionId ?? null, session)) ?? (await scopeOrNull(db, null, session));
  if (!scope) throw NOT_FOUND();

  const refuseOpen = async () => {
    const [open] = await db
      .select()
      .from(anesthesiaRequests)
      .where(and(eq(anesthesiaRequests.patientId, input.patientId), isNull(anesthesiaRequests.closedAt)))
      .limit(1);
    return new AnesthesiaError("request_open", "This patient already has an open request for anesthesia.", undefined, open ? { request: toRequestRow(open) } : undefined);
  };

  let made: AnesthesiaRequestDb;
  try {
    made = await db.transaction(async (tx) => {
      const [open] = await tx
        .select({ id: anesthesiaRequests.id })
        .from(anesthesiaRequests)
        .where(and(eq(anesthesiaRequests.patientId, input.patientId), isNull(anesthesiaRequests.closedAt)))
        .limit(1);
      if (open) throw await refuseOpen();
      const now = new Date();
      const [row] = await tx
        .insert(anesthesiaRequests)
        .values({
          patientId: input.patientId,
          missionId: scope.missionId,
          scopeKey: scope.scopeKey,
          reason: input.reason,
          reasonOther: input.reasonOther,
          urgency: input.urgency,
          wantedOn: input.wantedOn,
          askedById: me.id,
          askedByName: me.name,
          askedAt: now,
        })
        .returning();
      await line(tx, row.id, "asked", me, null, now);
      return row;
    });
  } catch (error) {
    // Two people asked at the same moment: the index kept one request, and the other is told so.
    if (isUniqueViolation(error)) throw await refuseOpen();
    throw error;
  }

  // "Now" sends one notice. A mission whose anesthesia is given by local staff sends none.
  let told = 0;
  if (made.urgency === "now" && scope.settings.anesthesiaSource !== "local_staff") {
    const initials = initialsOf(patient.firstName, patient.lastName);
    told = await sendRound2Notice({
      kind: "request_asked",
      to: await recipientsOfAsk(db, scope, session),
      actorId: me.id,
      message: round2NoticeText.requestAsked(me.name, initials, made.reason, made.urgency),
      missionId: scope.missionId,
      space: patient.demoSpace ?? null,
      patientId: made.patientId,
      sourceId: made.id,
    });
    if (told > 0) {
      await db.update(anesthesiaRequests).set({ recipientCount: told, updatedAt: new Date() }).where(eq(anesthesiaRequests.id, made.id));
      await line(db, made.id, "told", null);
    } else {
      // Nobody to tell: the request is saved, the asker reads `told: 0`, and admins get one notice.
      await tellAdminsNobodyWasTold({
        askerId: me.id,
        askerName: me.name,
        initials,
        missionName: scope.missionName,
        missionId: scope.missionId,
        patientId: made.patientId,
        requestId: made.id,
      });
    }
  }
  const [fresh] = await db.select().from(anesthesiaRequests).where(eq(anesthesiaRequests.id, made.id)).limit(1);
  return answer(db, fresh ?? made, session, { told, chartOpen: true });
}

// ── The care-team place taking gives ───────────────────────────────────────────────────────

/** Puts the holder on the patient's care team. Answers the time to keep as `held_since`. */
async function givePlace(tx: MyCasesTx, patientId: string, userId: string, by: string, adds: (CareTeamAdd | null)[]): Promise<Date> {
  const added = await addCareTeamPlace(tx, patientId, userId, TAKER_ROLE, by);
  adds.push(added);
  if (!added) return new Date();
  const [row] = await tx
    .select({ assignedAt: patientCareTeam.assignedAt })
    .from(patientCareTeam)
    .where(and(eq(patientCareTeam.patientId, patientId), eq(patientCareTeam.userId, userId), isNull(patientCareTeam.removedAt)))
    .limit(1);
  // The row's own time: giving back finds the row taking added by this exact value.
  return row?.assignedAt ?? new Date();
}

/**
 * Takes the holder off the care team again when holding the request is what put them there.
 * Answers whether a row was removed.
 */
async function takeBackPlace(tx: MyCasesTx, r: AnesthesiaRequestDb): Promise<boolean> {
  if (!r.heldById || !r.heldSince) return false;
  await lockCareTeamPlace(tx, r.patientId, r.heldById);
  const [row] = await tx
    .select()
    .from(patientCareTeam)
    .where(and(eq(patientCareTeam.patientId, r.patientId), eq(patientCareTeam.userId, r.heldById), isNull(patientCareTeam.removedAt)))
    .limit(1);
  if (!row || row.assignedAt.getTime() !== r.heldSince.getTime()) return false;
  // Changed since (made the lead, given another role): no longer only the place taking gave.
  if (row.isLead || row.role !== "assistant") return false;
  // Put on a case of this patient meanwhile, or the maker or charting person of one: the place
  // is the case's now.
  const [ownCase] = await tx
    .select({ id: surgicalCases.id })
    .from(surgicalCases)
    .where(
      and(
        eq(surgicalCases.patientId, r.patientId),
        or(eq(surgicalCases.createdById, r.heldById), eq(surgicalCases.chartingUserId, r.heldById)),
      ),
    )
    .limit(1);
  if (ownCase) return false;
  const [onCase] = await tx
    .select({ id: caseAssignments.id })
    .from(caseAssignments)
    .where(and(eq(caseAssignments.patientId, r.patientId), eq(caseAssignments.userId, r.heldById), isNull(caseAssignments.removedAt)))
    .limit(1);
  const [onStaff] = await tx
    .select({ id: caseStaff.id })
    .from(caseStaff)
    .where(and(eq(caseStaff.patientId, r.patientId), eq(caseStaff.userId, r.heldById), eq(caseStaff.status, "final")))
    .limit(1);
  if (onCase || onStaff) return false;
  const now = new Date();
  await tx.update(patientCareTeam).set({ removedAt: now, updatedAt: now }).where(eq(patientCareTeam.id, row.id));
  return true;
}

async function afterPlaceRemoved(patientId: string, userId: string): Promise<void> {
  try {
    await syncCareTeamToPatient(patientId);
    await removeUserFromPatientTelegramThread(patientId, userId);
  } catch (error) {
    console.error("[anesthesia][request] care team follow-up failed (non-fatal):", errorSummary(error));
  }
}

// ── Moving a request ───────────────────────────────────────────────────────────────────────

/** PATCH /requests/{id}. The route has checked the feature. */
export async function moveRequest(
  id: string,
  input: AnesthesiaRequestActionInput,
  session: UserSession,
  request: Request,
): Promise<AnesthesiaRequestResponse> {
  const me = { id: session.userId, name: sessionName(session) };
  const adds: (CareTeamAdd | null)[] = [];
  const notices: Parameters<typeof sendRound2Notice>[0][] = [];
  let removedFrom: string | null = null;

  const out = await db.transaction(async (tx) => {
    const r = await requestInSpace(tx, id, session, true);
    if (!r || !(await maySee(tx, r, session, request))) throw NOT_FOUND();
    const scope = missionGone(r) ? null : await scopeOrNull(tx, r.missionId, session);
    // The named person of give_to. On a request whose mission is gone nobody can be named.
    const standingFor = async (userId: string) => (scope ? requestStandingOf(tx, scope, userId, session) : null);
    // The same reading the answers' list of allowed moves is worked out on (aboutOf).
    const actor = await actorOn(tx, scope, session);

    if (r.closedAt) throw new AnesthesiaError("request_closed", "This request is closed.", undefined, { request: toRequestRow(r) });

    const target = input.action === "give_to" && input.toUserId ? await standingFor(input.toUserId) : null;
    if (input.action === "give_to") {
      // The caller's own right first (403), then the named person (400). An account that is
      // unknown, not approved or of another space reads as a person who could not take it.
      const own = decideGiveToOwnRight(actor, r);
      if (!own.allowed) throw new AnesthesiaError("not_allowed", own.message);
      if (!target || !mayTakeRequest(target)) throw new AnesthesiaError("invalid", "Invalid request", [GIVE_TO_TARGET_MESSAGE]);
    } else {
      const decision = decideRequestMove(input.action, actor, r);
      if (!decision.allowed) throw new AnesthesiaError("not_allowed", decision.message);
    }

    const initials = await initialsFor(tx, r.patientId);
    const [patient] = await tx.select({ demoSpace: patients.demoSpace }).from(patients).where(eq(patients.id, r.patientId)).limit(1);
    const notice = (kind: Parameters<typeof sendRound2Notice>[0]["kind"], to: (string | null)[], message: string) =>
      notices.push({ kind, to, actorId: me.id, message, missionId: r.missionId, space: patient?.demoSpace ?? null, patientId: r.patientId, sourceId: r.id });
    const now = new Date();
    const set = (values: Partial<typeof anesthesiaRequests.$inferInsert>) =>
      tx.update(anesthesiaRequests).set({ ...values, updatedAt: now }).where(eq(anesthesiaRequests.id, r.id)).returning();

    switch (input.action) {
      case "take": {
        if (r.heldById === me.id) return r;
        if (r.heldById) {
          throw new AnesthesiaError("already_taken", `${r.heldByName ?? "Someone else"} already took this request.`, undefined, { request: toRequestRow(r) });
        }
        const since = await givePlace(tx, r.patientId, me.id, me.id, adds);
        const [row] = await set({ heldById: me.id, heldByName: me.name, heldSince: since });
        await line(tx, r.id, "taken", me, null, now);
        notice("request_taken", [r.askedById], round2NoticeText.requestTaken(me.name, initials));
        return row;
      }
      case "give_back": {
        if (await takeBackPlace(tx, r)) removedFrom = r.heldById;
        const [row] = await set({ heldById: null, heldByName: null, heldSince: null });
        await line(tx, r.id, "given_back", me, null, now);
        notice("request_given_back", [r.askedById], round2NoticeText.requestGivenBack(me.name, initials));
        return row;
      }
      case "give_to": {
        const to = { id: input.toUserId!, name: (target as RequestStanding & { name?: string }).name ?? "Someone" };
        if (r.heldById === to.id) return r;
        if (r.heldById && (await takeBackPlace(tx, r))) removedFrom = r.heldById;
        const since = await givePlace(tx, r.patientId, to.id, me.id, adds);
        const [row] = await set({ heldById: to.id, heldByName: to.name, heldSince: since });
        await line(tx, r.id, "given_to", me, to, now);
        notice("request_given_to", [to.id], round2NoticeText.requestGivenTo(me.name, initials, r.reason, r.urgency));
        if (r.askedById !== to.id) notice("request_taken", [r.askedById], round2NoticeText.requestGivenToAsker(me.name, to.name, initials));
        return row;
      }
      case "withdraw": {
        const [row] = await set({ closedAt: now, closedById: me.id, closedByName: me.name, closeReason: "withdrawn" });
        await line(tx, r.id, "withdrawn", me, null, now);
        // The taker is told and stays on the care team until they leave it.
        notice("request_withdrawn", [r.heldById, r.askedById], round2NoticeText.requestWithdrawn(me.name, initials));
        return row;
      }
      case "close": {
        const [row] = await set({ closedAt: now, closedById: me.id, closedByName: me.name, closeReason: "done" });
        await line(tx, r.id, "closed", me, null, now);
        notice("request_closed", [r.askedById], round2NoticeText.requestClosed(me.name, initials));
        return row;
      }
    }
  });

  await afterCareTeamAdds(adds);
  if (removedFrom) await afterPlaceRemoved(out.patientId, removedFrom);
  for (const n of notices) await sendRound2Notice(n);
  return answer(db, out, session);
}

// ── A case closed it, and "still not taken" ────────────────────────────────────────────────

/**
 * A new case closes its patient's open request in the database (the trigger
 * anesthesia_request_closed_by_case), which writes neither a history line nor a notice. This
 * writes the line and tells the asker, once per request. `caseId`: only the requests that case
 * closed (the record's own route calls it right after making a case); without it, every request
 * a case closed that has no line yet (the sweep, for cases made through other routes).
 */
export async function settleRequestsClosedByCase(caseId?: string): Promise<number> {
  const settled = await db.transaction(async (tx) => {
    // One settler at a time, so two server processes never write the same line twice.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('anesthesia_request_settle'))`);
    const rows = await tx
      .select()
      .from(anesthesiaRequests)
      .where(
        and(
          eq(anesthesiaRequests.closeReason, "case_made"),
          ...(caseId ? [eq(anesthesiaRequests.caseId, caseId)] : []),
          // Table names written out: see the note in leadStanding.ts.
          sql`NOT EXISTS (SELECT 1 FROM anesthesia_request_events e WHERE e.request_id = anesthesia_requests.id AND e.what = 'closed')`,
        ),
      )
      .limit(LIST_LIMIT);
    for (const r of rows) {
      await line(tx, r.id, "closed", r.closedById ? { id: r.closedById, name: r.closedByName ?? "Someone" } : null, null, r.closedAt ?? new Date());
    }
    return rows;
  });
  let sent = 0;
  for (const r of settled) {
    sent += await sendRound2Notice({
      kind: "request_closed",
      to: [r.askedById],
      actorId: r.closedById,
      message: round2NoticeText.requestClosedByCase(await initialsFor(db, r.patientId)),
      missionId: r.missionId,
      space: r.demoSpace ?? null,
      patientId: r.patientId,
      sourceId: r.id,
    });
  }
  return sent;
}

/**
 * A "now" request nobody took after REQUEST_TOLD_AGAIN_MINUTES (a draft) is passed up, once:
 * the mission's anesthesia lead and its planners are told once more, and the asker is told. The
 * row is claimed first (`told_again_at`), so two server processes never tell twice, and it is
 * never told a third time. A mission whose anesthesia is given by local staff sends nothing.
 */
export async function sweepUntakenRequests(now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - REQUEST_TOLD_AGAIN_MINUTES * 60_000);
  const claimed = await db
    .update(anesthesiaRequests)
    .set({ toldAgainAt: now, updatedAt: now })
    .where(
      and(
        eq(anesthesiaRequests.urgency, "now"),
        isNull(anesthesiaRequests.closedAt),
        isNull(anesthesiaRequests.heldById),
        isNull(anesthesiaRequests.toldAgainAt),
        lte(anesthesiaRequests.askedAt, cutoff),
        sql`NOT EXISTS (SELECT 1 FROM mission_case_settings s WHERE s.scope_key = anesthesia_requests.scope_key
          AND s.demo_space IS NOT DISTINCT FROM anesthesia_requests.demo_space AND s.anesthesia_source = 'local_staff')`,
      ),
    )
    .returning();
  let sent = 0;
  for (const r of claimed) {
    try {
      const session = { demoSpace: r.demoSpace ?? null };
      const scope = missionGone(r) ? null : await scopeOrNull(db, r.missionId, session);
      const again: string[] = [];
      for (const role of scope?.roles ?? []) {
        if (again.includes(role.userId)) continue;
        if (isToldAgain(await standingOf(db, scope!, { userId: role.userId, isAdmin: false }))) again.push(role.userId);
      }
      const initials = await initialsFor(db, r.patientId);
      const base = { missionId: r.missionId, space: r.demoSpace ?? null, patientId: r.patientId, sourceId: r.id };
      const told = await sendRound2Notice({
        ...base,
        kind: "request_told_again",
        to: again.filter((id) => id !== r.askedById),
        message: round2NoticeText.requestToldAgain(r.askedByName, initials, r.reason),
      });
      await line(db, r.id, "told_again", null, null, now);
      sent += told;
      sent += await sendRound2Notice({
        ...base,
        kind: "request_passed_up",
        to: [r.askedById],
        message: told > 0 ? round2NoticeText.requestPassedUp(initials) : round2NoticeText.requestStillOpen(initials),
      });
    } catch (error) {
      console.error("[anesthesia][sweep] still-not-taken notice failed:", errorSummary(error));
    }
  }
  return sent;
}

/** One pass of both, for the once-a-minute sweep. Nothing while the Beta feature is off. */
export async function runAnesthesiaRequestSweep(now: Date = new Date()): Promise<number> {
  if (!(await isBetaFeatureEnabled(ANESTHESIA_RECORD_FEATURE))) return 0;
  return (await sweepUntakenRequests(now)) + (await settleRequestsClosedByCase());
}
