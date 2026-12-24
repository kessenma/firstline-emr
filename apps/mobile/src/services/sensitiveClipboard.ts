// apps/mobile/src/services/sensitiveClipboard.ts
//
// One way to copy codes, links and secrets: copySensitive(text). On Android the native
// SensitiveClipboard module (SensitiveClipboardModule.kt) marks the clip sensitive, so
// Android 13 and later hide its text in the clipboard preview. On every platform the copy
// leaves the clipboard after a minute where the platform allows it (rules and their reasons:
// utils/sensitiveCopy.ts). Other copies keep using the clipboard library directly.

import { AppState, NativeModules, Platform, type AppStateStatus } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { SENSITIVE_COPY_MS, sensitiveCopyStep, type SensitiveCopyState } from '../utils/sensitiveCopy';
import { errorForLog } from '../utils/logSafe';

interface SensitiveClipboardNative {
  copy(text: string, copyId: string): Promise<boolean>;
  clearIfStill(copyId: string): Promise<boolean>;
}

/** After coming back to the front, wait this long: Android gives the window focus a little later. */
const FOCUS_SETTLE_MS = 500;

interface PendingCopy extends SensitiveCopyState {
  id: string;
  text: string;
}

let pending: PendingCopy | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let appStateWatched = false;
let copies = 0;

function nativeModule(): SensitiveClipboardNative | null {
  if (Platform.OS !== 'android') return null;
  const module = (NativeModules as Record<string, unknown>).SensitiveClipboard as SensitiveClipboardNative | undefined;
  return module && typeof module.copy === 'function' && typeof module.clearIfStill === 'function' ? module : null;
}

function schedule(ms: number): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    settle().catch(() => undefined);
  }, ms);
}

function onAppState(state: AppStateStatus): void {
  if (!pending) return;
  if (state === 'active') schedule(FOCUS_SETTLE_MS);
  else pending.leftApp = true;
}

/** Clear the pending copy if its time has come and the rules allow it. */
export async function settle(now: number = Date.now()): Promise<void> {
  const copy = pending;
  if (!copy) return;
  const native = nativeModule();
  const step = sensitiveCopyStep(copy, now, native !== null);
  if (step === 'wait') {
    // Timers don't run in the background; the next return to the front checks again.
    if (AppState.currentState === 'active') schedule(copy.copiedAt + SENSITIVE_COPY_MS - now);
    return;
  }
  if (step === 'clear-if-same-copy') {
    if (AppState.currentState !== 'active') return; // Android tells only the app in front.
    pending = null;
    try {
      await native!.clearIfStill(copy.id);
    } catch (error) {
      console.warn('[sensitiveClipboard] Could not clear the clipboard:', errorForLog(error));
    }
    return;
  }
  pending = null;
  if (step === 'forget') return;
  try {
    if ((await Clipboard.getString()) === copy.text) Clipboard.setString('');
  } catch (error) {
    console.warn('[sensitiveClipboard] Could not clear the clipboard:', errorForLog(error));
  }
}

/**
 * Copy a code, a link that grants access, backup codes or a secret: marked sensitive where
 * the platform has the mark, and taken off the clipboard after SENSITIVE_COPY_MS.
 */
export function copySensitive(text: string): void {
  copies += 1;
  const id = `${Date.now()}-${copies}`;
  const native = nativeModule();
  if (native) {
    native.copy(text, id).then(
      (written) => {
        if (!written) Clipboard.setString(text);
      },
      (error) => {
        console.warn('[sensitiveClipboard] Marked copy failed, copying plainly:', errorForLog(error));
        Clipboard.setString(text);
      },
    );
  } else {
    Clipboard.setString(text);
  }
  pending = { id, text, copiedAt: Date.now(), leftApp: false };
  if (!appStateWatched) {
    appStateWatched = true;
    AppState.addEventListener('change', onAppState);
  }
  schedule(SENSITIVE_COPY_MS);
}

/** Tests only: forget the pending copy and stop the timer. */
export function resetSensitiveClipboardForTests(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  pending = null;
}
