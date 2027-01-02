// apps/mobile/src/utils/onDeviceLlm/noteModelAdvice.ts
// Docs: https://docs.firstline.care/clinicians/mobile-app/notifications-calls-dictation/
// Which on-phone model this phone is offered, whether it may load right now, and the marker that
// notices the app dying while a model loads. Pure: no React Native imports (jest runs it as is).
//
// Two halves, as in Die Kartei (research: spikes/tinyasr-voice/research/device-models.md):
// - adviseModel(): fixed tiers from the phone's total RAM (board voice-tinyasr Q17). Drives what
//   is shown (Recommended, "Too big for this phone", first setup) and never changes while the app
//   allocates memory.
// - checkBeforeLoad(): the live reading right before a load. Stops a load, never hides a row.
// Plus the crash-while-loading marker (Q20): set before a load or a run, cleared after; still set
// at the next start means the system ended the app meanwhile (out of memory kills reach no crash
// report). After 1 such stop: a short note and no loading until a tap. After 2 in a row: not
// recommended on this phone, still possible to turn on by hand.

import type { OnDeviceModel, OnDevicePlatform } from './catalog';

const GiB = 1024 ** 3;

/** Disk left for the rest of the phone after a download (Die Kartei's downloader: 500 MB). */
export const DISK_RESERVE_BYTES = 500_000_000;

/**
 * RAM as marketed. The OS reports RAM minus the kernel's share (Pixel 9a 7.39 GiB, a 12 GB
 * iPhone about 11.2 GiB, a 6 GB phone about 5.5), and the share only subtracts, so rounding up
 * gives the number on the box.
 */
export function marketedGB(totalBytes: number): number {
  if (!Number.isFinite(totalBytes) || totalBytes <= 0) return 0;
  return Math.ceil(totalBytes / GiB - 1e-9);
}

export interface PhoneFacts {
  platform: OnDevicePlatform;
  /** iOS ProcessInfo.physicalMemory; Android ActivityManager.MemoryInfo.totalMem. */
  totalBytes: number;
  /** Free disk; null when the phone won't say. */
  freeDiskBytes: number | null;
}

/** What the person chose by hand for one model. */
export interface ModelOptIn {
  /** Read the memory warning for a too-big model and chose "Try anyway". */
  memory?: boolean;
  /** Turned it back on after the app closed twice while it loaded. */
  afterStops?: boolean;
}

export interface Interruption {
  modelId: string;
  /** Stops in a row while this model loaded or wrote. */
  count: number;
}

export interface AdviceInput {
  downloaded?: boolean;
  optIn?: ModelOptIn;
  interruption?: Interruption | null;
}

/**
 * recommended: offered, with the Recommended badge (6 GB and up).
 * too_big: shown as "Too big for this phone", usable after the memory warning (4-5 GB).
 * not_recommended: the app closed twice in a row while it loaded here.
 * hidden: not shown at all (under 4 GB).
 */
export type ModelTag = 'recommended' | 'too_big' | 'not_recommended' | 'hidden';

export interface ModelAdvice {
  model: OnDeviceModel;
  ramGB: number;
  tag: ModelTag;
  /** Ask before downloading or loading it: the memory warning, or the two-stops warning. */
  needsConfirm: 'memory_warning' | 'after_stops' | null;
  /** Offer it, unticked, in first setup. */
  offerInSetup: boolean;
  downloaded: boolean;
  /** Downloaded and nothing left to confirm: the Smart tab may show. */
  usable: boolean;
  /** Load without a tap (warm it up when the Smart tab opens). False after any stop. */
  autoLoad: boolean;
  /** Stops in a row while it loaded (0 = none). */
  stops: number;
  /** Free disk short of the download plus the reserve (null: unknown or already there). */
  diskShortBytes: number | null;
}

export function adviseModel(model: OnDeviceModel, facts: PhoneFacts, input: AdviceInput = {}): ModelAdvice {
  const ramGB = marketedGB(facts.totalBytes);
  const downloaded = !!input.downloaded;
  const stops = input.interruption && input.interruption.modelId === model.id ? input.interruption.count : 0;
  const optIn = input.optIn ?? {};

  let tag: ModelTag;
  if (ramGB < model.hideBelowGB) tag = 'hidden';
  else if (stops >= 2) tag = 'not_recommended';
  else if (ramGB >= model.minRamGB) tag = 'recommended';
  else tag = 'too_big';

  let needsConfirm: ModelAdvice['needsConfirm'] = null;
  if (tag === 'hidden') needsConfirm = null;
  else if (ramGB < model.minRamGB && !optIn.memory) needsConfirm = 'memory_warning';
  else if (stops >= 2 && !optIn.afterStops) needsConfirm = 'after_stops';

  const diskShortBytes =
    facts.freeDiskBytes === null || downloaded
      ? null
      : Math.max(0, model.bytes + DISK_RESERVE_BYTES - facts.freeDiskBytes);

  const usable = tag !== 'hidden' && downloaded && needsConfirm === null;
  return {
    model,
    ramGB,
    tag,
    needsConfirm,
    offerInSetup: tag === 'recommended' && !downloaded,
    downloaded,
    usable,
    autoLoad: usable && stops === 0,
    stops,
    diskShortBytes,
  };
}

