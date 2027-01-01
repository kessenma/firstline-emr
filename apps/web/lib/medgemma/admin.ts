// apps/web/lib/medgemma/admin.ts
//
// System Tools → MedGemma (docs/features/medgemma/README.md, Admin): status, where it runs, the
// schedule, the switches, the record and the test prompt. Secrets stay in env: the section gets
// the address without a key and whether a key is set.
import {
  MEDGEMMA_TEST_PROMPT_MAX,
  type MedGemmaAdminOverview,
  type MedGemmaRunsOn,
  type MedGemmaScheduleHours,
  type MedGemmaTestPromptAnswer,
} from "@firstline/shared/medgemma";
import { errorSummary } from "@/lib/errorSummary";
import { chat, checkHealth, MedGemmaError, MEDGEMMA_CALL_TIMEOUT_MS, testAnswerText } from "./client";
import { connectionHint, medgemmaConnection } from "./config";
import { processCommit } from "./hold";
import { asGb, readFreeMemoryBytes } from "./memory";
import { pauseView } from "./pauseGate";
import { readRecentRecord, readRecordCounts } from "./record";
import { readLookFirstCounts } from "./lookFirst";
import { anyRequestOn, readMedGemmaSettings } from "./settings";

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/** A running batch older than this is taken as stopped (a server restart mid-batch). */
export const RUN_STALE_MS = 2 * 3_600_000;

export interface OverviewExtras {
  /** Patients the next batch would take (Phase 1 fills it). */
  countWaiting?: () => Promise<number>;
}

export async function getMedGemmaAdminOverview(extras: OverviewExtras = {}): Promise<MedGemmaAdminOverview> {
  const c = medgemmaConnection();
  const s = await readMedGemmaSettings();
  const [health, counts, recent, free, waiting, lookFirst] = await Promise.all([
    c ? checkHealth(c) : Promise.resolve(null),
    readRecordCounts(),
    readRecentRecord(30),
    s.runsOn === "this_server" ? readFreeMemoryBytes() : Promise.resolve(null),
    c && extras.countWaiting ? extras.countWaiting().catch((e) => (console.error("[medgemma] count:", errorSummary(e)), null)) : Promise.resolve(null),
    readLookFirstCounts(),
  ]);
  const running = Boolean(s.runningSince && Date.now() - s.runningSince.getTime() < RUN_STALE_MS);
  return {
    connected: c !== null,
    env: connectionHint(),
    health,
    settings: {
      runsOn: s.runsOn as MedGemmaRunsOn,
      scheduleHours: s.scheduleHours as MedGemmaScheduleHours,
      suggestNowFast: s.suggestNowFast,
      triageSpecialtyOn: s.triageSpecialtyOn,
      lookFirstOn: s.lookFirstOn,
      hideButtons: s.hideButtons,
    },
    batch: {
      running,
      lastRunAt: iso(s.lastRunAt),
      lastRunFinishedAt: iso(s.lastRunFinishedAt),
      lastRunCount: s.lastRunCount,
      lastRunMs: s.lastRunMs,
      nextRunAt: c && anyRequestOn(s) ? iso(s.nextRunAt) : null,
      lastError: s.lastError,
      lastErrorAt: iso(s.lastErrorAt),
      lastPostponedAt: iso(s.lastPostponedAt),
      lastPostponedDetail: s.lastPostponedDetail,
      waitingPatients: waiting,
      pause: c && anyRequestOn(s) ? pauseView(s, new Date(), processCommit()) : null,
    },
    freeMemoryGb: free === null ? null : asGb(free),
    record: { counts, recent },
    lookFirst,
  };
}

/**
 * The admin's test prompt: free text in, the model's first words out (one short answer, 90 s
 * at most: a model that slept takes about 30 s to wake). Not saved anywhere.
 */
const TEST_ANSWER_SCHEMA = {
  type: "object",
  properties: { answer: { type: "string", maxLength: 600 } },
  required: ["answer"],
  additionalProperties: false,
} as const;

export async function runTestPrompt(prompt: unknown): Promise<MedGemmaTestPromptAnswer> {
  const c = medgemmaConnection();
  if (!c) return { ok: false, text: "", model: null, ms: 0, error: "MedGemma is not connected (MEDGEMMA_URL is not set)" };
  const text = typeof prompt === "string" ? prompt.trim().slice(0, MEDGEMMA_TEST_PROMPT_MAX) : "";
  if (!text) return { ok: false, text: "", model: null, ms: 0, error: "Type a prompt first" };
  try {
    // The answer is asked as JSON: MedGemma 2 otherwise writes its plan and drafts before the
    // answer, even with reasoning off (seen with llama.cpp, December 2026).
    const a = await chat(c, {
      system: "Answer in one or two short sentences.",
      user: text,
      schema: TEST_ANSWER_SCHEMA,
      maxTokens: 300,
      timeoutMs: MEDGEMMA_CALL_TIMEOUT_MS,
    });
    const answer = testAnswerText(a.content);
    return { ok: true, text: answer.slice(0, 2000), model: a.model, ms: a.ms, error: answer ? null : "The model gave an empty answer" };
  } catch (error) {
    return { ok: false, text: "", model: null, ms: 0, error: error instanceof MedGemmaError ? error.message : "The test did not run" };
  }
}
