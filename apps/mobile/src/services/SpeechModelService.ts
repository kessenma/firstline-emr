// apps/mobile/src/services/SpeechModelService.ts
// Downloads, checks and keeps the TinyASR speech packs dictation uses
// (docs/features/voice-tinyasr-plan.md D4; board answers Q7, Q9: Hugging Face at a pinned
// revision, offered in Model downloads and first setup).
//
// Flow per file: download the .gz from Hugging Face (pinned revision) next to the model folder,
// check its size, then the native module checks the SHA-256 and unpacks it (zlib). A file that
// fails either check is deleted; nothing unchecked is ever loaded. Only file names are kept;
// paths are rebuilt from the documents directory each time (iOS moves the container on updates).

import {
  TINYASR_VAD,
  speechModelUrl,
  speechPackSpaceNeeded,
  type SpeechModelFile,
  type SpeechPack,
} from '@firstline/shared/media';
import { TinyAsr } from '../native/NativeTinyAsr';
import {
  SPEECH_MODELS_DIR,
  combinedProgress,
  speechDownloadErrorText,
  speechFilesToFetch,
  unpackedName,
} from '../utils/speech/speechPackFiles';
import { errorForLog } from '../utils/logSafe';

type RNFS = typeof import('@dr.pogodin/react-native-fs');
let _rnfs: RNFS | null = null;
function getRNFS(): RNFS {
  if (!_rnfs) _rnfs = require('@dr.pogodin/react-native-fs');
  return _rnfs!;
}

export type SpeechPackStatus = 'unknown' | 'missing' | 'downloading' | 'preparing' | 'ready' | 'error';

export interface SpeechPackState {
  status: SpeechPackStatus;
  /** 0-1 while downloading. */
  progress: number;
  error: string | null;
  /** Whether Silero VAD (shared by every pack) is on the phone. */
  vadReady: boolean;
}

const INITIAL: SpeechPackState = { status: 'unknown', progress: 0, error: null, vadReady: false };

class SpeechDownloadError extends Error {
  constructor(public code: string, message?: string) {
    super(message ?? code);
  }
}

class SpeechModelServiceImpl {
  private states = new Map<string, SpeechPackState>();
  private listeners = new Set<() => void>();
  private jobs = new Map<string, number>();
  private cancelled = new Set<string>();

  dir(): string {
    return `${getRNFS().DocumentDirectoryPath}/${SPEECH_MODELS_DIR}`;
  }

  pathOf(file: SpeechModelFile): string {
    return `${this.dir()}/${unpackedName(file)}`;
  }

  /** Absolute paths the native session loads. */
  paths(pack: SpeechPack): { modelPath: string; vadPath: string } {
    return { modelPath: this.pathOf(pack), vadPath: this.pathOf(TINYASR_VAD) };
  }

