// apps/mobile/src/utils/medgemma/onDevice.ts
//
// MedGemma on this phone (docs/features/medgemma/on-device-d1.md, phase D1, behind a test-build
// switch). Pure: which phones may show it (8 GB and up, OD2; smaller phones use the server only,
// OD3), whether there is room to load it right now (the free-memory check before every load),
// the patient fields a phone reads into the prompt, and the words the row and Try it show.
// The native calls are in services/medgemmaOnDevice/; the prompts are the server's
// (@firstline/shared/medgemma onDevice.ts).

import type { TriageSpecialtyFields } from '@firstline/shared/medgemma';

const GiB = 1024 ** 3;

/**
 * An 8 GB phone reports a little less than 8 GiB (the Pixel 9a 7.39 GiB, an 8 GB iPhone about
 * 7.5); 6 GB phones about 5.5. So 7 GiB splits them.
 */
export const ON_DEVICE_MIN_TOTAL_BYTES = 7 * GiB;

/**
 * Memory that must be free before a load. llama.cpp maps the 5.6 GB file, so the weights are file
 * pages the system can drop and read again; what must fit is the context, the working buffers and
 * enough of the file kept in memory to stay fast. Android: ActivityManager's available memory.
 * Measured on the Pixel 9a inside the app (spikes/medgemma-on-device-d1): 4.3 GB free before the
 * load, 1.7 GB after (the app then held 5.7 GB PSS, mostly mapped file pages), never under 1.0 GB
 * in 40 answers; so a load takes about 2.6 GB and 3 GiB must be free. iOS:
 * os_proc_available_memory, what iOS still allows this app; set from the iPhone 15 Pro test (OD12)
 * before the TestFlight build.
 */
export const ON_DEVICE_MIN_FREE_BYTES = { android: 3 * GiB, ios: 3 * GiB } as const;

export type OnDevicePlatform = keyof typeof ON_DEVICE_MIN_FREE_BYTES;

export interface PhoneMemory {
  totalBytes: number;
  /** null where the system gives no number (the iOS simulator has no per-app limit). */
  availableBytes: number | null;
  lowMemory?: boolean;
  /** The app's own memory (Android PSS, iOS footprint), for the Try it screen. */
  appBytes?: number | null;
}

/** Whether this phone may show "MedGemma on this phone" at all (OD2, OD3). */
export function phoneCanRunMedGemma(memory: Pick<PhoneMemory, 'totalBytes'> | null): boolean {
  return !!memory && Number.isFinite(memory.totalBytes) && memory.totalBytes >= ON_DEVICE_MIN_TOTAL_BYTES;
}

export type LoadCheck =
  | { ok: true; unknown: boolean }
  | { ok: false; why: 'too_small' | 'low_memory'; neededBytes: number; availableBytes: number | null };

/** The free-memory check before every load. */
export function checkBeforeLoad(memory: PhoneMemory, platform: OnDevicePlatform): LoadCheck {
  const needed = ON_DEVICE_MIN_FREE_BYTES[platform];
  if (!phoneCanRunMedGemma(memory)) {
    return { ok: false, why: 'too_small', neededBytes: ON_DEVICE_MIN_TOTAL_BYTES, availableBytes: memory.availableBytes };
  }
  if (memory.availableBytes === null) return { ok: true, unknown: true };
  if (memory.lowMemory || memory.availableBytes < needed) {
    return { ok: false, why: 'low_memory', neededBytes: needed, availableBytes: memory.availableBytes };
  }
  return { ok: true, unknown: false };
}

/** "3.4 GB" */
export function gigabytes(bytes: number | null | undefined): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes)) return '–';
  return `${(bytes / 1e9).toFixed(1)} GB`;
}

/** A patient as the phone has it: the synced `patients` row and its clinical list rows. */
export interface PhonePatientRow {
  chief_complaint: string | null;
  diagnosis: string | null;
  diagnosis_cat: string | null;
  icd10: string | null;
  dob: string | null;
  gender: string | null;
  dashboard_notes: string | null;
}

export interface PhoneListItem {
  kind: string | null;
  text: string | null;
  status: string | null;
}

/** Whole years between a date of birth and now, or null (the server's ageInYears). */
export function ageInYears(dob: string | null, now: Date = new Date()): number | null {
  if (!dob) return null;
  const d = new Date(dob);
  if (Number.isNaN(d.getTime()) || d.getTime() > now.getTime()) return null;
  let years = now.getUTCFullYear() - d.getUTCFullYear();
  const m = now.getUTCMonth() - d.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < d.getUTCDate())) years -= 1;
  return Math.max(0, years);
}

function listText(items: readonly PhoneListItem[], kind: string): string | null {
  const lines = items
    .filter((i) => i.kind === kind && i.status !== 'entered_in_error' && i.status !== 'inactive')
    .map((i) => (i.text ?? '').trim())
    .filter((t) => t !== '');
  return lines.length > 0 ? lines.join('\n') : null;
}

/**
 * The fields the server's fieldsOf reads (apps/web/lib/medgemma/triageSpecialty.ts), from what a
 * phone syncs. The server reads past history, medicines and allergies from the patient's text
 * columns, which phones don't sync; a phone reads the same lists from its clinical list rows
 * (active ones, one per line). D0 moves fieldsOf into @firstline/shared with one source for both,
 * before a phone's answer is ever posted (the fingerprint must match).
 */
export function fieldsFromPhone(
  p: PhonePatientRow,
  items: readonly PhoneListItem[],
  now: Date = new Date(),
): TriageSpecialtyFields {
  const v = (s: string | null) => (s && s.trim() !== '' ? s : null);
  return {
    complaint: v(p.chief_complaint),
    diagnosis: v(p.diagnosis),
    diagnosisCategory: v(p.diagnosis_cat),
    icd10: v(p.icd10),
    ageYears: ageInYears(p.dob, now),
    sex: v(p.gender),
    chronicDiseases: listText(items, 'problem'),
    currentMedicines: listText(items, 'medication'),
    allergies: listText(items, 'allergy'),
    triageNote: v(p.dashboard_notes),
  };
}

/** The words of the row, the sheet and Try it. */
export const ON_DEVICE_WORDS = {
  row: 'MedGemma on this phone',
  beta: 'Beta',
  rowSubtitle: 'Suggestions made on this phone, for testing',
  explanation:
    'Runs MedGemma, the model your organization may run on its server, on this phone instead. ' +
    'In this test it only answers when you press Try it: nothing is saved or sent to the server.',
  notOnPhone: 'Not on this phone',
  importFromFiles: 'Import from Files',
  importHint: 'AirDrop the model file to this phone (or copy it with Files), then pick it here.',
  importing: 'Copying and checking…',
  checking: 'Checking the file…',
  ready: 'Ready',
  wrongFile: "This isn't the approved MedGemma file. It was removed.",
  needsSpace: 'Needs about 6 GB free',
  remove: 'Remove from this phone',
  tryIt: 'Try it',
  tryTitle: 'Try MedGemma on this phone',
  tryHint: 'Pick one of your patients. The phone suggests a specialty and checks the look-first flag, as the server would. Nothing is saved.',
  loading: 'Preparing MedGemma… (keep the app open)',
  lowMemory: 'Not enough free memory right now. Close other apps and try again.',
  tooSmall: 'This phone has less than 8 GB of memory, so MedGemma runs on your server only.',
  flagged: 'Look first: yes',
  notFlagged: 'Look first: no',
  noAnswer: 'No answer',
} as const;
