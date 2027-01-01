// Proposal sketch (not in the app): which note-extraction model a phone gets, or none.
// Pure, no React Native imports, so jest (or `node --test`) runs it as is. Modelled on
// Die Kartei's TutorAdvice (german-ai-flashcards/Models/TutorAdvice.swift) and Firstline's
// MedGemma gate (apps/mobile/src/utils/medgemma/onDevice.ts on feat/medgemma-on-device-d1).
//
// Two halves, as in Die Kartei (DeviceCapability vs MemoryBudget):
// - adviseNoteModel(): fixed tiers from the phone's total RAM. Drives layout (Recommended badge,
//   "too big for this phone", first-setup offer) and never changes while the app allocates.
// - checkBeforeLoad(): the live reading right before a load (iOS os_proc_available_memory,
//   Android ActivityManager.MemoryInfo.availMem / lowMemory). Stops a load, never hides a row.

export type Platform = 'ios' | 'android';
export type NoteLanguage = 'en' | 'de' | 'es' | 'fr' | 'tr' | 'ar' | 'fa' | 'ur' | 'ps';

const GiB = 1024 ** 3;

export interface NoteModel {
  id: string;
  label: string;
  /** The phone file (LiteRT-LM .litertlm), the one the runtime loads. */
  file: string;
  repo: string;
  bytes: number;
  /** Marketed RAM (GB) from which this model is suggested and loads without the memory check. */
  minRamGB: number;
  /** Free memory that must be there right before a load, per platform. */
  loadNeedBytes: Record<Platform, number>;
  /** Languages the note test passed in (facts >= 90 % and output in the input language). */
  languages: readonly NoteLanguage[];
}

/** Best first. One entry today; a second (a bigger or a fine-tuned model) slots in by quality. */
export const NOTE_MODELS: readonly NoteModel[] = [
  {
    id: 'gemma-4-e2b-it',
    label: 'Gemma 4 E2B',
    file: 'gemma-4-E2B-it.litertlm',
    repo: 'litert-community/gemma-4-E2B-it-litert-lm',
    bytes: 2_482_000_000,
    minRamGB: 6,
    // Google's card: 1.36 GB CPU / 0.79 GB GPU on an S26 Ultra; Die Kartei's MLX E2B peak 2.71 GB.
    // 2 GiB until a phone run measures the LiteRT-LM load (the MedGemma D1 method).
    loadNeedBytes: { ios: 2 * GiB, android: 2 * GiB },
    languages: ['en', 'de', 'es', 'fr', 'tr', 'ar', 'fa', 'ur', 'ps'],
  },
];

/** Disk left for the rest of the phone after a download (Die Kartei GGUFDownloader: 500 MB). */
export const DISK_RESERVE_BYTES = 500_000_000;

/**
 * RAM as marketed. The OS reports RAM minus the kernel's share (Pixel 9a 7.39 GiB, a 12 GB
 * iPhone ~11.2 GiB), and the share only subtracts, so rounding up gives the box number
 * (Die Kartei TutorAdvice.marketedGB, tested on those readings).
 */
export function marketedGB(totalBytes: number): number {
  if (!Number.isFinite(totalBytes) || totalBytes <= 0) return 0;
  return Math.ceil(totalBytes / GiB - 1e-9);
}

export interface PhoneFacts {
  platform: Platform;
  /** iOS ProcessInfo.physicalMemory; Android ActivityManager.MemoryInfo.totalMem. */
  totalBytes: number;
  /** react-native-device-info getFreeDiskStorage(); null when the phone won't say. */
  freeDiskBytes: number | null;
}

export interface AdviceInput {
  language?: NoteLanguage;
  downloaded?: readonly string[];
  /** The person read the memory check for an over-tier model and chose "Use anyway". */
  optedInOversized?: boolean;
  /** Model id whose load or run was still in flight when the app last died (crash guard). */
  interruptedModelId?: string | null;
  /** How many times in a row that happened for that model. */
  interruptedCount?: number;
}

export type RowTag = 'recommended' | 'too_big' | 'no_language' | null;

export interface ModelRow {
  model: NoteModel;
  fitsRam: boolean;
  /** Free disk short of the download plus the reserve (null: unknown, let the download check). */
  diskShortBytes: number | null;
  downloaded: boolean;
  tag: RowTag;
  /** Load refused until the memory check's "Use anyway" (over tier) or after 2 kills in a row. */
  blocked: 'memory_check' | 'crashed_twice' | null;
}

export interface NoteModelAdvice {
  ramGB: number;
  /** The one to suggest, or null: transcript only on this phone. */
  recommended: NoteModel | null;
  why: 'ok' | 'too_small' | 'no_language' | 'crashed_last_time';
  rows: ModelRow[];
  /** Offer the download in first setup: there is a recommendation and it isn't on the phone. */
  offerInSetup: boolean;
}

