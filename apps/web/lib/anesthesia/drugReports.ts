// Docs: https://docs.firstline.care/clinicians/anesthesia/drugs-on-a-mission/
// apps/web/lib/anesthesia/drugReports.ts
//
// Drugs on a mission, the page for local staff (docs/features/anesthesia/drugs-on-a-mission,
// phase DR5): a link for one named person outside the organization, the check in front of it,
// the report that person sends, and what the people who keep the sheet do with it. The only
// reader and writer of `mission_drug_reports` and `mission_drug_report_attempts`.
//
// Two kinds of caller, and they share nothing:
//
//   signed in   make a link, read the reports, take lines, set a report aside, end a link.
//               Every one of them asks the sheet's ONE rule (`sheetAccess`, drugSheet.ts) and
//               needs its move `keep`. Anyone the sheet answers as "not there" is answered so
//               here; a member who reads the sheet and does not keep it is refused as the
//               sheet's own save refuses them.
//   outside     the person who holds a link. The check is the prescription pages' check
//               (lib/rx-access-policy.ts: the growing waits, the cap, the ceiling per address,
//               the salted digest of the code), imported, with this table's own counters. Every
//               failure before the check passes is ONE answer; only "wait" says more. After the
//               check the browser holds a short-lived proof for that one link.
//
// A report is what someone outside typed. Nothing of it reaches the sheet until a person who
// keeps the sheet takes it, and a taken line goes through the sheet's own save
// (`saveDrugSheetRowIn`): its value takes the place of the sheet's, it is never added to it.
// Nothing here adds, compares or sorts a reported number, and nothing logs a link's id or a code.
import { createHash } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { validateDrugSheetSave, type DrugSheetSaveInput } from "@firstline/shared/anesthesia";
import { db } from "@/db";
import {
  missionDrugReportAttempts,
  missionDrugReports,
  missionDrugSheetRows,
  missions,
  type DrugReportAttemptKind,
  type MissionDrugReportDb,
  type StoredEarlierSend,
  type StoredReport,
} from "@/db/schema";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { ANESTHESIA_RECORD_MODULE, isModuleEnabled } from "@/lib/modules";
import type { DbOrTx, MyCasesTx } from "@/lib/my-cases/scope";
import { getOrgDisplayName } from "@/lib/org/profile";
import { randomHex } from "@/lib/randomCodes";
import {
  RX_ACCESS_POLICY,
  applyFailure,
  applySuccess,
  evaluateAccessGate,
  generateAccessCode,
  generateCodeSalt,
  hashAccessCode,
  hashIp,
  verifyAccessCode,
} from "@/lib/rx-access-policy";
import {
  DRUG_REPORT_DAYS,
  DRUG_REPORT_LIMITS,
  DRUG_REPORT_MESSAGES,
  localReportPageOf,
  plainText,
  readReportSend,
  reportBodyWithinCap,
  type DrugReportEarlierView,
  type DrugReportLinkState,
  type DrugReportTakeResponse,
  type DrugReportView,
  type DrugReportsResponse,
  type LocalReportPage,
  type SheetRowFacts,
} from "./drugReportSend";
import { makeReportProof, readReportProof } from "./drugReportProof";
import { saveDrugSheetRowIn, sheetAccess, type SheetAccess } from "./drugSheet";
import type { Caller } from "./leadStanding";

const DAY_MS = 24 * 60 * 60 * 1000;

// ── The link, its code and the proof ───────────────────────────────────────────────────────

/** A link's id as it is made here: random bytes from the platform's secure source, as hex. */
const LINK_ID = new RegExp(`^[0-9a-f]{${DRUG_REPORT_LIMITS.linkIdBytes * 2}}$`);
const CODE = new RegExp(`^[0-9]{${RX_ACCESS_POLICY.CODE_DIGITS}}$`);

/** What the table keeps of a link's id: its digest. The id is shown once and stored nowhere. */
export function linkHashOf(linkId: string): string {
  return createHash("sha256").update(linkId).digest("hex");
}

/**
 * How a link stands now. Ended: its report was taken, or someone who keeps the sheet ended it.
 * The cap and the date are the check's own (`evaluateAccessGate`).
 */
