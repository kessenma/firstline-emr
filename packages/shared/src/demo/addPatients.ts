// packages/shared/src/demo/addPatients.ts
//
// The demo's "Add demo patients" (Kyle's DP1-DP5, docs/features/demo-mode-contract.md): a demo
// visitor's own account asks the server for 5 made-up patients picked at random from the pool
// (apps/web/lib/demo/pool), telehealth cases for a telehealth visitor and surgical ones for
// everyone else, in Arabic, English or a mix, with no case twice for that visitor until the pool
// is used up. MedGemma then reads them at once. The route, its answers and the words, for the web
// and the phone, so the two can't drift.

/**
 * GET: what adding would do now (`DemoPatientsState`). POST `{ language, count }`: adds them
 * (`AddDemoPatientsAnswer`). Signed in (cookie or Bearer), a visitor's own account only. Off a
 * demo: 404.
 */
export const ADD_DEMO_PATIENTS_ROUTE = '/api/demo/patients/add';

/** Patients per tap (DP2). The route takes 1 to this many; the buttons always ask for this. */
export const ADD_DEMO_PATIENTS_COUNT = 5;

/** Which pool a visitor draws from. */
export type DemoPoolKind = 'telehealth' | 'surgical';

/** "Each patient in one of the pool's languages, picked at random." */
export const DEMO_PATIENTS_MIX = 'mix';

/**
 * What the language buttons offer, in order: each language the pool is written in (ISO 639-1
 * key) and the mix. A language added to the pool files adds its line here; the server's pool test
 * fails until it does (apps/web/lib/demo/addPatients.test.ts).
 */
export const DEMO_PATIENTS_CHOICES: readonly { key: string; label: string }[] = [
  { key: 'ar', label: 'Arabic' },
  { key: 'en', label: 'English' },
  { key: DEMO_PATIENTS_MIX, label: 'Mix' },
];

export function isDemoPatientsChoice(value: unknown): value is string {
  return typeof value === 'string' && DEMO_PATIENTS_CHOICES.some((c) => c.key === value);
}

/** The GET answer, and the part of the POST answer that says what the next tap would do. */
export interface DemoPatientsState {
  kind: DemoPoolKind;
  /** The visitor's last choice (remembered on the server), or the kind's default before any. */
  language: string;
  /** Cases this visitor has not drawn yet. 0: used up. */
  remaining: number;
  /** Cases in the pool for this kind. */
  total: number;
}

/** The POST answer (200). */
export interface AddDemoPatientsAnswer extends DemoPatientsState {
  ok: true;
  /** The new patients' ids, in the visitor's own space. */
  patientIds: string[];
  /** MedGemma was asked to read them now (false: not connected, or every request off). */
  medgemmaAsked: boolean;
  /** One line to show. */
  message: string;
}

/** The language a visitor of each kind starts with: Gaza's forms are typed in Arabic, mission screenings mostly in English. */
export const DEMO_PATIENTS_DEFAULT_LANGUAGE: Readonly<Record<DemoPoolKind, string>> = { telehealth: 'ar', surgical: 'en' };

export const ADD_DEMO_PATIENTS_TEXT = {
  button: 'Add demo patients',
  languageLabel: 'Language of the patients',
  note: (total?: number): string =>
    `Adds ${ADD_DEMO_PATIENTS_COUNT} made-up patients at random${total ? ` from ${total}` : ''}. They are not real people.`,
  left: (remaining: number, total: number): string => `${remaining} of ${total} left.`,
  adding: (n: number = ADD_DEMO_PATIENTS_COUNT): string => `Adding ${n} patients…`,
  added: (n: number, medgemma: boolean, kind: DemoPoolKind): string =>
    medgemma
      ? `${n} patients added. MedGemma is reading them: its specialty suggestion shows within a minute or two, once you set ${
          kind === 'telehealth' ? 'a priority' : 'a status and a priority'
        }.`
      : `${n} patients added.`,
  usedUp: (total: number): string => `You have added all ${total} demo patients. Leave the demo to start again.`,
  problem: 'The demo patients could not be added',
} as const;

/** The GET answer read with care; null for anything else. */
export function readDemoPatientsState(body: unknown): DemoPatientsState | null {
  if (!body || typeof body !== 'object') return null;
  const o = body as Record<string, unknown>;
  if (o.kind !== 'telehealth' && o.kind !== 'surgical') return null;
  const count = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null);
  const remaining = count(o.remaining);
  const total = count(o.total);
  if (remaining === null || total === null) return null;
  const language = isDemoPatientsChoice(o.language) ? o.language : DEMO_PATIENTS_DEFAULT_LANGUAGE[o.kind];
  return { kind: o.kind, language, remaining, total };
}

/** The POST answer (200) read with care; null for anything else. */
export function readAddDemoPatientsAnswer(body: unknown): AddDemoPatientsAnswer | null {
  const state = readDemoPatientsState(body);
  if (!state) return null;
  const o = body as Record<string, unknown>;
  if (o.ok !== true || !Array.isArray(o.patientIds)) return null;
  return {
    ...state,
    ok: true,
    patientIds: o.patientIds.filter((x): x is string => typeof x === 'string'),
    medgemmaAsked: o.medgemmaAsked === true,
    message: typeof o.message === 'string' && o.message.length <= 300 ? o.message : '',
  };
}

/** Where a client's "Add demo patients" stands. */
export type AddDemoPatientsPhase = { kind: 'idle' | 'adding' } | { kind: 'done' | 'error'; text: string };

/** The one line the web and the phone show under the button. */
export function demoPatientsLine(phase: AddDemoPatientsPhase, state: DemoPatientsState | null): string {
  if (phase.kind === 'adding') return ADD_DEMO_PATIENTS_TEXT.adding();
  if (phase.kind === 'error') return phase.text;
  if (phase.kind === 'done') {
    if (!state) return phase.text;
    // What is left after this tap, so the next one holds no surprise.
    const after = state.remaining === 0 ? ADD_DEMO_PATIENTS_TEXT.usedUp(state.total) : ADD_DEMO_PATIENTS_TEXT.left(state.remaining, state.total);
    return `${phase.text} ${after}`;
  }
  if (!state) return ADD_DEMO_PATIENTS_TEXT.note();
  if (state.remaining === 0) return ADD_DEMO_PATIENTS_TEXT.usedUp(state.total);
  const note = ADD_DEMO_PATIENTS_TEXT.note(state.total);
  return state.remaining < state.total ? `${note} ${ADD_DEMO_PATIENTS_TEXT.left(state.remaining, state.total)}` : note;
}

/** The button works while nothing is being added and the pool has cases left (or isn't known yet). */
export function canAddDemoPatients(phase: AddDemoPatientsPhase, state: DemoPatientsState | null): boolean {
  return phase.kind !== 'adding' && (state === null || state.remaining > 0);
}

/** The state after an answer: the POST's own numbers, or "used up" from a 409. */
export function stateAfterAnswer(
  before: DemoPatientsState | null,
  status: number,
  body: unknown,
): DemoPatientsState | null {
  const read = readDemoPatientsState(body);
  if (read) return read;
  if (status === 409 && before && body && typeof body === 'object' && (body as { remaining?: unknown }).remaining === 0) {
    return { ...before, remaining: 0 };
  }
  return before;
}
