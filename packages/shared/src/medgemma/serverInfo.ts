// packages/shared/src/medgemma/serverInfo.ts
//
// What a server says about MedGemma (docs/features/medgemma, D3), and what a MedGemma button or
// line does with it (D4, MG4). `/api/server-info` carries `medgemma`; the web and the phone read
// it. Pure.

/**
 * Requests a server may offer: the triage specialty suggestion (Phase 1) and the "look first"
 * flag (telehealth.md, request (d); Beta).
 */
export const MEDGEMMA_FEATURES = ['triage_specialty', 'look_first'] as const;
export type MedGemmaFeature = (typeof MEDGEMMA_FEATURES)[number];

/** Where the model runs (R1). An outside service is not in this version (MGT6). */
export const MEDGEMMA_RUNS_ON = ['own_machine', 'this_server'] as const;
export type MedGemmaRunsOn = (typeof MEDGEMMA_RUNS_ON)[number];

/** Batches every 1, 3, 6, 12 or 24 hours (R4, MG7). */
export const MEDGEMMA_SCHEDULE_HOURS = [1, 3, 6, 12, 24] as const;
export type MedGemmaScheduleHours = (typeof MEDGEMMA_SCHEDULE_HOURS)[number];

/** Free memory a batch needs on this server (R5): the model's 4 GB cap. */
export const MEDGEMMA_FREE_MEMORY_NEEDED_GB = 4;

export interface MedGemmaServerInfo {
  /** A model address is set (MEDGEMMA_URL). */
  available: boolean;
  /** The admin hid every MedGemma button and line. */
  hidden: boolean;
  /** Requests that are switched on (only while available). */
  features: MedGemmaFeature[];
  /** Suggest now buttons are offered (the admin marked the connection fast enough). */
  suggestNow: boolean;
  /** When the next batch is due (ISO), or null. */
  nextRunAt: string | null;
  /**
   * Visit notes (docs/features/medgemma/visit-notes.md, V12): the admin switched drafting a SOAP
   * note from a call transcript on for this organization. Runs on the phone, so it doesn't need
   * `available`; `hidden` still hides it. Absent on older servers: off.
   */
  visitNotes?: boolean;
}

/** What a server that says nothing about MedGemma means: nothing connected. */
export const MEDGEMMA_OFF: MedGemmaServerInfo = {
  available: false,
  hidden: false,
  features: [],
  suggestNow: false,
  nextRunAt: null,
};

/**
 * What a MedGemma button or line shows:
 * - hidden: nothing (the admin switch, MG4);
 * - greyed: disabled, "Needs MedGemma, an optional local model" and the docs link (D4);
 * - later: a model is connected but this request is not built yet (disabled, says so);
 * - off: a model is connected and the admin switched this request off: nothing;
 * - on: the request works.
 */
export type MedGemmaButtonState = 'hidden' | 'greyed' | 'later' | 'off' | 'on';

export function medgemmaButtonState(
  info: MedGemmaServerInfo | null | undefined,
  feature: MedGemmaFeature | null,
): MedGemmaButtonState {
  const i = info ?? MEDGEMMA_OFF;
  if (i.hidden) return 'hidden';
  if (!i.available) return 'greyed';
  if (feature === null) return 'later';
  return i.features.includes(feature) ? 'on' : 'off';
}

/** The line beside a button of a request a connected model doesn't do yet. */
export const MEDGEMMA_LATER_LINE = 'Not in this version of MedGemma yet';

export interface MedGemmaSettingsPatch {
  runsOn?: MedGemmaRunsOn;
  scheduleHours?: MedGemmaScheduleHours;
  suggestNowFast?: boolean;
  triageSpecialtyOn?: boolean;
  /** The "look first" flag (Beta, telehealth.md (d)). On by default once a model is connected. */
  lookFirstOn?: boolean;
  /** Visit notes on phones (Beta, visit-notes.md V12). Off by default. */
  visitNotesOn?: boolean;
  hideButtons?: boolean;
}

/** Checks an admin's change of the settings: the patch, or the first problem. */
export function readMedGemmaSettingsPatch(
  body: unknown,
): { ok: true; value: MedGemmaSettingsPatch } | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'Send the settings as an object' };
  const b = body as Record<string, unknown>;
  const out: MedGemmaSettingsPatch = {};
  const known = new Set(['runsOn', 'scheduleHours', 'suggestNowFast', 'triageSpecialtyOn', 'lookFirstOn', 'visitNotesOn', 'hideButtons']);
  for (const k of Object.keys(b)) if (!known.has(k)) return { ok: false, error: `Unknown setting: ${k}` };
  if (b.runsOn !== undefined) {
    if (!MEDGEMMA_RUNS_ON.includes(b.runsOn as MedGemmaRunsOn)) return { ok: false, error: 'Where it runs: own machine or this server' };
    out.runsOn = b.runsOn as MedGemmaRunsOn;
  }
  if (b.scheduleHours !== undefined) {
    if (!MEDGEMMA_SCHEDULE_HOURS.includes(b.scheduleHours as MedGemmaScheduleHours)) {
      return { ok: false, error: 'The schedule is every 1, 3, 6, 12 or 24 hours' };
    }
    out.scheduleHours = b.scheduleHours as MedGemmaScheduleHours;
  }
  for (const k of ['suggestNowFast', 'triageSpecialtyOn', 'lookFirstOn', 'visitNotesOn', 'hideButtons'] as const) {
    if (b[k] === undefined) continue;
    if (typeof b[k] !== 'boolean') return { ok: false, error: `${k} is on or off` };
    out[k] = b[k] as boolean;
  }
  if (Object.keys(out).length === 0) return { ok: false, error: 'Nothing to change' };
  return { ok: true, value: out };
}