export function linkStateOf(row: Pick<MissionDrugReportDb, "endedAt" | "state" | "lifetimeFailures" | "expiresAt">, missionCompleted: boolean, now: Date): DrugReportLinkState {
  if (row.endedAt !== null || row.state === "taken" || row.state === "ended") return "ended";
  if (missionCompleted) return "mission_completed";
  const decision = evaluateAccessGate({ lifetimeFailures: row.lifetimeFailures, retryAfter: null, expiresAt: row.expiresAt, now });
  if (!decision.allowed) return decision.reason === "locked" ? "locked" : "expired";
  return "open";
}

interface FoundLink {
  row: MissionDrugReportDb;
  missionName: string | null;
  missionCompleted: boolean;
}

async function findLink(handle: DbOrTx, linkId: string, lock: boolean): Promise<FoundLink | null> {
  if (!LINK_ID.test(linkId)) return null;
  const ofLink = eq(missionDrugReports.linkHash, linkHashOf(linkId));
  const [row] = lock
    ? await handle.select().from(missionDrugReports).where(ofLink).for("update").limit(1)
    : await handle.select().from(missionDrugReports).where(ofLink).limit(1);
  if (!row) return null;
  if (row.missionId === null) return { row, missionName: null, missionCompleted: false };
  const [mission] = await handle.select({ name: missions.name, status: missions.status }).from(missions).where(eq(missions.id, row.missionId)).limit(1);
  if (!mission) return null;
  return { row, missionName: mission.name, missionCompleted: mission.status === "completed" };
}

/** The sheet's rows as the page and the send rule need them, in the sheet's own order: by name, never by a number. */
async function sheetRowsOf(handle: DbOrTx, row: Pick<MissionDrugReportDb, "scopeKey" | "demoSpace">): Promise<SheetRowFacts[]> {
  return handle
    .select({ id: missionDrugSheetRows.id, name: missionDrugSheetRows.name, strength: missionDrugSheetRows.strength, amountUnit: missionDrugSheetRows.amountUnit })
    .from(missionDrugSheetRows)
    .where(and(eq(missionDrugSheetRows.scopeKey, row.scopeKey), demoSpaceFilter(missionDrugSheetRows.demoSpace, { demoSpace: row.demoSpace })))
    .orderBy(asc(sql`lower(${missionDrugSheetRows.name})`), asc(sql`lower(coalesce(${missionDrugSheetRows.strength}, ''))`), asc(missionDrugSheetRows.createdAt));
}

async function pageOf(handle: DbOrTx, found: FoundLink): Promise<LocalReportPage> {
  return localReportPageOf({
    organizationName: await getOrgDisplayName(),
    missionName: found.missionName,
    askedByName: found.row.madeByName,
    rows: await sheetRowsOf(handle, found.row),
  });
}

/** One line of the record of use: what happened and the address as a keyed digest. Never the id, the code or the address. */
async function recordUse(handle: DbOrTx, reportId: string, what: DrugReportAttemptKind, ipHash: string | null, earlier: StoredEarlierSend | null = null): Promise<void> {
  await handle.insert(missionDrugReportAttempts).values({ reportId, what, ipHash, earlier });
}

/** Tries of the code from this address in the last hour, over every link: the check's ceiling per address. */
async function triesInLastHour(ipHash: string | null, now: Date): Promise<number> {
  if (!ipHash) return 0;
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(missionDrugReportAttempts)
    .where(
      and(
        eq(missionDrugReportAttempts.ipHash, ipHash),
        inArray(missionDrugReportAttempts.what, ["opened", "failed"]),
        gte(missionDrugReportAttempts.at, new Date(now.getTime() - 60 * 60 * 1000)),
      ),
    );
  return row?.count ?? 0;
}

// ── Outside sign-in: the check ─────────────────────────────────────────────────────────────

export type ReportUnlock =
  | { ok: true; proof: string; page: LocalReportPage }
  /** The one answer of every failure: a link that is not there, a wrong code, an ended or locked link, the record switched off. */
  | { ok: false; reason: "rejected" }
  /** The one thing a person has to be told: wait, then try again. */
  | { ok: false; reason: "wait"; retryAfterMs: number | null };

const REJECTED = { ok: false, reason: "rejected" } as const;

/**
 * One try of a link's code. A link that is not there does the same comparing work against a
 * stand-in, so it answers like a wrong code. The counters are read and written under a lock on
 * the link's row, so tries sent at once count one after the other.
 */
