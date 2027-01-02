// apps/mobile/src/services/onDeviceLlm/noteModelService.ts
// Docs: https://docs.firstline.care/clinicians/mobile-app/notifications-calls-dictation/
// The note model on this phone (Model downloads -> "Note sorting"; board voice-tinyasr Q13, Q17):
// download Google's file from the pinned Hugging Face revision, check size and SHA-256, keep it
// out of backups, delete it; read the phone's memory and free disk for the advice.
//
// Flow: download to `<file>.part` next to the model folder, check its size, hash it natively
// (streamed), and only then move it into place. A file that fails either check is deleted;
// nothing unchecked is ever loaded. Paths are rebuilt from the documents directory each time (iOS
// moves the container on updates). The download is not resumable: a broken download starts over.

import { Platform } from 'react-native';
import { OnDeviceLlm } from '../../native/NativeOnDeviceLlm';
import {
  GEMMA_4_E2B,
  ON_DEVICE_MODELS_DIR,
  modelDownloadUrl,
  type OnDeviceModel,
} from '../../utils/onDeviceLlm/catalog';
import {
  DISK_RESERVE_BYTES,
  readInterruption,
  readOptIn,
  writeOptIn,
  type ModelOptIn,
  type PhoneFacts,
} from '../../utils/onDeviceLlm/noteModelAdvice';
import { noteModelErrorText } from '../../utils/onDeviceLlm/noteModelText';
import { markerStore } from './markerStore';
import { errorForLog } from '../../utils/logSafe';

type RNFS = typeof import('@dr.pogodin/react-native-fs');
let _rnfs: RNFS | null = null;
function getRNFS(): RNFS {
  if (!_rnfs) _rnfs = require('@dr.pogodin/react-native-fs');
  return _rnfs!;
}

export type NoteModelStatus = 'unknown' | 'missing' | 'downloading' | 'checking' | 'ready' | 'error';

export interface NoteModelState {
  status: NoteModelStatus;
  /** 0-1 while downloading. */
  progress: number;
  error: string | null;
  /** The phone's total memory and free disk, once read. */
  facts: PhoneFacts | null;
}

class DownloadError extends Error {
  constructor(public code: string, message?: string) {
    super(message ?? code);
  }
}

class NoteModelServiceImpl {
  readonly model: OnDeviceModel = GEMMA_4_E2B;
  private state: NoteModelState = { status: 'unknown', progress: 0, error: null, facts: null };
  private listeners = new Set<() => void>();
  private jobId: number | null = null;
  private cancelled = false;
  private version = 0;

  dir(): string {
    return `${getRNFS().DocumentDirectoryPath}/${ON_DEVICE_MODELS_DIR}`;
  }

  path(): string {
    return `${this.dir()}/${this.model.file}`;
  }

  getState(): NoteModelState {
    return this.state;
  }

  /** Bumps on every change to state, opt-ins or stops, so hooks re-read them. */
  getVersion(): number {
    return this.version;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    this.version += 1;
    this.listeners.forEach((l) => l());
  }

  private set(change: Partial<NoteModelState>): void {
    this.state = { ...this.state, ...change };
    this.notify();
  }

  optIn(): ModelOptIn {
    return readOptIn(markerStore, this.model.id);
  }

  setOptIn(change: ModelOptIn): void {
    writeOptIn(markerStore, this.model.id, { ...this.optIn(), ...change });
    this.notify();
  }

  interruption() {
    return readInterruption(markerStore);
  }

  /** Reads what is on disk and the phone's facts (call on mount). Leaves a running download alone. */
  async refresh(): Promise<NoteModelState> {
    const facts = await this.readFacts();
    if (this.state.status === 'downloading' || this.state.status === 'checking') {
      this.set({ facts });
      return this.state;
    }
    let ready = false;
    try {
      const rnfs = getRNFS();
      if (await rnfs.exists(this.path())) {
        ready = Number((await rnfs.stat(this.path())).size) === this.model.bytes;
      }
    } catch {
      ready = false;
    }
    this.set({
      facts,
      status: ready ? 'ready' : this.state.status === 'error' ? 'error' : 'missing',
      progress: ready ? 1 : 0,
    });
    return this.state;
  }

