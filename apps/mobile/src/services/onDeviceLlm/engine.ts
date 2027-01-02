// apps/mobile/src/services/onDeviceLlm/engine.ts
// Docs: https://docs.firstline.care/clinicians/mobile-app/notifications-calls-dictation/
// The generic on-phone language model engine (LiteRT-LM through native/NativeOnDeviceLlm.ts):
// load one model, run a job with a JSON schema, unload. Rules it keeps:
// - one big model at a time: loading another unloads the first; a model held elsewhere (later:
//   MedGemma's own screens) refuses the load;
// - the live free-memory check before every load (utils/onDeviceLlm/noteModelAdvice.ts);
// - the crash-while-loading marker set before every load and run, cleared after (board Q20);
// - unload when the app goes to the background, and when the caller is done (the Smart tab
//   closes). Callers: hooks/useNoteModel.ts (the dictation's Smart tab). MedGemma can call the
//   same engine later (its thread owns that change).
// The load and job timings are logged with console.warn, so release builds keep them in the
// device log for measurements; they carry numbers only, never patient text.

import { AppState, type AppStateStatus } from 'react-native';
import type { OnDeviceModel, OnDevicePlatform } from '../../utils/onDeviceLlm/catalog';
import {
  checkBeforeLoad,
  clearInFlight,
  markInFlight,
  type LoadCheck,
  type MarkerStore,
} from '../../utils/onDeviceLlm/noteModelAdvice';
import type { NativeLoadResult, NativeMemory, NativeRunResult } from '../../native/NativeOnDeviceLlm';

export interface EngineNative {
  platform(): OnDevicePlatform;
  memory(): Promise<NativeMemory | null>;
  load(modelPath: string, maxNumTokens: number): Promise<NativeLoadResult>;
  run(system: string, user: string, schemaJson: string, maxOutputTokens: number): Promise<NativeRunResult>;
  unload(): Promise<void>;
}

export class LoadRefused extends Error {
  constructor(public check: Extract<LoadCheck, { ok: false }>) {
    super(check.why === 'low_memory' ? 'Not enough free memory to load the model' : 'Another model is loaded');
    this.name = 'LoadRefused';
  }
}

export type EngineStatus = 'idle' | 'loading' | 'ready' | 'running';

export interface LoadInfo {
  modelId: string;
  initMs: number;
  backend: string;
  /** Free memory before the load (null: unknown). */
  availableBeforeBytes: number | null;
  /** The app's own memory after the load (null: unknown). */
  appBytesAfter: number | null;
}

export interface RunInfo extends NativeRunResult {
  /** The app's own memory right after the job (null: unknown). */
  appBytesAfter: number | null;
}

export class OnDeviceLlmEngine {
  private loadedId: string | null = null;
  private loadedPath: string | null = null;
  private pending: Promise<LoadInfo> | null = null;
  private status: EngineStatus = 'idle';
  private listeners = new Set<() => void>();
  private busy = 0;
  private unloadWhenIdle = false;
  /** A model another part of the app holds (MedGemma's engine); set by that owner. */
  private heldElsewhere: string | null = null;
  lastLoad: LoadInfo | null = null;

  constructor(private native: EngineNative, private store: MarkerStore) {}

  getStatus(): EngineStatus {
    return this.status;
  }

