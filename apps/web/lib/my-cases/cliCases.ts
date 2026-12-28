// apps/web/lib/my-cases/cliCases.ts
//
// The command line's two My cases routes (app/api/cli/cases, package C): the published list
// (and the drafts) for `firstline cases list` and `cases export`, and the import for
// `firstline cases import`. A command-line key belongs to an admin, so each request runs as
// that admin through the same functions as the app's own routes (listCases, getDrafts,
// importList): the same rules decide, the same rows come back. The import adds the clash check
// (importClashes), which the app's import shows in its own way.

import { and, eq, inArray, isNull } from "drizzle-orm";
import {
  importClashes,
  type CliCasesResponse,
  type CliImportResponse,
  type ExistingCase,
  type ImportInput,
} from "@firstline/shared/my-cases";
import { db } from "@/db";
import { missions, surgicalCases, users } from "@/db/schema";
import type { UserSession } from "@/lib/dal";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { personSpecialtiesExtra } from "@/lib/specialties/read";
import { listCases } from "./cases";
import { getDrafts } from "./drafts";
import { importList } from "./importList";
import { defaultRange } from "./list";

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
  if (q.draft) {
    // The same days the list covers (listCases' own default when none were given).
    const range = defaultRange(list.timeZone);
    const from = q.from ?? range.from;
    const to = q.to ?? (q.from ? q.from : range.to);
    drafts = (await getDrafts(q.missionId, from, to, session)).drafts;
  }
  return { server, mission, list, drafts };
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