export async function unlockDrugReport(input: { linkId: string; code: unknown; ip: string | null; now?: Date }): Promise<ReportUnlock> {
  const now = input.now ?? new Date();
  const ipHash = hashIp(input.ip);
  const code = typeof input.code === "string" ? input.code.trim() : "";
  if ((await triesInLastHour(ipHash, now)) >= RX_ACCESS_POLICY.IP_ATTEMPTS_PER_HOUR) return { ok: false, reason: "wait", retryAfterMs: null };

  return db.transaction(async (tx): Promise<ReportUnlock> => {
    const found = await findLink(tx, input.linkId, true);
    if (!found) {
      hashAccessCode(code, "decoy-salt");
      return REJECTED;
    }
    const { row } = found;
    const on = await isModuleEnabled(ANESTHESIA_RECORD_MODULE, { demoSpace: row.demoSpace });
    const state = linkStateOf(row, found.missionCompleted, now);
    if (!on || state !== "open") {
      // A link that no longer works is not tried and not counted: nothing about it is stored.
      hashAccessCode(code, "decoy-salt");
      return REJECTED;
    }
    const decision = evaluateAccessGate({ lifetimeFailures: row.lifetimeFailures, retryAfter: row.retryAfter, expiresAt: row.expiresAt, now });
    if (!decision.allowed) {
      hashAccessCode(code, "decoy-salt");
      return decision.reason === "throttled" ? { ok: false, reason: "wait", retryAfterMs: decision.retryAfterMs } : REJECTED;
    }
    const matched = CODE.test(code) ? verifyAccessCode(code, row.codeHash, row.codeSalt) : (hashAccessCode(code, "decoy-salt"), false);
    if (!matched) {
      const outcome = applyFailure({ consecutiveFailures: row.consecutiveFailures, lifetimeFailures: row.lifetimeFailures, now });
      await tx
        .update(missionDrugReports)
        .set({ consecutiveFailures: outcome.consecutiveFailures, lifetimeFailures: outcome.lifetimeFailures, retryAfter: outcome.retryAfter })
        .where(eq(missionDrugReports.id, row.id));
      await recordUse(tx, row.id, "failed", ipHash);
      return REJECTED;
    }
    const success = applySuccess();
    await tx.update(missionDrugReports).set({ consecutiveFailures: success.consecutiveFailures, retryAfter: success.retryAfter }).where(eq(missionDrugReports.id, row.id));
    await recordUse(tx, row.id, "opened", ipHash);
    return { ok: true, proof: makeReportProof(row.id), page: await pageOf(tx, found) };
  });
}

// ── Outside sign-in: after the check ───────────────────────────────────────────────────────

/**
 * The link a proof is for, or null. The proof must name this very link's report, and the link
 * must still work: a proof is useless for another link and after its own link has ended, run
 * out, been locked, lost its mission to "completed" or lost the record to its switch.
 */
async function provenLink(handle: DbOrTx, linkId: string, proof: string | null | undefined, now: Date, lock: boolean): Promise<FoundLink | null> {
  const reportId = readReportProof(proof);
  const found = await findLink(handle, linkId, lock);
  if (!reportId || !found || found.row.id !== reportId) return null;
  if (!(await isModuleEnabled(ANESTHESIA_RECORD_MODULE, { demoSpace: found.row.demoSpace }))) return null;
  return linkStateOf(found.row, found.missionCompleted, now) === "open" ? found : null;
}

/** The page again for a browser that holds the link's proof (a reload). Null is the one answer. */
export async function openDrugReportPage(input: { linkId: string; proof: string | null | undefined; now?: Date }): Promise<LocalReportPage | null> {
  const found = await provenLink(db, input.linkId, input.proof, input.now ?? new Date(), false);
  return found ? pageOf(db, found) : null;
}

export type ReportSendOutcome =
  | { ok: true }
  /** No proof for this link, or the link no longer works: the one answer. */
  | { ok: false; reason: "rejected" }
  /** The send is outside the rule, or the link has taken its sends. Nothing was stored. */
  | { ok: false; reason: "refused" };

/**
 * A send. Checked whole before anything is stored (drugReportSend.ts); a refused send stores
 * nothing at all. A second send takes the place of the first, and the first is kept in the
 * record of use. Nothing is written to the sheet.
 */
