// apps/mobile/src/services/memoryCacheCleanup.ts
//
// Media and messages kept in memory belong to the person signed in: emptied on sign-out
// and when the local data is cleared for someone else. Installed once, at app start.

import { sessionEvents } from './sessionEvents';
import { clearMediaMemoryCache } from './MediaService';
import { telegramMessageCache } from '../components/patient-chart/messaging/utils/telegramMessageCache';

let installed = false;

export function clearMemoryCaches(): void {
  clearMediaMemoryCache();
  telegramMessageCache.clearAll();
}

export function installMemoryCacheCleanup(): void {
  if (installed) return;
  installed = true;
  sessionEvents.onSignedOut(clearMemoryCaches);
  sessionEvents.onLocalDataCleared(clearMemoryCaches);
}