  getState(packId: string): SpeechPackState {
    return this.states.get(packId) ?? INITIAL;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private set(packId: string, change: Partial<SpeechPackState>): void {
    const before = this.getState(packId);
    const after = { ...before, ...change };
    if (
      before.status === after.status &&
      before.progress === after.progress &&
      before.error === after.error &&
      before.vadReady === after.vadReady
    ) {
      return; // unchanged: no listener runs (listeners may re-check and land here again)
    }
    this.states.set(packId, after);
    this.listeners.forEach((l) => l());
  }

  private async exists(file: SpeechModelFile): Promise<boolean> {
    try {
      return await getRNFS().exists(this.pathOf(file));
    } catch {
      return false;
    }
  }

  /** Reads what is on disk (call on mount). Leaves a running download alone. */
  async refresh(pack: SpeechPack): Promise<SpeechPackState> {
    const current = this.getState(pack.id);
    const [packReady, vadReady] = await Promise.all([this.exists(pack), this.exists(TINYASR_VAD)]);
    if (current.status === 'downloading' || current.status === 'preparing') {
      this.set(pack.id, { vadReady });
    } else if (packReady && vadReady) {
      this.set(pack.id, { status: 'ready', progress: 1, error: null, vadReady });
    } else {
      this.set(pack.id, {
        status: current.status === 'error' ? 'error' : 'missing',
        progress: 0,
        vadReady,
      });
    }
    return this.getState(pack.id);
  }

  async isReady(pack: SpeechPack): Promise<boolean> {
    return (await this.refresh(pack)).status === 'ready';
  }

  async download(pack: SpeechPack): Promise<void> {
    const state = this.getState(pack.id);
    if (state.status === 'downloading' || state.status === 'preparing') return;
    const rnfs = getRNFS();
    this.cancelled.delete(pack.id);
    try {
      await rnfs.mkdir(this.dir());
      const have = { pack: await this.exists(pack), vad: await this.exists(TINYASR_VAD) };
      const files = speechFilesToFetch(pack, have);
      if (files.length === 0) {
        this.set(pack.id, { status: 'ready', progress: 1, error: null, vadReady: true });
        return;
      }
      const info = await rnfs.getFSInfo();
      if (info.freeSpace < speechPackSpaceNeeded(pack, !have.vad)) {
        throw new SpeechDownloadError('NO_SPACE');
      }
      const total = files.reduce((sum, f) => sum + f.bytes, 0);
      let done = 0;
      this.set(pack.id, { status: 'downloading', progress: 0, error: null, vadReady: have.vad });
      for (const file of files) {
        const gzPath = `${this.dir()}/${file.file}`;
        await rnfs.unlink(gzPath).catch(() => undefined);
        const job = rnfs.downloadFile({
          fromUrl: speechModelUrl(file),
          toFile: gzPath,
          progressInterval: 250,
          progress: (p) => {
            this.set(pack.id, { progress: combinedProgress(done, p.bytesWritten, total) });
          },
        });
        this.jobs.set(pack.id, job.jobId);
        const result = await job.promise;
        this.jobs.delete(pack.id);
        if (this.cancelled.has(pack.id)) throw new SpeechDownloadError('CANCELLED');
        if (result.statusCode !== 200 || result.bytesWritten !== file.bytes) {
          await rnfs.unlink(gzPath).catch(() => undefined);
          throw new SpeechDownloadError('HTTP', `status ${result.statusCode}, ${result.bytesWritten} bytes`);
        }
        this.set(pack.id, { status: 'preparing' });
        try {
          await TinyAsr.prepareModel(gzPath, file.sha256, this.pathOf(file));
        } catch (err: any) {
          throw new SpeechDownloadError(err?.code ?? 'UNPACK_FAILED', err?.message);
        }
        done += file.bytes;
        this.set(pack.id, {
          status: 'downloading',
          progress: combinedProgress(done, 0, total),
          vadReady: file === TINYASR_VAD ? true : this.getState(pack.id).vadReady,
        });
      }
      this.set(pack.id, { status: 'ready', progress: 1, error: null, vadReady: true });
    } catch (err: any) {
      this.jobs.delete(pack.id);
      const code = err instanceof SpeechDownloadError ? err.code : undefined;
      console.warn('[SpeechModelService] download failed:', code ?? 'unknown', errorForLog(err));
      const vadReady = await this.exists(TINYASR_VAD);
      this.set(pack.id, {
        status: code === 'CANCELLED' ? 'missing' : 'error',
        progress: 0,
        error: code === 'CANCELLED' ? null : speechDownloadErrorText(code),
        vadReady,
      });
    }
  }

  cancel(pack: SpeechPack): void {
    const job = this.jobs.get(pack.id);
    this.cancelled.add(pack.id);
    if (job !== undefined) getRNFS().stopDownload(job);
  }

  /** Deletes a pack. The VAD stays while another pack still needs it. */
  async remove(pack: SpeechPack, otherPacksReady: boolean): Promise<void> {
    const rnfs = getRNFS();
    await TinyAsr.releaseModel();
    await rnfs.unlink(this.pathOf(pack)).catch(() => undefined);
    if (!otherPacksReady) await rnfs.unlink(this.pathOf(TINYASR_VAD)).catch(() => undefined);
    await this.refresh(pack);
  }

  /** Bytes the pack's files take on disk now. */
  async sizeOnDisk(pack: SpeechPack): Promise<number> {
    let total = 0;
    for (const file of [pack, TINYASR_VAD]) {
      try {
        total += Number((await getRNFS().stat(this.pathOf(file))).size);
      } catch {
        // not there
      }
    }
    return total;
  }
}

export const SpeechModelService = new SpeechModelServiceImpl();
