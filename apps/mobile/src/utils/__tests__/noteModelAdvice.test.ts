// The rule for which on-phone model a phone is offered (board voice-tinyasr Q17), the live memory
// check, and the crash-while-loading marker (Q20). Ported from the research sketch
// (spikes/tinyasr-voice/research/device/noteModelAdvice.check.ts, 9 tests) and extended.

import {
  GEMMA_4_E2B,
  MEDGEMMA_2_E4B,
  ON_DEVICE_MODELS,
  modelDownloadUrl,
} from '../onDeviceLlm/catalog';
import {
  DISK_RESERVE_BYTES,
  adviseModel,
  checkBeforeLoad,
  clearInFlight,
  markInFlight,
  marketedGB,
  readInterruption,
  readOptIn,
  takeInterruptedLoad,
  writeOptIn,
  type MarkerStore,
} from '../onDeviceLlm/noteModelAdvice';

const GiB = 1024 ** 3;
const phone = (gib: number, freeGB: number | null = 20, platform: 'ios' | 'android' = 'android') => ({
  platform,
  totalBytes: gib * GiB,
  freeDiskBytes: freeGB === null ? null : freeGB * 1e9,
});

function memoryStore(): MarkerStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    get: (k) => map.get(k) ?? null,
    set: (k, v) => void map.set(k, v),
    remove: (k) => void map.delete(k),
  };
}

