// lib/my-cases/sweep.ts
// The My cases reminders (D10, D17; contract: Sweeps), once a minute from instrumentation.ts
// beside the chart sync sweep. Each step is guarded on its own, so one failure never stops the
// others; each claims its rows with a conditional update first, so two server processes never
// send the same reminder twice. Quiet hours and the case-list switch apply (sendCaseNotice).
import { and, eq, isNull, lte, or, sql } from "drizzle-orm";
import {
  addDays,
  draftChangeCount,
  MY_CASES_LIMITS,
  todayIn,
  tomorrowIn,
} from "@firstline/shared/my-cases";
import { db } from "@/db";
import { caseListDrafts, missionCaseSettings, missions } from "@/db/schema";
import { errorSummary } from "@/lib/errorSummary";
import { runAnesthesiaRequestSweep } from "@/lib/anesthesia/requests";
import { ANESTHESIA_RECORD_MODULE, SURGERY_MODULE, isModuleEnabled } from "@/lib/modules";
import { noListTomorrow, waitingPatients } from "./list";
import { noticeText, sendCaseNotice } from "./notices";
import { loadScope, plannersOf } from "./scope";

export const MY_CASES_SWEEP_EVERY_MS = 60_000;

/** Drafts saved on the web 5+ minutes ago, with changes, not reminded since that save. */
export async function sweepDraftReminders(now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - MY_CASES_LIMITS.draftReminderMinutes * 60_000);
  const claimed = await db
    .update(caseListDrafts)
    .set({ remindedAt: now })
    .where(
      and(
        eq(caseListDrafts.editedOn, "web"),
        lte(caseListDrafts.editedAt, cutoff),
        or(isNull(caseListDrafts.remindedAt), sql`${caseListDrafts.remindedAt} < ${caseListDrafts.editedAt}`),
      ),
    )
    .returning();
  let sent = 0;
  for (const d of claimed) {
    if (!d.editedById || draftChangeCount(d.data) === 0) continue;
    sent += await sendCaseNotice({
      kind: "draft_unpublished",
      to: [d.editedById],
      message: noticeText.draftUnpublished(d.day),
      missionId: d.missionId,
      day: d.day,
    });
  }
  return sent;
}

const live = (m: typeof missions.$inferSelect | null, now: Date) =>
  !m || (m.status !== "completed" && !(m.endDate && m.endDate.getTime() < now.getTime()));

/** D10: tomorrow has no published list, at the mission's reminder time, once a mission day. */
export async function sweepNoListTomorrow(now: Date = new Date()): Promise<number> {
  const rows = await db
    .select({ s: missionCaseSettings, m: missions })
    .from(missionCaseSettings)
    .leftJoin(missions, eq(missions.id, missionCaseSettings.missionId))
    .where(
      sql`EXISTS (SELECT 1 FROM mission_roles r WHERE r.scope_key = ${missionCaseSettings.scopeKey}
        AND r.role = 'planner' AND r.demo_space IS NOT DISTINCT FROM ${missionCaseSettings.demoSpace})`,
    );
  let sent = 0;
  for (const { s, m } of rows) {
    try {
      if (!live(m, now)) continue;
      const today = todayIn(s.timeZone, now);
      if (s.noListRemindedOn === today) continue;
      const session = { demoSpace: s.demoSpace };
      const scope = await loadScope(db, s.missionId, session);
      const waiting = await waitingPatients(db, s.missionId, session);
      if (!(await noListTomorrow(db, scope, session, waiting.length, now))) continue;
      const [claim] = await db
        .update(missionCaseSettings)
        .set({ noListRemindedOn: today })
        .where(
          and(
            eq(missionCaseSettings.id, s.id),
            or(isNull(missionCaseSettings.noListRemindedOn), sql`${missionCaseSettings.noListRemindedOn} <> ${today}`),
          ),
        )
        .returning({ id: missionCaseSettings.id });
      if (!claim || !s.reminderPush) continue;
      const tomorrow = tomorrowIn(s.timeZone, now);
      sent += await sendCaseNotice({
        kind: "no_list_tomorrow",
        to: plannersOf(scope),
        message: noticeText.noListTomorrow(tomorrow, scope.missionName),
        missionId: s.missionId,
        day: tomorrow,
      });
    } catch (error) {
      console.error("[my-cases][sweep] no-list reminder failed:", errorSummary(error));
    }
  }
  return sent;
}

/** D17: a Before the team arrives mission starts in 3 days and cleared patients have no case. */
export async function sweepBeforeArrival(now: Date = new Date()): Promise<number> {
  const rows = await db
    .select({ s: missionCaseSettings, m: missions })
    .from(missionCaseSettings)
    .innerJoin(missions, eq(missions.id, missionCaseSettings.missionId))
    .where(and(eq(missionCaseSettings.itinerary, "before_arrival"), isNull(missionCaseSettings.preArrivalRemindedAt)));
  let sent = 0;
  for (const { s, m } of rows) {
    try {
      if (!m.startDate || !live(m, now)) continue;
      const startDay = todayIn(s.timeZone, m.startDate);
      if (addDays(todayIn(s.timeZone, now), MY_CASES_LIMITS.beforeArrivalDays) !== startDay) continue;
      const session = { demoSpace: s.demoSpace };
      const waiting = await waitingPatients(db, s.missionId, session);
      if (waiting.length === 0) continue;
      const [claim] = await db
        .update(missionCaseSettings)
        .set({ preArrivalRemindedAt: now })
        .where(and(eq(missionCaseSettings.id, s.id), isNull(missionCaseSettings.preArrivalRemindedAt)))
        .returning({ id: missionCaseSettings.id });
      if (!claim) continue;
      const scope = await loadScope(db, s.missionId, session);
      sent += await sendCaseNotice({
        kind: "before_arrival",
        to: plannersOf(scope),
        message: noticeText.beforeArrival(m.name, waiting.length),
        missionId: s.missionId,
        day: startDay,
      });
    } catch (error) {
      console.error("[my-cases][sweep] before-arrival note failed:", errorSummary(error));
    }
  }
  return sent;
}

let failedBefore = false;

/**
 * One pass of all of them; answers the notices sent. Each step belongs to a module (org-modules
 * plan, D12): a step whose module is off is skipped, and its rows wait untouched.
 */
export async function runMyCasesSweep(now: Date = new Date()): Promise<number> {
  let sent = 0;
  for (const [label, step, module] of [
    ["draft reminder", sweepDraftReminders, SURGERY_MODULE],
    ["no list tomorrow", sweepNoListTomorrow, SURGERY_MODULE],
    ["before arrival", sweepBeforeArrival, SURGERY_MODULE],
    // Anesthesia round 2 (D26): a "now" request nobody took is passed up once.
    ["anesthesia requests", runAnesthesiaRequestSweep, ANESTHESIA_RECORD_MODULE],
  ] as const) {
    try {
      if (await isModuleEnabled(module)) sent += await step(now);
      failedBefore = false;
    } catch (error) {
      // Say it once, not every minute (a database without the my_cases migration yet, or down).
      if (!failedBefore) console.error(`[my-cases][sweep] ${label} failed:`, errorSummary(error));
      failedBefore = true;
    }
  }
  return sent;
}

let timer: ReturnType<typeof setInterval> | null = null;

/** Start the once-a-minute sweep (once per server process). */
export function startMyCasesSweep(): void {
  if (timer) return;
  timer = setInterval(() => {
    void runMyCasesSweep();
  }, MY_CASES_SWEEP_EVERY_MS);
  timer.unref?.();
}
