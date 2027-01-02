// packages/shared/src/medgemma/admin.ts
//
// What System Tools → MedGemma reads (GET /api/admin/medgemma) and the admin's test prompt.
// docs/features/medgemma/README.md, Admin. Secrets are never in it: the address without a key,
// and only whether a key is set.

import type { MedGemmaPauseView } from './pause';
import type { MedGemmaRunsOn, MedGemmaScheduleHours } from './serverInfo';

export interface MedGemmaRecordRow {
  id: string;
  madeAt: string;
  /** The patient's record number (admins only). */
  mrn: number | null;
  state: 'suggested' | 'needs_person' | 'no_answer';
  why: string | null;
  suggestions: string[];
  unsure: boolean;
  source: 'batch' | 'suggest_now';
  outcome: 'taken' | 'changed' | 'ignored' | null;
  outcomeSpecialty: string | null;
  outcomeByName: string | null;
  outcomeAt: string | null;
  model: string | null;
}

export interface MedGemmaRecordCounts {
  waiting: number;
  taken: number;
  changed: number;
  ignored: number;
  needsPerson: number;
  noAnswer: number;
}

export interface MedGemmaAdminOverview {
  /** MEDGEMMA_URL is set. */
  connected: boolean;
  /** The environment, as hints only. */
  env: { url: string | null; keySet: boolean; model: string | null };
  /** Null while not connected. */
  /** `waking`: no answer in time, the model may be waking from its idle sleep (not down). */
  health: { reached: boolean; waking: boolean; models: string[]; ms: number; problem: string | null } | null;
  settings: {
    runsOn: MedGemmaRunsOn;
    scheduleHours: MedGemmaScheduleHours;
    suggestNowFast: boolean;
    triageSpecialtyOn: boolean;
    /** The "look first" flag (Beta). */
    lookFirstOn: boolean;
    hideButtons: boolean;
  };
  batch: {
    running: boolean;
    lastRunAt: string | null;
    lastRunFinishedAt: string | null;
    lastRunCount: number | null;
    lastRunMs: number | null;
    nextRunAt: string | null;
    lastError: string | null;
    lastErrorAt: string | null;
    lastPostponedAt: string | null;
    lastPostponedDetail: string | null;
    /** Waiting patients the next batch would take (no specialty, something to read). */
    waitingPatients: number | null;
    /**
     * Suggestions paused now (Builds and the model): an update's hold, or the last batch stopped
     * for low memory. Show it with medgemmaPauseLine. Null when nothing pauses them.
     */
    pause: MedGemmaPauseView | null;
  };
  /** Free memory on this server (GB), when the model runs here and the figure can be read. */
  freeMemoryGb: number | null;
  record: { counts: MedGemmaRecordCounts; recent: MedGemmaRecordRow[] };
  /** The "look first" flag's record: patients flagged, and answers in all (no reason is kept). */
  lookFirst: { flagged: number; answered: number };
}

export interface MedGemmaTestPromptAnswer {
  ok: boolean;
  text: string;
  model: string | null;
  ms: number;
  error: string | null;
}

/** The longest test prompt an admin may send. */
export const MEDGEMMA_TEST_PROMPT_MAX = 2000;
