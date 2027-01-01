// apps/mobile/src/utils/speech/llamaLeftovers.ts
// Docs: https://docs.firstline.care/clinicians/mobile-app/notifications-calls-dictation/
// One-time cleanup of the removed on-phone Llama 3.2 1B (Smart extraction and proofreading in
// dictation, docs/features/voice-tinyasr-plan.md "Removed: on-phone Llama"). ExecuTorch's
// resource fetcher kept its files in <documents>/react-native-executorch/, named after their
// download address; the Kokoro voice-prompt files live in the same folder and stay. Pure: the
// file system and the key-value store come in as `LlamaCleanupDeps` (services/llamaCleanup.ts).

/** Set once the cleanup has run to the end; later starts skip it. */
export const LLAMA_CLEANUP_DONE_KEY = 'voice_llama_removed_v1';

/** MMKV keys the Llama download used ('ready' once downloaded). */
export const LEGACY_LLAMA_KEYS: readonly string[] = ['voice_dictation_llm_status'];

/** ExecuTorch's download folder, under the app's documents folder. */
export const EXECUTORCH_DIR = 'react-native-executorch';

/**
 * Whether a file in the ExecuTorch folder belongs to the Llama 3.2 model: the fetcher names a file
 * after its URL with every character outside [A-Za-z0-9._-] as "_", so the model, tokenizer and
 * tokenizer config all hold "react-native-executorch-llama-3.2_" (any release tag).
 */
export function isLlamaFile(name: string): boolean {
  return name.includes('react-native-executorch-llama-3.2_');
}

export interface LlamaCleanupDeps {
  documentsPath: string;
  getFlag(key: string): string | undefined;
  setFlag(key: string, value: string): void;
  removeKey(key: string): void;
  /** File names in a folder, or null when the folder isn't there. */
  listDir(path: string): Promise<string[] | null>;
  unlink(path: string): Promise<void>;
}

export interface LlamaCleanupResult {
  /** False when an earlier start already finished it. */
  ran: boolean;
  removed: number;
  failed: number;
}

/**
 * Delete the Llama files and keys once. Marks itself done only when nothing failed, so a file
 * that couldn't be deleted is tried again on the next start. Never throws.
 */
export async function removeLlamaLeftovers(deps: LlamaCleanupDeps): Promise<LlamaCleanupResult> {
  if (deps.getFlag(LLAMA_CLEANUP_DONE_KEY) === 'done') return { ran: false, removed: 0, failed: 0 };
  let removed = 0;
  let failed = 0;
  const dir = `${deps.documentsPath}/${EXECUTORCH_DIR}`;
  let names: string[] | null = null;
  try {
    names = await deps.listDir(dir);
  } catch {
    failed += 1;
  }
  for (const name of names ?? []) {
    if (!isLlamaFile(name)) continue;
    try {
      await deps.unlink(`${dir}/${name}`);
      removed += 1;
    } catch {
      failed += 1;
    }
  }
  for (const key of LEGACY_LLAMA_KEYS) deps.removeKey(key);
  if (failed === 0) deps.setFlag(LLAMA_CLEANUP_DONE_KEY, 'done');
  return { ran: true, removed, failed };
}