export async function sendDrugReport(input: { linkId: string; proof: string | null | undefined; raw: string; ip: string | null; now?: Date }): Promise<ReportSendOutcome> {
  const now = input.now ?? new Date();
  return db.transaction(async (tx): Promise<ReportSendOutcome> => {
    const found = await provenLink(tx, input.linkId, input.proof, now, true);
    if (!found) return REJECTED;
    const { row } = found;
    if (!reportBodyWithinCap(input.raw) || row.sendCount >= DRUG_REPORT_LIMITS.sends) return { ok: false, reason: "refused" };
    let body: unknown;
    try {
      body = JSON.parse(input.raw);
    } catch {
      return { ok: false, reason: "refused" };
    }
    const read = readReportSend(body, await sheetRowsOf(tx, row));
    if (!read.ok) return { ok: false, reason: "refused" };
    const earlier: StoredEarlierSend | null = row.lines ? { ...row.lines, senderName: row.senderName, senderRole: row.senderRole, sentAt: row.sentAt ? row.sentAt.toISOString() : null } : null;
    await recordUse(tx, row.id, "sent", hashIp(input.ip), earlier);
    await tx
      .update(missionDrugReports)
      .set({
        lines: read.value.report,
        senderName: read.value.senderName,
        senderRole: read.value.senderRole,
        sentAt: now,
        sendCount: sql`${missionDrugReports.sendCount} + 1`,
        taken: null,
        state: "sent",
        reviewedById: null,
        reviewedByName: null,
        reviewedAt: null,
      })
      .where(eq(missionDrugReports.id, row.id));
    return { ok: true };
  });
}

// ── Signed in: the people who keep the sheet ───────────────────────────────────────────────

export type KeeperRefusal = { ok: false; why: "not_found" | "not_allowed" } | { ok: false; why: "conflict" | "invalid"; message: string };

/** The sheet's one rule, and its move `keep`: asked by every function below, on every call. */
async function keeperAccess(handle: DbOrTx, missionId: string | null, session: Caller): Promise<{ ok: true; access: SheetAccess } | { ok: false; why: "not_found" | "not_allowed" }> {
  const access = await sheetAccess(handle, missionId, session);
  if (!access) return { ok: false, why: "not_found" };
  if (!access.may.includes("keep")) return { ok: false, why: "not_allowed" };
  return { ok: true, access };
}

const reportsOf = (access: SheetAccess, session: Pick<Caller, "demoSpace">) =>
  and(eq(missionDrugReports.scopeKey, access.scope.scopeKey), demoSpaceFilter(missionDrugReports.demoSpace, session));

const completedOf = (access: SheetAccess) => access.scope.mission?.status === "completed";
const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

async function openLinkCount(handle: DbOrTx, access: SheetAccess, session: Caller, now: Date): Promise<number> {
  const rows = await handle
    .select({ endedAt: missionDrugReports.endedAt, state: missionDrugReports.state, lifetimeFailures: missionDrugReports.lifetimeFailures, expiresAt: missionDrugReports.expiresAt })
    .from(missionDrugReports)
    .where(reportsOf(access, session));
  return rows.filter((row) => linkStateOf(row, completedOf(access), now) === "open").length;
}

