// lib/my-cases/importList.ts
// Importing a list from a spreadsheet (D17; contract: Import). Rows are matched to patients the
// server has (record number, else name and date of birth); unmatched rows are listed and
// nothing is made for them. Import never creates patients. A dry run writes nothing; otherwise
// the matched rows go into each day's draft in draft mode, or are planned live.
import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  decide,
  emptyDraft,
  importRowProblems,
  initialsOf,
  matchImportRow,
  type DraftData,
  type ImportCandidate,
  type ImportInput,
  type ImportMatch,
  type ImportResponse,
  type ImportUnmatched,
} from "@firstline/shared/my-cases";
import { isClinician } from "@firstline/shared/user";
import { db } from "@/db";
import { caseAssignments, caseListDrafts, patients, surgicalCases, users } from "@/db/schema";
import type { UserSession } from "@/lib/dal";
import { demoAccountFilter, demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { MyCasesError, sessionName } from "./http";
import { actorOf, loadScope, loadWritableScope, type MissionScope, type MyCasesTx } from "./scope";
import { saveInTx } from "./drafts";
import { addCareTeamPlace, afterCareTeamAdds, type CareTeamAdd } from "./careTeam";
import { afterFill, emptyFill, fillFromTeams, type TeamFillResult } from "./roomTeams";

async function candidatesOf(missionId: string | null, session: UserSession): Promise<(ImportCandidate & { initials: string })[]> {
  const rows = await db
    .select({ id: patients.id, mrn: patients.mrn, firstName: patients.firstName, lastName: patients.lastName, dob: patients.dob })
    .from(patients)
    .where(and(missionId ? eq(patients.missionId, missionId) : isNull(patients.missionId), demoSpaceFilter(patients.demoSpace, session)));
  return rows.map((r) => ({
    id: r.id,
    mrn: r.mrn == null ? null : String(r.mrn),
    firstName: r.firstName,
    lastName: r.lastName,
    dob: r.dob ? r.dob.toISOString().slice(0, 10) : null,
    initials: initialsOf(r.firstName, r.lastName),
  }));
}

interface Planned {
  match: ImportMatch;
  row: ImportInput["rows"][number];
  surgeonName: string | null;
  anesthesia: { name: string; localStaffId: string | null } | null;
}

export async function importList(input: ImportInput, session: UserSession): Promise<ImportResponse> {
  const scope = await loadWritableScope(db, input.missionId, session);
  const d = decide("import", actorOf(session, scope), { settings: scope.settings, hasPlanner: scope.hasPlanner });
  if (!d.allowed) throw new MyCasesError(d.code, d.reason);
  const via = d.via;
  const candidates = await candidatesOf(input.missionId, session);
  const matched: ImportMatch[] = [];
  const unmatched: ImportUnmatched[] = [];
  const planned: Planned[] = [];
  const emails = [...new Set(input.rows.map((r) => (r.surgeonEmail ?? "").trim().toLowerCase()).filter(Boolean))];
  const accounts = emails.length
    ? await db
        .select({ id: users.id, email: users.email, firstName: users.firstName, lastName: users.lastName, accountType: users.accountType })
        .from(users)
        .where(and(eq(users.authorized, true), demoAccountFilter(session), inArray(sql`lower(${users.email})`, emails)))
    : [];
  input.rows.forEach((row, index) => {
    const problems = importRowProblems(row);
    if (problems.length) {
      unmatched.push({ index, reason: "invalid", text: problems.join("; ") });
      return;
    }
    const m = matchImportRow(row, candidates);
    if (!m.ok) {
      unmatched.push({ index, reason: m.reason, text: m.text });
      return;
    }
    const notes: string[] = [];
    let surgeonId: string | null = null;
    let surgeonName: string | null = null;
    const email = (row.surgeonEmail ?? "").trim().toLowerCase();
    if (email) {
      const acc = accounts.find((a) => a.email.toLowerCase() === email && isClinician(a.accountType));
      if (acc) {
        surgeonId = acc.id;
        surgeonName = [acc.firstName, acc.lastName].filter(Boolean).join(" ");
      } else notes.push(`No clinician account for ${email}: planned without the surgeon.`);
    }
    const an = (row.anesthesiaName ?? "").trim();
    const staff = an ? scope.localStaff.find((s) => s.active && s.name.toLowerCase() === an.toLowerCase()) : undefined;
    const match: ImportMatch = {
      index,
      patientId: m.patientId,
      matchedBy: m.matchedBy,
      initials: candidates.find((c) => c.id === m.patientId)!.initials,
      plannedOn: row.plannedOn,
      operation: row.operation.trim(),
      surgeonId,
      notes,
    };
    matched.push(match);
    planned.push({ match, row, surgeonName, anesthesia: an ? { name: staff?.name ?? an, localStaffId: staff?.id ?? null } : null });
  });
  if (input.dryRun || planned.length === 0) return { dryRun: input.dryRun, matched, unmatched, written: 0, via };

  const adds: (CareTeamAdd | null)[] = [];
  const fill = emptyFill();
  await db.transaction(async (tx) => {
    if (via === "draft") await writeDrafts(tx, scope, planned, session);
    else adds.push(...(await writeLive(tx, scope, planned, session, fill)));
  });
  await afterCareTeamAdds(adds);
  await afterFill(fill, scope, session);
  return { dryRun: false, matched, unmatched, written: planned.length, via };
}

/** Writes the cases live, then (as planning one does) fills them from the day's room teams. */
async function writeLive(tx: MyCasesTx, scope: MissionScope, planned: Planned[], session: UserSession, fill: TeamFillResult) {
  const name = sessionName(session);
  const now = new Date();
  const adds: (CareTeamAdd | null)[] = [];
  for (const p of planned) {
    const id = randomUUID();
    await tx.insert(surgicalCases).values({
      id,
      patientId: p.match.patientId,
      missionId: scope.missionId,
      operation: p.match.operation,
      status: "planned",
      createdAt: now,
      createdById: session.userId,
      createdByName: name,
      deviceId: "web",
      plannedOn: p.row.plannedOn,
      room: p.row.room?.trim() || null,
      listPosition: p.row.listPosition ?? null,
      plannedMinutes: p.row.plannedMinutes ?? null,
      standby: p.row.standby === true,
      ...(scope.settings.itinerary === "on_ground" ? { confirmedAt: now, confirmedById: session.userId, confirmedByName: name } : {}),
      planChangedAt: now,
      planChangedByName: name,
    });
    const base = { caseId: id, patientId: p.match.patientId, missionId: scope.missionId, scopeKey: scope.scopeKey, state: "on" as const, via: "planner" as const, addedById: session.userId, addedByName: name, publishedAt: now };
    if (p.match.surgeonId && p.surgeonName) {
      await tx.insert(caseAssignments).values({ ...base, userId: p.match.surgeonId, name: p.surgeonName, role: "surgeon" });
      adds.push(await addCareTeamPlace(tx, p.match.patientId, p.match.surgeonId, "surgeon", session.userId));
    }
    if (p.anesthesia) {
      await tx.insert(caseAssignments).values({ ...base, name: p.anesthesia.name, localStaffId: p.anesthesia.localStaffId, role: "anesthesia_provider" });
    }
  }
  // The contract (room teams): a live import takes the team for the roles a case has empty.
  const rooms = new Map<string, { day: string; room: string }>();
  for (const p of planned) {
    const room = p.row.room?.trim();
    if (room) rooms.set(JSON.stringify([p.row.plannedOn, room]), { day: p.row.plannedOn, room });
  }
  for (const { day, room } of rooms.values()) await fillFromTeams(tx, scope, day, room, session, fill, now);
  return adds;
}

async function writeDrafts(tx: MyCasesTx, scope: MissionScope, planned: Planned[], session: UserSession) {
  const stamp = { by: session.userId, byName: sessionName(session), at: new Date().toISOString() };
  const byDay = new Map<string, Planned[]>();
  for (const p of planned) byDay.set(p.row.plannedOn, [...(byDay.get(p.row.plannedOn) ?? []), p]);
  for (const [day, rows] of byDay) {
    const [stored] = await tx
      .select({ data: caseListDrafts.data })
      .from(caseListDrafts)
      .where(and(eq(caseListDrafts.scopeKey, scope.scopeKey), eq(caseListDrafts.day, day), demoSpaceFilter(caseListDrafts.demoSpace, session)))
      .limit(1);
    const data: DraftData = emptyDraft(stored?.data.baseAt ?? stamp.at);
    for (const p of rows) {
      const caseId = randomUUID();
      const fields = {
        plannedOn: day,
        ...(p.row.room?.trim() ? { room: p.row.room.trim() } : {}),
        ...(p.row.listPosition != null ? { listPosition: p.row.listPosition } : {}),
        ...(p.row.plannedMinutes != null ? { plannedMinutes: p.row.plannedMinutes } : {}),
        ...(p.row.standby ? { standby: true } : {}),
      };
      data.cases[caseId] = {
        new: { patientId: p.match.patientId, operation: p.match.operation, stamp },
        fields,
        stamps: Object.fromEntries(Object.keys(fields).map((f) => [f, stamp])),
      };
      if (p.match.surgeonId && p.surgeonName) {
        data.assignments[randomUUID()] = { op: "add", caseId, userId: p.match.surgeonId, name: p.surgeonName, role: "surgeon", stamp };
      }
      if (p.anesthesia) {
        data.assignments[randomUUID()] = {
          op: "add",
          caseId,
          name: p.anesthesia.name,
          localStaffId: p.anesthesia.localStaffId,
          role: "anesthesia_provider",
          stamp,
        };
      }
    }
    await saveInTx(tx, scope, { missionId: scope.missionId, day, data, editedOn: "web", seenEditedAt: null }, session);
  }
}
