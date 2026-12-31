// apps/mobile/src/screens/user-profile/hooks/useMedGemmaOnDevice.ts
//
// MedGemma on this phone (docs/features/medgemma/on-device-d1.md): whether Settings shows the row
// (a test build, and 8 GB of memory or more), where the model file stands, Import from Files,
// Remove, and Try it on one patient. The model is unloaded when the screen closes and when the
// app goes to the background.

import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { TriageService, TriageSpecialtyFields } from '@firstline/shared/medgemma';
import { deviceBridge, onDeviceBetaEnabled } from '../../../services/medgemmaOnDevice/deviceBridge';
import { ON_DEVICE_WORDS, phoneCanRunMedGemma } from '../../../utils/medgemma/onDevice';

type Engine = typeof import('../../../services/medgemmaOnDevice/engine');
type Store = typeof import('../../../services/medgemmaOnDevice/modelStore');

// Required on first use, so llama.rn and the picker load only when someone opens the screen.
let engineModule: Engine | null = null;
const engine = (): Engine => (engineModule ??= require('../../../services/medgemmaOnDevice/engine') as Engine);
const store = (): Store => require('../../../services/medgemmaOnDevice/modelStore');
/** Unload only if the engine was ever loaded (closing Settings must not load llama.rn). */
const unloadIfUsed = () => (engineModule ? engineModule.unload() : Promise.resolve());

export type ModelState = 'unknown' | 'missing' | 'unchecked' | 'ready' | 'busy';

export interface TryResult {
  specialty: Awaited<ReturnType<Engine['run']>> | null;
  lookFirst: Awaited<ReturnType<Engine['run']>> | null;
  loadMs: number | null;
  appBytes: number | null;
  availableBytes: number | null;
}

/** Whether the Settings row shows: a test build on a phone with 8 GB or more. */
export function useMedGemmaOnDeviceRow(): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!onDeviceBetaEnabled()) return;
    let alive = true;
    deviceBridge
      .memory()
      .then((m) => alive && setVisible(phoneCanRunMedGemma(m)))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return visible;
}

export function useMedGemmaOnDevice(open: boolean) {
  const [state, setState] = useState<ModelState>('unknown');
  const [line, setLine] = useState<string | null>(null);
  const [result, setResult] = useState<TryResult | null>(null);
  const [running, setRunning] = useState(false);
  const alive = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const s = await store().modelStatus();
      if (alive.current) setState(s.state);
    } catch (e) {
      if (alive.current) setLine(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    if (open) void refresh();
    return () => {
      alive.current = false;
    };
  }, [open, refresh]);

  // Unload when the screen closes or the app leaves the foreground.
  useEffect(() => {
    if (open) return undefined;
    void unloadIfUsed();
    return undefined;
  }, [open]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') void unloadIfUsed();
    });
    return () => sub.remove();
  }, []);

  const importFile = useCallback(async () => {
    setState('busy');
    setLine(ON_DEVICE_WORDS.importing);
    try {
      const r = await store().importFromFiles();
      if (!r.ok && r.why === 'wrong_file') setLine(ON_DEVICE_WORDS.wrongFile);
      else setLine(null);
    } catch (e) {
      setLine(e instanceof Error ? e.message : String(e));
    }
    await refresh();
  }, [refresh]);

  const check = useCallback(async () => {
    setState('busy');
    setLine(ON_DEVICE_WORDS.checking);
    try {
      const r = await store().checkModel();
      setLine(r.ok ? null : ON_DEVICE_WORDS.wrongFile);
    } catch (e) {
      setLine(e instanceof Error ? e.message : String(e));
    }
    await refresh();
  }, [refresh]);

  const remove = useCallback(async () => {
    await unloadIfUsed();
    await store().removeModel();
    setResult(null);
    await refresh();
  }, [refresh]);

  const tryOn = useCallback(
    async (fields: TriageSpecialtyFields, specialties: readonly string[], service: TriageService) => {
      setRunning(true);
      setResult(null);
      try {
        const s = await store().modelStatus();
        if (s.state !== 'ready') {
          setState(s.state);
          return;
        }
        const e = engine();
        let loadMs: number | null = null;
        if (!e.isLoaded()) {
          setLine(ON_DEVICE_WORDS.loading);
          loadMs = (await e.load(s.path)).ms;
        }
        setLine(null);
        const specialty = await e.run('triage_specialty', fields, specialties, service);
        if (alive.current) setResult({ specialty, lookFirst: null, loadMs, appBytes: null, availableBytes: null });
        const lookFirst = await e.run('look_first', fields, specialties, service);
        const m = await e.phoneMemory().catch(() => null);
        if (alive.current) {
          setResult({ specialty, lookFirst, loadMs, appBytes: m?.appBytes ?? null, availableBytes: m?.availableBytes ?? null });
        }
      } catch (err) {
        const e = engine();
        if (err instanceof e.NotEnoughMemory) {
          setLine(err.check.why === 'too_small' ? ON_DEVICE_WORDS.tooSmall : ON_DEVICE_WORDS.lowMemory);
        } else {
          setLine(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (alive.current) setRunning(false);
      }
    },
    [],
  );

  return { state, line, result, running, importFile, check, remove, tryOn, refresh };
}
