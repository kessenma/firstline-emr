// apps/web/lib/medgemma/settings.ts
//
// The admin's MedGemma choices (medgemma_settings, one row id = 1) and what the server tells
// clients (`medgemma` in /api/server-info, D3). A server with no row reads the defaults: own
// machine, every hour, Suggest now off, the triage specialty suggestion and the "look first"
// flag on, buttons shown.
import { eq, sql } from "drizzle-orm";
import {
  MEDGEMMA_OFF,
  type MedGemmaFeature,
  type MedGemmaRunsOn,
  type MedGemmaServerInfo,
  type MedGemmaSettingsPatch,
} from "@firstline/shared/medgemma";
import { db } from "@/db";
import { medgemmaSettings, type MedgemmaSettingsRow } from "@/db/schema";
import { errorSummary } from "@/lib/errorSummary";
import { medgemmaConnection } from "./config";

export type MedGemmaSettings = Pick<
  MedgemmaSettingsRow,
  | "runsOn"
  | "scheduleHours"
  | "suggestNowFast"
  | "triageSpecialtyOn"
  | "lookFirstOn"
  | "hideButtons"
  | "nextRunAt"
  | "runRequestedAt"
  | "runningSince"
  | "lastRunAt"
  | "lastRunFinishedAt"
  | "lastRunCount"
  | "lastRunMs"
  | "lastError"
  | "lastErrorAt"
  | "lastPostponedAt"
  | "lastPostponedDetail"
  | "waitedNoticeOn"
  | "holdUntil"
  | "holdReason"
  | "holdCommit"
  | "pausedReason"
  | "updatedAt"
>;

export const MEDGEMMA_DEFAULTS: MedGemmaSettings = {
  runsOn: "own_machine",
  scheduleHours: 1,
  suggestNowFast: false,
  triageSpecialtyOn: true,
  lookFirstOn: true,
  hideButtons: false,
  nextRunAt: null,
  runRequestedAt: null,
  runningSince: null,
  lastRunAt: null,
  lastRunFinishedAt: null,
  lastRunCount: null,
  lastRunMs: null,
  lastError: null,
  lastErrorAt: null,
  lastPostponedAt: null,
  lastPostponedDetail: null,
  waitedNoticeOn: null,
  holdUntil: null,
  holdReason: null,
  holdCommit: null,
  pausedReason: null,
  updatedAt: new Date(0),
};

type Reader = Pick<typeof db, "select">;

/** The settings row, or the defaults. A database error throws. */
export async function readMedGemmaSettings(reader: Reader = db): Promise<MedGemmaSettings> {
  const [row] = await reader.select().from(medgemmaSettings).where(eq(medgemmaSettings.id, 1)).limit(1);
  return row ? { ...MEDGEMMA_DEFAULTS, ...row } : { ...MEDGEMMA_DEFAULTS };
}

/** Writes an admin's change (upsert of row 1) and answers the new settings. */
export async function updateMedGemmaSettings(patch: MedGemmaSettingsPatch, userId: string | null): Promise<MedGemmaSettings> {
  const now = new Date();
  const set: Record<string, unknown> = { ...patch, updatedBy: userId, updatedAt: now };
  // A new schedule counts from now: the next batch is one period away (or sooner).
  if (patch.scheduleHours !== undefined) {
    set.nextRunAt = sql`LEAST(coalesce(${medgemmaSettings.nextRunAt}, 'infinity'::timestamptz), ${new Date(now.getTime() + patch.scheduleHours * 3_600_000)})`;
  }
  await db
    .insert(medgemmaSettings)
    .values({ id: 1, ...patch, updatedBy: userId, updatedAt: now })
    .onConflictDoUpdate({ target: medgemmaSettings.id, set });
  return readMedGemmaSettings();
}

/** Writes runner fields (the batch's own bookkeeping); creates row 1 when missing. */
export async function writeRunnerFields(fields: Partial<MedgemmaSettingsRow>): Promise<void> {
  await db
    .insert(medgemmaSettings)
    .values({ id: 1, ...fields })
    .onConflictDoUpdate({ target: medgemmaSettings.id, set: fields });
}

/** Requests switched on, given a connection. */
export function featuresOn(s: Pick<MedGemmaSettings, "triageSpecialtyOn" | "lookFirstOn">): MedGemmaFeature[] {
  const out: MedGemmaFeature[] = [];
  if (s.triageSpecialtyOn) out.push("triage_specialty");
  if (s.lookFirstOn) out.push("look_first");
  return out;
}

/** Any request switched on: a batch has something to do. */
export function anyRequestOn(s: Pick<MedGemmaSettings, "triageSpecialtyOn" | "lookFirstOn">): boolean {
  return s.triageSpecialtyOn || s.lookFirstOn;
}

/** `medgemma` of /api/server-info. Never throws: a read error answers "not connected". */
export async function medgemmaServerInfo(): Promise<MedGemmaServerInfo> {
  const connected = medgemmaConnection() !== null;
  let s: MedGemmaSettings;
  try {
    s = await readMedGemmaSettings();
  } catch (error) {
    console.error("[medgemma] could not read the settings:", errorSummary(error));
    return { ...MEDGEMMA_OFF, available: connected };
  }
  if (!connected) return { ...MEDGEMMA_OFF, hidden: s.hideButtons };
  const features = featuresOn(s);
  return {
    available: true,
    hidden: s.hideButtons,
    features,
    suggestNow: s.suggestNowFast && features.length > 0,
    nextRunAt: features.length > 0 && s.nextRunAt ? s.nextRunAt.toISOString() : null,
  };
}

export type { MedGemmaRunsOn };