  loadedModelId(): string | null {
    return this.loadedId;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** For another on-phone model's owner: while set, this engine loads nothing. */
  setHeldElsewhere(modelId: string | null): void {
    this.heldElsewhere = modelId;
  }

  private setStatus(status: EngineStatus): void {
    if (this.status === status) return;
    this.status = status;
    this.listeners.forEach((l) => l());
  }

  /** Loads the model (once; a second call while loading waits for the same load). */
  load(model: OnDeviceModel, path: string): Promise<LoadInfo> {
    if (this.loadedId === model.id && this.loadedPath === path && this.lastLoad) {
      return Promise.resolve(this.lastLoad);
    }
    if (this.pending) return this.pending;
    this.pending = this.doLoad(model, path).finally(() => {
      this.pending = null;
    });
    return this.pending;
  }

  private async doLoad(model: OnDeviceModel, path: string): Promise<LoadInfo> {
    if (this.loadedId && this.loadedId !== model.id) await this.unload();
    const before = await this.native.memory();
    const check = checkBeforeLoad(
      model,
      this.native.platform(),
      { availableBytes: before?.availableBytes ?? null, lowMemory: before?.lowMemory },
      this.heldElsewhere,
    );
    if (!check.ok) throw new LoadRefused(check);
    this.setStatus('loading');
    markInFlight(this.store, model.id, 'load');
    try {
      const result = await this.native.load(path, model.maxNumTokens);
      clearInFlight(this.store, true);
      this.loadedId = model.id;
      this.loadedPath = path;
      const after = await this.native.memory();
      this.lastLoad = {
        modelId: model.id,
        initMs: result.initMs,
        backend: result.backend,
        availableBeforeBytes: before?.availableBytes ?? null,
        appBytesAfter: after?.appBytes ?? null,
      };
      console.warn(
        `[OnDeviceLlm] loaded ${model.id} on ${result.backend} in ${(result.initMs / 1000).toFixed(1)} s; app ${mb(after?.appBytes)}, free before ${mb(before?.availableBytes)}`,
      );
      this.setStatus('ready');
      if (AppState.currentState === 'background') void this.unload();
      return this.lastLoad;
    } catch (err) {
      // A load that failed and returned: the app didn't die, but the run of stops stays.
      clearInFlight(this.store, false);
      this.loadedId = null;
      this.loadedPath = null;
      this.setStatus('idle');
      throw err;
    }
  }

  /** One job on the loaded model. The marker covers the job too: a kill while writing counts. */
  async run(model: OnDeviceModel, system: string, user: string, schemaJson: string, maxOutputTokens: number): Promise<RunInfo> {
    if (this.loadedId !== model.id) throw new Error('The model is not loaded');
    this.busy += 1;
    this.setStatus('running');
    markInFlight(this.store, model.id, 'run');
    try {
      const result = await this.native.run(system, user, schemaJson, maxOutputTokens);
      const after = await this.native.memory();
      console.warn(
        `[OnDeviceLlm] ${model.id} job ${(result.totalMs / 1000).toFixed(1)} s, first token ${(result.firstTokenMs / 1000).toFixed(1)} s, ${result.prefillTokens ?? '?'} in / ${result.decodeTokens ?? '?'} out, ${result.decodeTokensPerSecond?.toFixed(1) ?? '?'} tok/s; app ${mb(after?.appBytes)}`,
      );
      return { ...result, appBytesAfter: after?.appBytes ?? null };
    } finally {
      clearInFlight(this.store, false);
      this.busy -= 1;
      if (this.busy === 0) {
        this.setStatus(this.loadedId ? 'ready' : 'idle');
        if (this.unloadWhenIdle) void this.unload();
      }
    }
  }

  /** Frees the model. During a job it waits for the job to end. */
  async unload(): Promise<void> {
    if (this.busy > 0) {
      this.unloadWhenIdle = true;
      return;
    }
    this.unloadWhenIdle = false;
    if (this.pending) {
      try {
        await this.pending;
      } catch {
        return;
      }
    }
    if (!this.loadedId) return;
    this.loadedId = null;
    this.loadedPath = null;
    await this.native.unload();
    this.setStatus('idle');
  }

  /** Unload when the app leaves the screen (iOS ends apps that hold gigabytes in the background). */
  watchAppState(): () => void {
    const sub = AppState.addEventListener('change', (next: AppStateStatus) => {
      if (next === 'background') void this.unload();
    });
    return () => sub.remove();
  }
}

function mb(bytes: number | null | undefined): string {
  return typeof bytes === 'number' && Number.isFinite(bytes) ? `${Math.round(bytes / 1048576)} MB` : '?';
}