export interface LiveMemory {
  /** null where the system gives no number (the iOS simulator). */
  availableBytes: number | null;
  lowMemory?: boolean;
}

export type LoadCheck =
  | { ok: true; unknown: boolean }
  | {
      ok: false;
      why: 'low_memory' | 'other_model_loaded';
      neededBytes: number;
      availableBytes: number | null;
    };

/**
 * Right before every load. One big model at a time: another on-phone language model (MedGemma,
 * a second note model) is never resident beside this one.
 */
export function checkBeforeLoad(
  model: OnDeviceModel,
  platform: OnDevicePlatform,
  live: LiveMemory,
  otherModelLoaded: string | null = null,
): LoadCheck {
  const needed = model.loadNeedBytes[platform];
  if (otherModelLoaded && otherModelLoaded !== model.id) {
    return { ok: false, why: 'other_model_loaded', neededBytes: needed, availableBytes: live.availableBytes };
  }
  if (live.availableBytes === null) return { ok: true, unknown: true };
  if (live.lowMemory || live.availableBytes < needed) {
    return { ok: false, why: 'low_memory', neededBytes: needed, availableBytes: live.availableBytes };
  }
  return { ok: true, unknown: false };
}

// --- crash-while-loading marker (Q20) ---

/** Synchronous key-value store that survives the process (MMKV in the app). */
export interface MarkerStore {
  get(key: string): string | undefined | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export const MARKER_KEYS = {
  inFlight: 'on_device_llm.in_flight',
  stops: 'on_device_llm.stops',
  optInPrefix: 'on_device_llm.opt_in.',
} as const;

export type InFlightPhase = 'load' | 'run';

function readJson<T>(store: MarkerStore, key: string): T | null {
  const raw = store.get(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** Call right before a load or a run; the value survives if the system ends the app. */
export function markInFlight(store: MarkerStore, modelId: string, phase: InFlightPhase): void {
  store.set(MARKER_KEYS.inFlight, JSON.stringify({ modelId, phase }));
}

/**
 * Call when the load or run returns (success, failure or cancel alike: anything but dying).
 * A load that finished cleanly ends the run of stops.
 */
export function clearInFlight(store: MarkerStore, finishedCleanly = true): void {
  store.remove(MARKER_KEYS.inFlight);
  if (finishedCleanly) store.remove(MARKER_KEYS.stops);
}

/**
 * Once per app start. Reading clears the marker and counts the stop. A new stop also takes back
 * a by-hand "turn it on anyway" given after earlier stops, so a third stop asks again.
 */
export function takeInterruptedLoad(store: MarkerStore): (Interruption & { phase: InFlightPhase }) | null {
  const marker = readJson<{ modelId: string; phase?: InFlightPhase }>(store, MARKER_KEYS.inFlight);
  store.remove(MARKER_KEYS.inFlight);
  if (!marker || typeof marker.modelId !== 'string') return null;
  const prev = readInterruption(store);
  const count = prev && prev.modelId === marker.modelId ? prev.count + 1 : 1;
  store.set(MARKER_KEYS.stops, JSON.stringify({ modelId: marker.modelId, count }));
  const optIn = readOptIn(store, marker.modelId);
  if (optIn.afterStops) writeOptIn(store, marker.modelId, { ...optIn, afterStops: false });
  return { modelId: marker.modelId, count, phase: marker.phase === 'run' ? 'run' : 'load' };
}

/** The current run of stops, without changing it. */
export function readInterruption(store: MarkerStore): Interruption | null {
  const value = readJson<Interruption>(store, MARKER_KEYS.stops);
  if (!value || typeof value.modelId !== 'string' || typeof value.count !== 'number') return null;
  return value;
}

export function readOptIn(store: MarkerStore, modelId: string): ModelOptIn {
  return readJson<ModelOptIn>(store, MARKER_KEYS.optInPrefix + modelId) ?? {};
}

export function writeOptIn(store: MarkerStore, modelId: string, optIn: ModelOptIn): void {
  if (!optIn.memory && !optIn.afterStops) store.remove(MARKER_KEYS.optInPrefix + modelId);
  else store.set(MARKER_KEYS.optInPrefix + modelId, JSON.stringify(optIn));
}