describe('catalog', () => {
  it('pins Google\'s Gemma 4 E2B file by revision and SHA-256', () => {
    expect(GEMMA_4_E2B.file).toBe('gemma-4-E2B-it.litertlm');
    expect(GEMMA_4_E2B.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(GEMMA_4_E2B.revision).toMatch(/^[0-9a-f]{40}$/);
    expect(modelDownloadUrl(GEMMA_4_E2B)).toBe(
      `https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/${GEMMA_4_E2B.revision}/gemma-4-E2B-it.litertlm`,
    );
  });

  it('carries MedGemma\'s gate (8 GB, 3 GiB free) in the same table, not wired and never downloaded here', () => {
    expect(ON_DEVICE_MODELS.map((m) => m.id)).toEqual([GEMMA_4_E2B.id, MEDGEMMA_2_E4B.id]);
    expect(MEDGEMMA_2_E4B.minRamGB).toBe(8);
    expect(MEDGEMMA_2_E4B.hideBelowGB).toBe(8);
    expect(MEDGEMMA_2_E4B.loadNeedBytes).toEqual({ ios: 3 * GiB, android: 3 * GiB });
    expect(MEDGEMMA_2_E4B.wired).toBe(false);
    expect(modelDownloadUrl(MEDGEMMA_2_E4B)).toBeNull();
  });
});

describe('marketedGB', () => {
  it('rounds the kernel share back up to the number on the box', () => {
    expect(marketedGB(7_752_748 * 1024)).toBe(8); // Pixel 9a MemTotal
    expect(marketedGB(7.39 * GiB)).toBe(8);
    expect(marketedGB(11.2 * GiB)).toBe(12);
    expect(marketedGB(5.5 * GiB)).toBe(6);
    expect(marketedGB(6 * GiB)).toBe(6);
    expect(marketedGB(3.6 * GiB)).toBe(4);
    expect(marketedGB(0)).toBe(0);
    expect(marketedGB(Number.NaN)).toBe(0);
  });

  it('gives MedGemma\'s 8 GB cut the same answer as its 7 GiB constant', () => {
    expect(adviseModel(MEDGEMMA_2_E4B, phone(7.39)).tag).toBe('recommended');
    expect(adviseModel(MEDGEMMA_2_E4B, phone(5.5)).tag).toBe('hidden');
  });
});

describe('adviseModel (Q17)', () => {
  it('6 GB and up: Recommended, offered (unticked) in first setup', () => {
    for (const gib of [5.5, 7.39, 11.2, 15.3]) {
      const a = adviseModel(GEMMA_4_E2B, phone(gib));
      expect(a.tag).toBe('recommended');
      expect(a.needsConfirm).toBeNull();
      expect(a.offerInSetup).toBe(true);
      expect(a.usable).toBe(false); // not downloaded yet
    }
  });

  it('4-5 GB: "Too big for this phone", Try anyway after the memory warning, never in first setup', () => {
    const a = adviseModel(GEMMA_4_E2B, phone(3.6));
    expect(a.ramGB).toBe(4);
    expect(a.tag).toBe('too_big');
    expect(a.needsConfirm).toBe('memory_warning');
    expect(a.offerInSetup).toBe(false);
    expect(adviseModel(GEMMA_4_E2B, phone(3.6), { downloaded: true }).usable).toBe(false);
    const tried = adviseModel(GEMMA_4_E2B, phone(4.6), { optIn: { memory: true }, downloaded: true });
    expect(tried.tag).toBe('too_big');
    expect(tried.needsConfirm).toBeNull();
    expect(tried.usable).toBe(true);
  });

  it('under 4 GB: not shown', () => {
    const a = adviseModel(GEMMA_4_E2B, phone(2.8));
    expect(a.tag).toBe('hidden');
    expect(a.offerInSetup).toBe(false);
    expect(adviseModel(GEMMA_4_E2B, phone(2.8), { downloaded: true, optIn: { memory: true } }).usable).toBe(false);
  });

  it('already downloaded: usable, loads on its own, not offered again', () => {
    const a = adviseModel(GEMMA_4_E2B, phone(7.39), { downloaded: true });
    expect(a.offerInSetup).toBe(false);
    expect(a.usable).toBe(true);
    expect(a.autoLoad).toBe(true);
    expect(a.diskShortBytes).toBeNull();
  });

  it('disk: short by the download plus 500 MB; unknown leaves it to the download', () => {
    expect(adviseModel(GEMMA_4_E2B, phone(7.39, 2)).diskShortBytes).toBe(GEMMA_4_E2B.bytes + DISK_RESERVE_BYTES - 2e9);
    expect(adviseModel(GEMMA_4_E2B, phone(7.39, 20)).diskShortBytes).toBe(0);
    expect(adviseModel(GEMMA_4_E2B, phone(7.39, null)).diskShortBytes).toBeNull();
  });
});

describe('after the app closed while loading (Q20)', () => {
  const stops = (count: number) => ({ modelId: GEMMA_4_E2B.id, count });

  it('1 stop: still recommended and usable, but no loading without a tap', () => {
    const a = adviseModel(GEMMA_4_E2B, phone(7.39), { downloaded: true, interruption: stops(1) });
    expect(a.tag).toBe('recommended');
    expect(a.usable).toBe(true);
    expect(a.autoLoad).toBe(false);
    expect(a.stops).toBe(1);
  });

  it('2 in a row: not recommended here; can still be turned on by hand', () => {
    const a = adviseModel(GEMMA_4_E2B, phone(7.39), { downloaded: true, interruption: stops(2) });
    expect(a.tag).toBe('not_recommended');
    expect(a.needsConfirm).toBe('after_stops');
    expect(a.usable).toBe(false);
    expect(a.offerInSetup).toBe(false);
    const byHand = adviseModel(GEMMA_4_E2B, phone(7.39), {
      downloaded: true,
      interruption: stops(2),
      optIn: { afterStops: true },
    });
    expect(byHand.usable).toBe(true);
    expect(byHand.autoLoad).toBe(false);
  });

  it('a stop of another model does not count for this one', () => {
    const a = adviseModel(GEMMA_4_E2B, phone(7.39), {
      downloaded: true,
      interruption: { modelId: MEDGEMMA_2_E4B.id, count: 3 },
    });
    expect(a.tag).toBe('recommended');
    expect(a.autoLoad).toBe(true);
  });
});

describe('checkBeforeLoad', () => {
  it('needs the free memory, no low-memory flag, and no other big model resident', () => {
    expect(checkBeforeLoad(GEMMA_4_E2B, 'android', { availableBytes: 3 * GiB })).toEqual({ ok: true, unknown: false });
    const low = checkBeforeLoad(GEMMA_4_E2B, 'android', { availableBytes: 1.5 * GiB });
    expect(low.ok).toBe(false);
    expect(!low.ok && low.why).toBe('low_memory');
    expect(checkBeforeLoad(GEMMA_4_E2B, 'android', { availableBytes: 3 * GiB, lowMemory: true }).ok).toBe(false);
    expect(checkBeforeLoad(GEMMA_4_E2B, 'ios', { availableBytes: null })).toEqual({ ok: true, unknown: true });
    const busy = checkBeforeLoad(GEMMA_4_E2B, 'ios', { availableBytes: 5 * GiB }, MEDGEMMA_2_E4B.id);
    expect(!busy.ok && busy.why).toBe('other_model_loaded');
    expect(checkBeforeLoad(GEMMA_4_E2B, 'ios', { availableBytes: 5 * GiB }, GEMMA_4_E2B.id).ok).toBe(true);
    expect(checkBeforeLoad(MEDGEMMA_2_E4B, 'android', { availableBytes: 2.5 * GiB }).ok).toBe(false);
  });
});

describe('crash marker', () => {
  it('a marker left by a killed load counts stops; a clean load resets them', () => {
    const store = memoryStore();
    expect(takeInterruptedLoad(store)).toBeNull();
    markInFlight(store, GEMMA_4_E2B.id, 'load'); // app killed here
    expect(takeInterruptedLoad(store)).toEqual({ modelId: GEMMA_4_E2B.id, count: 1, phase: 'load' });
    expect(takeInterruptedLoad(store)).toBeNull(); // read once
    markInFlight(store, GEMMA_4_E2B.id, 'run'); // killed again, while writing
    expect(takeInterruptedLoad(store)).toEqual({ modelId: GEMMA_4_E2B.id, count: 2, phase: 'run' });
    expect(readInterruption(store)).toEqual({ modelId: GEMMA_4_E2B.id, count: 2 });
    markInFlight(store, GEMMA_4_E2B.id, 'load');
    clearInFlight(store); // this time the load finished
    expect(takeInterruptedLoad(store)).toBeNull();
    expect(readInterruption(store)).toBeNull();
  });

  it('a load that failed and returned keeps the run of stops', () => {
    const store = memoryStore();
    markInFlight(store, GEMMA_4_E2B.id, 'load');
    takeInterruptedLoad(store);
    markInFlight(store, GEMMA_4_E2B.id, 'load');
    clearInFlight(store, false);
    expect(readInterruption(store)).toEqual({ modelId: GEMMA_4_E2B.id, count: 1 });
  });

  it('a new stop takes back a by-hand "turn on anyway" (the memory choice stays)', () => {
    const store = memoryStore();
    writeOptIn(store, GEMMA_4_E2B.id, { memory: true, afterStops: true });
    markInFlight(store, GEMMA_4_E2B.id, 'load');
    takeInterruptedLoad(store);
    expect(readOptIn(store, GEMMA_4_E2B.id)).toEqual({ memory: true, afterStops: false });
    writeOptIn(store, GEMMA_4_E2B.id, {});
    expect(store.map.size).toBe(1); // only the stops count is left
  });

  it('ignores a marker it cannot read', () => {
    const store = memoryStore();
    store.set('on_device_llm.in_flight', 'not json');
    expect(takeInterruptedLoad(store)).toBeNull();
    expect(store.map.has('on_device_llm.in_flight')).toBe(false);
  });
});