export function adviseNoteModel(facts: PhoneFacts, input: AdviceInput = {}, catalog: readonly NoteModel[] = NOTE_MODELS): NoteModelAdvice {
  const ramGB = marketedGB(facts.totalBytes);
  const downloaded = new Set(input.downloaded ?? []);
  const speaks = (m: NoteModel) => !input.language || m.languages.includes(input.language);
  const crashedTwice = (m: NoteModel) => input.interruptedModelId === m.id && (input.interruptedCount ?? 0) >= 2;

  const candidates = catalog.filter((m) => m.minRamGB <= ramGB && speaks(m) && !crashedTwice(m));
  const recommended = candidates[0] ?? null;

  const rows: ModelRow[] = catalog.map((m) => {
    const fitsRam = m.minRamGB <= ramGB;
    const diskShortBytes =
      facts.freeDiskBytes === null || downloaded.has(m.id) ? null : Math.max(0, m.bytes + DISK_RESERVE_BYTES - facts.freeDiskBytes);
    let tag: RowTag = null;
    if (m === recommended) tag = 'recommended';
    else if (!fitsRam) tag = 'too_big';
    else if (!speaks(m)) tag = 'no_language';
    let blocked: ModelRow['blocked'] = null;
    if (crashedTwice(m)) blocked = 'crashed_twice';
    else if (!fitsRam && !input.optedInOversized) blocked = 'memory_check';
    return { model: m, fitsRam, diskShortBytes, downloaded: downloaded.has(m.id), tag, blocked };
  });
  // Fitting rows first, then the too-big ones (Die Kartei TutorAdvice.others: a single filter
  // would put models a small phone can't run above the one it can).
  rows.sort((a, b) => Number(b.tag === 'recommended') - Number(a.tag === 'recommended') || Number(b.fitsRam) - Number(a.fitsRam));

  let why: NoteModelAdvice['why'] = 'ok';
  if (!recommended) {
    if (catalog.some((m) => crashedTwice(m) && m.minRamGB <= ramGB)) why = 'crashed_last_time';
    else if (!catalog.some((m) => m.minRamGB <= ramGB)) why = 'too_small';
    else why = 'no_language';
  }
  return { ramGB, recommended, why, rows, offerInSetup: !!recommended && !downloaded.has(recommended.id) };
}

export interface LiveMemory {
  /** null where the system gives no number (the iOS simulator). */
  availableBytes: number | null;
  lowMemory?: boolean;
}

export type LoadCheck =
  | { ok: true; unknown: boolean }
  | { ok: false; why: 'low_memory' | 'other_model_loaded'; neededBytes: number; availableBytes: number | null };

/**
 * Right before every load. One heavy model at a time (Die Kartei docs/MEMORY.md): MedGemma,
 * a note model, and the ASR model are never resident together.
 */
export function checkBeforeLoad(model: NoteModel, platform: Platform, live: LiveMemory, otherHeavyLoaded = false): LoadCheck {
  const needed = model.loadNeedBytes[platform];
  if (otherHeavyLoaded) return { ok: false, why: 'other_model_loaded', neededBytes: needed, availableBytes: live.availableBytes };
  if (live.availableBytes === null) return { ok: true, unknown: true };
  if (live.lowMemory || live.availableBytes < needed) return { ok: false, why: 'low_memory', neededBytes: needed, availableBytes: live.availableBytes };
  return { ok: true, unknown: false };
}

// --- crash guard: a persisted "in flight" marker (Die Kartei MLXGenerationService loadInFlightKey) ---

export interface InFlightStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

const IN_FLIGHT = 'noteModel.inFlight';
const STRIKES = 'noteModel.interruptions';

/** Call right before load/generate; the value survives the process if the OS kills the app. */
export function markInFlight(store: InFlightStore, modelId: string): void {
  store.set(IN_FLIGHT, modelId);
}

/** Call when the load/generate returns (success, failure or cancel alike: anything but dying). */
export function clearInFlight(store: InFlightStore, finishedCleanly = true): void {
  store.remove(IN_FLIGHT);
  if (finishedCleanly) store.remove(STRIKES);
}

/** Once at launch. Reading clears the marker and counts the strike. */
export function takeInterruptedLoad(store: InFlightStore): { modelId: string; count: number } | null {
  const id = store.get(IN_FLIGHT);
  if (!id) return null;
  store.remove(IN_FLIGHT);
  const prev = JSON.parse(store.get(STRIKES) ?? 'null') as { modelId: string; count: number } | null;
  const count = prev && prev.modelId === id ? prev.count + 1 : 1;
  store.set(STRIKES, JSON.stringify({ modelId: id, count }));
  return { modelId: id, count };
}