  isReadySync(): boolean {
    return this.state.status === 'ready';
  }

  private async readFacts(): Promise<PhoneFacts | null> {
    const memory = await OnDeviceLlm.memory();
    let freeDiskBytes: number | null = null;
    try {
      freeDiskBytes = Number((await getRNFS().getFSInfo()).freeSpace);
    } catch {
      freeDiskBytes = null;
    }
    if (!memory || !memory.totalBytes) return null;
    return { platform: Platform.OS === 'ios' ? 'ios' : 'android', totalBytes: memory.totalBytes, freeDiskBytes };
  }

  async download(): Promise<void> {
    if (this.state.status === 'downloading' || this.state.status === 'checking') return;
    const url = modelDownloadUrl(this.model);
    if (!url) return;
    const rnfs = getRNFS();
    const part = `${this.path()}.part`;
    this.cancelled = false;
    try {
      // The folder stays out of iCloud and computer backups on iOS (services/backupExclusion.ts).
      await rnfs.mkdir(this.dir(), Platform.OS === 'ios' ? { NSURLIsExcludedFromBackupKey: true } : undefined);
      const info = await rnfs.getFSInfo();
      if (Number(info.freeSpace) < this.model.bytes + DISK_RESERVE_BYTES) throw new DownloadError('NO_SPACE');
      await rnfs.unlink(part).catch(() => undefined);
      this.set({ status: 'downloading', progress: 0, error: null });
      const started = Date.now();
      const job = rnfs.downloadFile({
        fromUrl: url,
        toFile: part,
        progressInterval: 500,
        background: true,
        discretionary: false,
        progress: (p) => {
          this.set({ progress: Math.max(0, Math.min(1, p.bytesWritten / this.model.bytes)) });
        },
      });
      this.jobId = job.jobId;
      const result = await job.promise;
      this.jobId = null;
      if (this.cancelled) throw new DownloadError('CANCELLED');
      if (result.statusCode !== 200 || Number(result.bytesWritten) !== this.model.bytes) {
        throw new DownloadError('HTTP', `status ${result.statusCode}, ${result.bytesWritten} bytes`);
      }
      const downloadMs = Date.now() - started;
      this.set({ status: 'checking' });
      const hashStarted = Date.now();
      const sha = await OnDeviceLlm.sha256File(part);
      if (sha.toLowerCase() !== this.model.sha256) throw new DownloadError('CHECKSUM_MISMATCH');
      await rnfs.unlink(this.path()).catch(() => undefined);
      await rnfs.moveFile(part, this.path());
      console.warn(
        `[OnDeviceLlm] note model downloaded in ${Math.round(downloadMs / 1000)} s, checked in ${Math.round((Date.now() - hashStarted) / 1000)} s`,
      );
      this.set({ status: 'ready', progress: 1, error: null });
    } catch (err: any) {
      this.jobId = null;
      await rnfs.unlink(part).catch(() => undefined);
      const code = err instanceof DownloadError ? err.code : undefined;
      console.warn('[OnDeviceLlm] note model download failed:', code ?? 'unknown', errorForLog(err));
      this.set({
        status: code === 'CANCELLED' ? 'missing' : 'error',
        progress: 0,
        error: code === 'CANCELLED' ? null : noteModelErrorText(code),
      });
    }
  }

  cancel(): void {
    this.cancelled = true;
    if (this.jobId !== null) getRNFS().stopDownload(this.jobId);
  }

  /** Deletes the model (the engine unloads it first). */
  async remove(unload: () => Promise<void>): Promise<void> {
    await unload();
    const rnfs = getRNFS();
    await rnfs.unlink(this.path()).catch(() => undefined);
    await rnfs.unlink(`${this.path()}.part`).catch(() => undefined);
    this.set({ status: 'missing', progress: 0, error: null });
    await this.refresh();
  }
}

export const NoteModelService = new NoteModelServiceImpl();