async function reportsResponse(handle: DbOrTx, access: SheetAccess, session: Caller, now: Date): Promise<DrugReportsResponse> {
  const rows = await handle.select().from(missionDrugReports).where(reportsOf(access, session)).orderBy(desc(missionDrugReports.madeAt)).limit(DRUG_REPORT_LIMITS.listed);
  const ids = rows.map((r) => r.id);
  const uses = ids.length
    ? await handle
        .select({ reportId: missionDrugReportAttempts.reportId, what: missionDrugReportAttempts.what, count: sql<number>`count(*)::int` })
        .from(missionDrugReportAttempts)
        .where(inArray(missionDrugReportAttempts.reportId, ids))
        .groupBy(missionDrugReportAttempts.reportId, missionDrugReportAttempts.what)
    : [];
  const used = (id: string, what: DrugReportAttemptKind) => uses.find((u) => u.reportId === id && u.what === what)?.count ?? 0;
  const sheetRows = new Map((await sheetRowsOf(handle, { scopeKey: access.scope.scopeKey, demoSpace: session.demoSpace ?? null })).map((r) => [r.id, r]));
  const completed = completedOf(access);
  const reports: DrugReportView[] = rows.map((r) => ({
    id: r.id,
    forName: r.forName,
    forRole: r.forRole,
    madeByName: r.madeByName,
    madeAt: r.madeAt.toISOString(),
    expiresAt: r.expiresAt.toISOString(),
    link: linkStateOf(r, completed, now),
    state: r.state,
    opened: used(r.id, "opened"),
    sent: used(r.id, "sent"),
    senderName: r.senderName,
    senderRole: r.senderRole,
    sentAt: iso(r.sentAt),
    reviewedByName: r.reviewedByName,
    reviewedAt: iso(r.reviewedAt),
    lines: (r.lines?.lines ?? []).map((line) => ({ ...line, key: `row:${line.rowId}`, taken: Boolean(r.taken?.[`row:${line.rowId}`]), rowUnit: sheetRows.get(line.rowId)?.amountUnit ?? null })),
    added: (r.lines?.added ?? []).map((name, i) => ({ ...name, key: `added:${i}`, taken: Boolean(r.taken?.[`added:${i}`]) })),
  }));
  return { reports, canMake: !completed && (await openLinkCount(handle, access, session, now)) < DRUG_REPORT_LIMITS.openLinks };
}

/** The links of a sheet and their reports, newest first. */
export async function readDrugReports(missionId: string | null, session: Caller, now: Date = new Date()): Promise<{ ok: true; response: DrugReportsResponse } | KeeperRefusal> {
  const gate = await keeperAccess(db, missionId, session);
  if (!gate.ok) return gate;
  return { ok: true, response: await reportsResponse(db, gate.access, session, now) };
}

/** The sends of one link that a later send took the place of, oldest first. */
export async function readEarlierSends(missionId: string | null, reportId: string, session: Caller): Promise<{ ok: true; earlier: DrugReportEarlierView[] } | KeeperRefusal> {
  const gate = await keeperAccess(db, missionId, session);
  if (!gate.ok) return gate;
  const [report] = await db
    .select({ id: missionDrugReports.id })
    .from(missionDrugReports)
    .where(and(eq(missionDrugReports.id, reportId), reportsOf(gate.access, session)))
    .limit(1);
  if (!report) return { ok: false, why: "not_found" };
  const rows = await db
    .select({ earlier: missionDrugReportAttempts.earlier })
    .from(missionDrugReportAttempts)
    .where(and(eq(missionDrugReportAttempts.reportId, report.id), eq(missionDrugReportAttempts.what, "sent")))
    .orderBy(asc(missionDrugReportAttempts.at));
  return { ok: true, earlier: rows.flatMap((r) => (r.earlier ? [r.earlier] : [])) };
}

export interface MakeReportInput {
  forName: unknown;
  forRole: unknown;
  days: unknown;
}

/**
 * Makes a link for one named person: a random id and a six-digit code, both from the secure
 * source. They are in this answer and nowhere else: the table keeps digests.
 */
export async function makeDrugReport(
  missionId: string | null,
  input: MakeReportInput,
  session: Caller,
  byName: string,
  now: Date = new Date(),
): Promise<{ ok: true; made: { id: string; linkId: string; code: string }; response: DrugReportsResponse } | KeeperRefusal> {
  const forName = plainText(input.forName, DRUG_REPORT_LIMITS.personName);
  const forRole = plainText(input.forRole, DRUG_REPORT_LIMITS.personRole);
  const days = DRUG_REPORT_DAYS.find((d) => d === input.days);
  if (!forName || forRole === undefined || days === undefined) {
    return { ok: false, why: "invalid", message: `Send the person's name (at most ${DRUG_REPORT_LIMITS.personName} characters) and ${DRUG_REPORT_DAYS.join(", ")} days.` };
  }
  return db.transaction(async (tx) => {
    const gate = await keeperAccess(tx, missionId, session);
    if (!gate.ok) return gate;
    const { access } = gate;
    if (completedOf(access)) return { ok: false, why: "conflict", message: DRUG_REPORT_MESSAGES.missionCompleted } as const;
    // One maker at a time per sheet, so two people cannot both make the fifth link.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`mission_drug_reports:${access.scope.scopeKey}:${session.demoSpace ?? ""}`}))`);
    if ((await openLinkCount(tx, access, session, now)) >= DRUG_REPORT_LIMITS.openLinks) return { ok: false, why: "conflict", message: DRUG_REPORT_MESSAGES.tooManyLinks } as const;
    const linkId = randomHex(DRUG_REPORT_LIMITS.linkIdBytes);
    const code = generateAccessCode();
    const codeSalt = generateCodeSalt();
    const [row] = await tx
      .insert(missionDrugReports)
      .values({
        demoSpace: access.scope.space,
        missionId: access.scope.missionId,
        scopeKey: access.scope.scopeKey,
        linkHash: linkHashOf(linkId),
        codeHash: hashAccessCode(code, codeSalt),
        codeSalt,
        forName,
        forRole,
        madeById: session.userId,
        madeByName: byName,
        madeAt: now,
        expiresAt: new Date(now.getTime() + days * DAY_MS),
      })
      .returning({ id: missionDrugReports.id });
    return { ok: true, made: { id: row.id, linkId, code }, response: await reportsResponse(tx, access, session, now) } as const;
  });
}

