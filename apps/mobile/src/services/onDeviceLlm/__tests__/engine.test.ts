// The generic on-phone model engine: memory check before every load, the crash marker around
// loads and jobs, one model at a time, unload after a job that was running.

jest.mock('react-native', () => ({
  AppState: { currentState: 'active', addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
}));

import { LoadRefused, OnDeviceLlmEngine, type EngineNative } from '../engine';
import { GEMMA_4_E2B, MEDGEMMA_2_E4B, type OnDeviceModel } from '../../../utils/onDeviceLlm/catalog';
import { MARKER_KEYS, readInterruption, type MarkerStore } from '../../../utils/onDeviceLlm/noteModelAdvice';

const GiB = 1024 ** 3;
const OTHER: OnDeviceModel = { ...MEDGEMMA_2_E4B, wired: true, loadNeedBytes: { ios: GiB, android: GiB } };

function setup(availableBytes: number | null = 4 * GiB) {
  const map = new Map<string, string>();
  const store: MarkerStore = { get: (k) => map.get(k) ?? null, set: (k, v) => void map.set(k, v), remove: (k) => void map.delete(k) };
  const markerDuringLoad: (string | undefined)[] = [];
  let finishRun: (() => void) | null = null;
  const native: EngineNative & { calls: string[] } = {
    calls: [],
    platform: () => 'android',
    memory: jest.fn(async () => ({ totalBytes: 8 * GiB, availableBytes, lowMemory: false, appBytes: 100 })),
    load: jest.fn(async (path: string) => {
      native.calls.push(`load ${path}`);
      markerDuringLoad.push(map.get(MARKER_KEYS.inFlight));
      return { initMs: 1200, backend: 'gpu' as const };
    }),
    run: jest.fn(
      () =>
        new Promise((resolve) => {
          native.calls.push('run');
          finishRun = () => resolve({ text: '{}', totalMs: 800, firstTokenMs: 100 });
        }),
    ),
    unload: jest.fn(async () => {
      native.calls.push('unload');
    }),
  };
  const engine = new OnDeviceLlmEngine(native, store);
  return { engine, native, map, store, markerDuringLoad, finish: () => finishRun?.() };
}

describe('OnDeviceLlmEngine', () => {
  beforeAll(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  it('loads once, with the marker set during the load and cleared after', async () => {
    const { engine, native, map, markerDuringLoad } = setup();
    const [a, b] = await Promise.all([engine.load(GEMMA_4_E2B, '/m/e2b'), engine.load(GEMMA_4_E2B, '/m/e2b')]);
    expect(a).toBe(b);
    expect(native.load).toHaveBeenCalledTimes(1);
    expect(JSON.parse(markerDuringLoad[0]!)).toEqual({ modelId: GEMMA_4_E2B.id, phase: 'load' });
    expect(map.has(MARKER_KEYS.inFlight)).toBe(false);
    expect(engine.getStatus()).toBe('ready');
    expect(engine.lastLoad?.backend).toBe('gpu');
    await engine.load(GEMMA_4_E2B, '/m/e2b');
    expect(native.load).toHaveBeenCalledTimes(1);
  });

  it('refuses a load when free memory is short, without touching the native side or the marker', async () => {
    const { engine, native, map } = setup(1 * GiB);
    await expect(engine.load(GEMMA_4_E2B, '/m/e2b')).rejects.toBeInstanceOf(LoadRefused);
    expect(native.load).not.toHaveBeenCalled();
    expect(map.size).toBe(0);
  });

  it('refuses while another part of the app holds a model', async () => {
    const { engine } = setup();
    engine.setHeldElsewhere(MEDGEMMA_2_E4B.id);
    await expect(engine.load(GEMMA_4_E2B, '/m/e2b')).rejects.toMatchObject({ check: { why: 'other_model_loaded' } });
  });

  it('keeps one model at a time: loading another unloads the first', async () => {
    const { engine, native } = setup();
    await engine.load(GEMMA_4_E2B, '/m/e2b');
    await engine.load(OTHER, '/m/other');
    expect(native.calls).toEqual(['load /m/e2b', 'unload', 'load /m/other']);
    expect(engine.loadedModelId()).toBe(OTHER.id);
  });

  it('a failed load clears the marker but keeps the run of stops', async () => {
    const { engine, native, map, store } = setup();
    map.set(MARKER_KEYS.stops, JSON.stringify({ modelId: GEMMA_4_E2B.id, count: 1 }));
    (native.load as jest.Mock).mockRejectedValueOnce(new Error('gpu and cpu failed'));
    await expect(engine.load(GEMMA_4_E2B, '/m/e2b')).rejects.toThrow('gpu and cpu failed');
    expect(map.has(MARKER_KEYS.inFlight)).toBe(false);
    expect(readInterruption(store)).toEqual({ modelId: GEMMA_4_E2B.id, count: 1 });
    expect(engine.getStatus()).toBe('idle');
  });

  it('marks a job in flight, and an unload asked for during the job waits for it', async () => {
    const { engine, native, map, finish } = setup();
    await engine.load(GEMMA_4_E2B, '/m/e2b');
    const job = engine.run(GEMMA_4_E2B, '', 'prompt', '{}', 256);
    await Promise.resolve();
    expect(JSON.parse(map.get(MARKER_KEYS.inFlight)!)).toEqual({ modelId: GEMMA_4_E2B.id, phase: 'run' });
    expect(engine.getStatus()).toBe('running');
    await engine.unload();
    expect(native.unload).not.toHaveBeenCalled();
    finish();
    await job;
    await Promise.resolve();
    expect(map.has(MARKER_KEYS.inFlight)).toBe(false);
    expect(native.unload).toHaveBeenCalledTimes(1);
  });

  it('will not run a model that is not loaded', async () => {
    const { engine } = setup();
    await expect(engine.run(GEMMA_4_E2B, '', 'p', '{}', 10)).rejects.toThrow('not loaded');
  });
});
