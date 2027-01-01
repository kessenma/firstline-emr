import {
  EXECUTORCH_DIR,
  LEGACY_LLAMA_KEYS,
  LLAMA_CLEANUP_DONE_KEY,
  isLlamaFile,
  removeLlamaLeftovers,
  type LlamaCleanupDeps,
} from '../speech/llamaLeftovers';

// Names as ExecuTorch's fetcher writes them (getFilenameFromUri of the v0.8.0 model URLs).
const LLAMA_FILES = [
  'huggingface.co_software-mansion_react-native-executorch-llama-3.2_resolve_v0.8.0_llama-3.2-1B_spinquant_llama3_2_spinquant.pte',
  'huggingface.co_software-mansion_react-native-executorch-llama-3.2_resolve_v0.8.0_tokenizer.json',
  'huggingface.co_software-mansion_react-native-executorch-llama-3.2_resolve_v0.8.0_tokenizer_config.json',
];
const KOKORO_FILES = [
  'huggingface.co_software-mansion_react-native-executorch-kokoro_resolve_v0.8.0_xnnpack_small_duration_predictor.pte',
  'huggingface.co_software-mansion_react-native-executorch-kokoro_resolve_v0.8.0_voices_af_heart.bin',
];

function fakeDeps(files: string[] | null, failOn: string[] = []) {
  const store = new Map<string, string>([['voice_dictation_llm_status', 'ready']]);
  let left = files ? [...files] : null;
  const unlinked: string[] = [];
  const deps: LlamaCleanupDeps = {
    documentsPath: '/docs',
    getFlag: (k) => store.get(k),
    setFlag: (k, v) => {
      store.set(k, v);
    },
    removeKey: (k) => {
      store.delete(k);
    },
    listDir: async (path) => {
      expect(path).toBe(`/docs/${EXECUTORCH_DIR}`);
      return left ? [...left] : null;
    },
    unlink: async (path) => {
      const name = path.slice(`/docs/${EXECUTORCH_DIR}/`.length);
      if (failOn.includes(name)) throw new Error('busy');
      unlinked.push(name);
      left = (left ?? []).filter((n) => n !== name);
    },
  };
  return { deps, store, unlinked, left: () => left };
}

describe('isLlamaFile', () => {
  it('matches the three Llama files and no Kokoro file', () => {
    expect(LLAMA_FILES.every(isLlamaFile)).toBe(true);
    expect(KOKORO_FILES.some(isLlamaFile)).toBe(false);
  });
  it('matches another release tag of the same model', () => {
    expect(
      isLlamaFile('huggingface.co_software-mansion_react-native-executorch-llama-3.2_resolve_v0.6.0_tokenizer.json'),
    ).toBe(true);
  });
});

describe('removeLlamaLeftovers', () => {
  it('deletes only the Llama files, clears its key and marks itself done', async () => {
    const f = fakeDeps([...LLAMA_FILES, ...KOKORO_FILES]);
    const result = await removeLlamaLeftovers(f.deps);
    expect(result).toEqual({ ran: true, removed: 3, failed: 0 });
    expect(f.unlinked.sort()).toEqual([...LLAMA_FILES].sort());
    expect(f.left()).toEqual(KOKORO_FILES);
    for (const key of LEGACY_LLAMA_KEYS) expect(f.store.has(key)).toBe(false);
    expect(f.store.get(LLAMA_CLEANUP_DONE_KEY)).toBe('done');
  });

  it('runs only once', async () => {
    const f = fakeDeps([...LLAMA_FILES]);
    await removeLlamaLeftovers(f.deps);
    const again = await removeLlamaLeftovers(f.deps);
    expect(again).toEqual({ ran: false, removed: 0, failed: 0 });
  });

  it('finishes when the folder was never created', async () => {
    const f = fakeDeps(null);
    expect(await removeLlamaLeftovers(f.deps)).toEqual({ ran: true, removed: 0, failed: 0 });
    expect(f.store.get(LLAMA_CLEANUP_DONE_KEY)).toBe('done');
  });

  it('tries again on the next start when a file could not be deleted', async () => {
    const f = fakeDeps([...LLAMA_FILES], [LLAMA_FILES[0]]);
    const first = await removeLlamaLeftovers(f.deps);
    expect(first).toEqual({ ran: true, removed: 2, failed: 1 });
    expect(f.store.has(LLAMA_CLEANUP_DONE_KEY)).toBe(false);
  });

  it('never throws when the folder cannot be read', async () => {
    const f = fakeDeps([]);
    f.deps.listDir = async () => {
      throw new Error('denied');
    };
    expect(await removeLlamaLeftovers(f.deps)).toEqual({ ran: true, removed: 0, failed: 1 });
    expect(f.store.has(LLAMA_CLEANUP_DONE_KEY)).toBe(false);
  });
});