async function lockedReport(tx: MyCasesTx, access: SheetAccess, reportId: string, session: Caller): Promise<MissionDrugReportDb | null> {
  const [row] = await tx
    .select()
    .from(missionDrugReports)
    .where(and(eq(missionDrugReports.id, reportId), reportsOf(access, session)))
    .for("update")
    .limit(1);
  // A report of another mission or of another space is answered like one that does not exist.
  return row ?? null;
}

/** What a take names: every line of the report, or one by its key (`row:<id>`, `added:<position>`), with a number typed again when the row's unit is another now. */
export type TakeWhich = { all: true } | { all: false; key: string; amount?: unknown };

type Left = DrugReportTakeResponse["left"][number];

/** The body of the sheet's own save for one line of a report: the on-site part, whole, typed now by the person who takes it. */
function saveBodyOf(missionId: string | null, report: StoredReport, key: string, rowUnits: ReadonlyMap<string, string | null>, retyped: unknown, now: Date): { body: Record<string, unknown> } | { left: Left["why"] } | null {
  const typedAt = now.toISOString();
  if (key.startsWith("added:")) {
    const name = report.added[Number(key.slice("added:".length))];
    if (!name) return null;
    return { body: { missionId, add: { drugKey: null, name: name.name, strength: null }, onSite: { onSite: "yes", amount: null, amountNote: name.note, unit: null, typedAt, seen: null } } };
  }
  const line = report.lines.find((l) => `row:${l.rowId}` === key);
  if (!line) return null;
  if (!rowUnits.has(line.rowId)) return { left: "gone" };
  const rowUnit = rowUnits.get(line.rowId) ?? null;
  const numbered = line.amount !== null;
  // The number was reported in the unit the sender was shown. When the row's unit is another now,
  // the person who takes the line types the number again in the row's unit, or the line stays.
  const again = numbered && retyped !== undefined && retyped !== null;
  if (numbered && !again && rowUnit !== line.unit) return { left: "unit_changed" };
  if (again && rowUnit === null) return { left: "unit_changed" };
  return {
    body: {
      missionId,
      rowId: line.rowId,
      onSite: { onSite: line.onSite, amount: again ? retyped : line.amount, amountNote: line.note, unit: numbered ? rowUnit : null, typedAt, seen: null },
    },
  };
}

/**
 * Takes lines of a report onto the sheet: each through the sheet's own save and its rule, in one
 * transaction. A taken value takes the place of the sheet's on-site part; nothing is added to
 * anything. When every line is taken the report is taken and its link has ended.
 */
