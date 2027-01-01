// apps/mobile/src/services/llamaCleanup.ts
// Runs utils/speech/llamaLeftovers once per install at app start (App.tsx): deletes the files of
// the removed on-phone Llama model so phones get the space back. react-native-fs is required
// lazily so suites that load this module don't need its native part.

import { storage } from '../utils/mmkv';
import { errorForLog } from '../utils/logSafe';
import { removeLlamaLeftovers, type LlamaCleanupResult } from '../utils/speech/llamaLeftovers';

type RNFS = typeof import('@dr.pogodin/react-native-fs');

export async function removeLlamaLeftoversOnce(): Promise<LlamaCleanupResult | null> {
  try {
    const fs: RNFS = require('@dr.pogodin/react-native-fs');
    const result = await removeLlamaLeftovers({
      documentsPath: fs.DocumentDirectoryPath,
      getFlag: (key) => storage.getString(key),
      setFlag: (key, value) => storage.set(key, value),
      removeKey: (key) => {
        storage.remove(key);
      },
      listDir: async (path) => {
        if (!(await fs.exists(path))) return null;
        return (await fs.readDir(path)).map((item) => item.name);
      },
      unlink: (path) => fs.unlink(path),
    });
    if (result.ran) {
      console.warn(
        `[LlamaCleanup] removed ${result.removed} old Llama file(s), ${result.failed} failed`,
      );
    }
    return result;
  } catch (err) {
    console.warn('[LlamaCleanup] skipped:', errorForLog(err));
    return null;
  }
}
