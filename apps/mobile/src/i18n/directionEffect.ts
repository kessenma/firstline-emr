// apps/mobile/src/i18n/directionEffect.ts
//
// The one place that changes the app's direction and tells the person about it. What to do
// is decided in `direction.ts`; this file only does it.
//
// React Native stores `allowRTL` and `forceRTL` for the next start and reads them when the
// app starts, so nothing here moves a screen that is already drawn.
import { Alert, I18nManager } from 'react-native';
import type { Direction } from '@firstline/shared/i18n';
import { storage } from '../utils/mmkv';
import { DIRECTION_KEY, askedDirection, type DirectionStep } from './direction';

/** The direction this run started in. */
export function nativeIsRtl(): boolean {
  return I18nManager.isRTL === true;
}

/** What this app last asked React Native for; null when it never asked. */
export function readAskedDirection(): Direction | null {
  try {
    return askedDirection(storage.getString(DIRECTION_KEY));
  } catch {
    return null;
  }
}

/** The language is fully in use only after the app is closed and opened again. */
export function showReopenNotice(): void {
  Alert.alert('Close and reopen the app', 'The change of language is complete after that.');
}

/** Carries out a step from `decideDirection`. Returns true when the notice was shown. */
export function applyDirection(step: DirectionStep): boolean {
  if (step.set) {
    I18nManager.allowRTL(step.set.allowRTL);
    I18nManager.forceRTL(step.set.forceRTL);
  }
  if (step.record === null) storage.remove(DIRECTION_KEY);
  else if (step.record !== undefined) storage.set(DIRECTION_KEY, step.record);
  if (step.notice) showReopenNotice();
  return step.notice;
}