export async function takeFromDrugReport(
  missionId: string | null,
  reportId: string,
  which: TakeWhich,
  session: Caller,
  byName: string,
  now: Date = new Date(),
): Promise<{ ok: true; response: DrugReportTakeResponse } | KeeperRefusal> {
  return db.transaction(async (tx) => {
    const gate = await keeperAccess(tx, missionId, session);
    if (!gate.ok) return gate;
    const { access } = gate;
    const report = await lockedReport(tx, access, reportId, session);
    if (!report) return { ok: false, why: "not_found" } as const;
    if (!report.lines || (report.state !== "sent" && report.state !== "set_aside")) {
      return { ok: false, why: "conflict", message: report.state === "open" ? DRUG_REPORT_MESSAGES.nothingSent : DRUG_REPORT_MESSAGES.alreadyEnded } as const;
    }
    const stored = report.lines;
    const allKeys = [...stored.lines.map((l) => `row:${l.rowId}`), ...stored.added.map((_, i) => `added:${i}`)];
    const taken: Record<string, { at: string; byName: string | null }> = { ...(report.taken ?? {}) };
    const keys = which.all ? allKeys.filter((k) => !taken[k]) : [which.key];
    if (!which.all && (!allKeys.includes(which.key) || taken[which.key])) return { ok: false, why: "not_found" } as const;
    const rowUnits = new Map((await sheetRowsOf(tx, { scopeKey: access.scope.scopeKey, demoSpace: session.demoSpace ?? null })).map((r) => [r.id, r.amountUnit]));
    const left: Left[] = [];
    for (const key of keys) {
      const made = saveBodyOf(access.scope.missionId, stored, key, rowUnits, which.all ? undefined : which.amount, now);
      if (!made) continue;
      if ("left" in made) {
        left.push({ key, why: made.left });
        continue;
      }
      // The sheet's own reader of a save, then the sheet's own save: the one way a row is written.
      const parsed = validateDrugSheetSave(made.body);
      if (!parsed.ok) {
        if (!which.all) return { ok: false, why: "invalid", message: parsed.errors[0] ?? "Invalid request" } as const;
        left.push({ key, why: "unit_changed" });
        continue;
      }
      const input: DrugSheetSaveInput = parsed.value;
      const saved = await saveDrugSheetRowIn(tx, access.scope.missionId, input, session, byName, now, { reportedByName: report.senderName ?? report.forName });
      if (!saved.ok) {
        if (saved.why === "not_allowed") return { ok: false, why: "not_allowed" } as const;
        left.push({ key, why: saved.why === "not_found" ? "gone" : saved.why });
        continue;
      }
      const stopped = saved.response.outcomes.find((o) => o.outcome === "unit_changed" || o.outcome === "not_kept");
      if (stopped) {
        left.push({ key, why: stopped.outcome === "unit_changed" ? "unit_changed" : "not_kept" });
        continue;
      }
      taken[key] = { at: now.toISOString(), byName };
    }
    const done = allKeys.every((k) => taken[k]);
    await tx
      .update(missionDrugReports)
      .set({
        taken,
        state: done ? "taken" : "sent",
        endedAt: done ? now : null,
        reviewedById: session.userId,
        reviewedByName: byName,
        reviewedAt: now,
      })
      .where(eq(missionDrugReports.id, report.id));
    return { ok: true, response: { ...(await reportsResponse(tx, access, session, now)), left } } as const;
  });
}

/** Sets a sent report aside, or ends a link. Neither writes anything to the sheet. */
export async function closeDrugReport(
  missionId: string | null,
  reportId: string,
  how: "set_aside" | "end",
  session: Caller,
  byName: string,
  now: Date = new Date(),
): Promise<{ ok: true; response: DrugReportsResponse } | KeeperRefusal> {
  return db.transaction(async (tx) => {
    const gate = await keeperAccess(tx, missionId, session);
    if (!gate.ok) return gate;
    const report = await lockedReport(tx, gate.access, reportId, session);
    if (!report) return { ok: false, why: "not_found" } as const;
    const reviewed = { reviewedById: session.userId, reviewedByName: byName, reviewedAt: now };
    if (how === "set_aside") {
      if (report.state !== "sent") return { ok: false, why: "conflict", message: report.state === "open" ? DRUG_REPORT_MESSAGES.nothingSent : DRUG_REPORT_MESSAGES.alreadyEnded } as const;
      await tx.update(missionDrugReports).set({ state: "set_aside", ...reviewed }).where(eq(missionDrugReports.id, report.id));
    } else if (report.endedAt === null) {
      // A taken report stays "taken": its link has ended already.
      await tx
        .update(missionDrugReports)
        .set({ state: report.state === "taken" ? "taken" : "ended", endedAt: now, ...reviewed })
        .where(eq(missionDrugReports.id, report.id));
    }
    return { ok: true, response: await reportsResponse(tx, gate.access, session, now) } as const;
  });
}
