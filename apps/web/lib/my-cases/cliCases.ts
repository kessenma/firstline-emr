// apps/web/lib/my-cases/cliCases.ts
//
// The command line's My cases routes (app/api/cli/cases, package C): the published list
// (and the drafts) for `firstline cases list` and `cases export`, and the import for
// `firstline cases import`. A command-line key belongs to an admin, so each request runs as
// that admin through the same functions as the app's own routes (listCases, getDrafts,
// importList): the same rules decide, the same rows come back. The import adds the clash check
// (importClashes), which the app's import shows in its own way. Round 2: with the drafts, the
// list also answers the days that have a draft and the published room teams, which
// `firstline cases publish` needs to say whom a publish will tell (the publish route itself
// runs the app's publish).

import { and, eq, inArray, isNull } from "drizzle-orm";
import {
  draftChangeCount,
  importClashes,
  planningMode,
  scopeKeyOf,
  type CliCasesResponse,
  type CliImportResponse,
  type ExistingCase,
  type ImportInput,
} from "@firstline/shared/my-cases";
import { db } from "@/db";
import { caseListDrafts, missions, surgicalCases, users } from "@/db/schema";
import type { UserSession } from "@/lib/dal";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { personSpecialtiesExtra } from "@/lib/specialties/read";
import { listCases } from "./cases";
import { getDrafts } from "./drafts";
import { importList } from "./importList";
import { defaultRange } from "./list";
import { getRoomTeams } from "./roomTeams";
import { loadScope } from "./scope";

/**
 * The key's admin as a session, read fresh (the key check already found an approved admin).
 * Null when the account is gone or no longer approved meanwhile.
 */
export async function sessionForKeyAdmin(userId: string): Promise<UserSession | null> {
  const user = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { id: true, email: true, firstName: true, lastName: true, accountType: true, authorized: true, demoSpace: true },
    extras: personSpecialtiesExtra(),
    with: { admin: true },
  });
  if (!user || user.authorized !== true || !user.admin) return null;
  return {
    isAuth: true,
    userId: user.id,
    email: user.email,
    firstName: user.firstName ?? undefined,
    lastName: user.lastName ?? undefined,
    accountType: user.accountType ?? undefined,
    isAdmin: true,
    doctorSpecialty: user.doctorSpecialty ?? undefined,
    demoSpace: user.demoSpace ?? null,
  };
}

export interface CliListQuery {
  missionId: string | null;
  from?: string;
  to?: string;
  draft: boolean;
}

export async function cliCaseList(q: CliListQuery, session: UserSession, server: string): Promise<CliCasesResponse> {
  const list = await listCases({ missionId: q.missionId, from: q.from, to: q.to, mine: false }, session);
  let mission: CliCasesResponse["mission"] = null;
  if (q.missionId) {
    const [m] = await db.select({ id: missions.id, name: missions.name }).from(missions).where(eq(missions.id, q.missionId)).limit(1);
    mission = m ?? null;
  }
  let drafts: CliCasesResponse["drafts"] = null;
  let draftDays: string[] | undefined;
  let roomTeams: CliCasesResponse["roomTeams"];
  const scope = await loadScope(db, q.missionId, session);
  const planning = planningMode(scope.settings, scope.hasPlanner);
  if (q.draft) {
    // The same days the list covers (listCases' own default when none were given).
    const range = defaultRange(list.timeZone);
    const from = q.from ?? range.from;
    const to = q.to ?? (q.from ? q.from : range.to);
    // A list that plans live has no drafts (the drafts routes refuse it): none, not a refusal.
    drafts = planning === "draft" ? (await getDrafts(q.missionId, from, to, session)).drafts : [];
    // Round 2 (`cases publish`): every day of the list with a draft to publish, and the
    // published room teams of the range, so the command can say whom a publish will tell.
    draftDays = planning === "draft" ? await daysWithDrafts(q.missionId, session) : [];
    roomTeams = (await getRoomTeams(q.missionId, from, to, session)).teams;
  }
  const you = { userId: session.userId, name: [session.firstName, session.lastName].filter(Boolean).join(" ") };
  return { server, mission, list, drafts, ...(draftDays ? { draftDays } : {}), ...(roomTeams ? { roomTeams } : {}), you, planning };
}

/** Days (any date) of a list whose draft has at least one change, in the key admin's space. */
async function daysWithDrafts(missionId: string | null, session: UserSession): Promise<string[]> {
  const rows = await db
    .select({ day: caseListDrafts.day, data: caseListDrafts.data })
    .from(caseListDrafts)
    .where(and(eq(caseListDrafts.scopeKey, scopeKeyOf(missionId)), demoSpaceFilter(caseListDrafts.demoSpace, session)))
    .orderBy(caseListDrafts.day);
  return rows.filter((r) => draftChangeCount(r.data) > 0).map((r) => r.day);
}

/** Cases already planned for the import's patients and days, for the clash check. */
async function existingFor(input: ImportInput, patientIds: string[], session: UserSession): Promise<ExistingCase[]> {
  const days = [...new Set(input.rows.map((r) => r.plannedOn))];
  if (!days.length) return [];
  const rows = await db
    .select({
      id: surgicalCases.id,
      patientId: surgicalCases.patientId,
      plannedOn: surgicalCases.plannedOn,
      room: surgicalCases.room,
      listPosition: surgicalCases.listPosition,
      operation: surgicalCases.operation,
      cancelledAt: surgicalCases.cancelledAt,
    })
    .from(surgicalCases)
    .where(
      and(
        input.missionId ? eq(surgicalCases.missionId, input.missionId) : isNull(surgicalCases.missionId),
        inArray(surgicalCases.plannedOn, days),
        demoSpaceFilter(surgicalCases.demoSpace, session),
      ),
    );
  // Cases of these patients on these days in another mission count too.
  const elsewhere = patientIds.length
    ? await db
        .select({
          id: surgicalCases.id,
          patientId: surgicalCases.patientId,
          plannedOn: surgicalCases.plannedOn,
          room: surgicalCases.room,
          listPosition: surgicalCases.listPosition,
          operation: surgicalCases.operation,
          cancelledAt: surgicalCases.cancelledAt,
        })
        .from(surgicalCases)
        .where(and(inArray(surgicalCases.patientId, patientIds), inArray(surgicalCases.plannedOn, days), demoSpaceFilter(surgicalCases.demoSpace, session)))
    : [];
  const byId = new Map<string, ExistingCase>();
  for (const r of [...rows, ...elsewhere]) {
    const sameList = rows.some((x) => x.id === r.id);
    byId.set(r.id, {
      id: r.id,
      patientId: r.patientId,
      plannedOn: r.plannedOn,
      // A case on another list holds no room or place on this one.
      room: sameList ? r.room : null,
      listPosition: sameList ? r.listPosition : null,
      operation: r.operation,
      cancelled: r.cancelledAt !== null,
    });
  }
  return [...byId.values()];
}

/**
 * The import as the app runs it, plus the clashes. The clashes are worked out before the
 * import writes, so an applied import doesn't report its own new cases as clashes.
 */
export async function cliImport(input: ImportInput, session: UserSession): Promise<CliImportResponse> {
  const preview = await importList({ ...input, dryRun: true }, session);
  const existing = await existingFor(input, preview.matched.map((m) => m.patientId), session);
  const clashes = importClashes(input.rows, preview.matched, existing);
  const answer = input.dryRun ? preview : await importList(input, session);
  return { ...answer, clashes };
}
