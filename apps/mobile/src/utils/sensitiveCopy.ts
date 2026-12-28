// apps/mobile/src/utils/sensitiveCopy.ts
//
// When a sensitive copy (a link code, a reset link, backup codes, a temporary code, a
// two-step secret) leaves the clipboard. Pure, so tested; services/sensitiveClipboard.ts
// does the copying and the clearing.
//
// After SENSITIVE_COPY_MS, at the first moment the app is in front:
// - Android (native module): cleared if the clipboard still holds that same copy, which the
//   module tells by an id on the clip, without reading the text;
// - iOS, or Android without the module: cleared only if the app stayed in front since the
//   copy, so the clipboard can only hold the app's own copy and reading it back asks nothing;
//   it is cleared when the text is still the same. After a visit to another app it is left.

/** How long a sensitive copy stays on the clipboard. */
export const SENSITIVE_COPY_MS = 60_000;

export interface SensitiveCopyState {
  copiedAt: number;
  /** The app went to the background (or inactive) at least once since the copy. */
  leftApp: boolean;
}

export type SensitiveCopyStep =
  /** Not yet time. */
  | 'wait'
  /** Ask the native module to clear the clipboard if it still holds this copy. */
  | 'clear-if-same-copy'
  /** Read the clipboard back and clear it if the text is the one copied. */
  | 'clear-if-same-text'
  /** Leave the clipboard alone and forget the copy. */
  | 'forget';

export function sensitiveCopyStep(
  copy: SensitiveCopyState,
  now: number,
  hasNativeCheck: boolean,
): SensitiveCopyStep {
  if (now - copy.copiedAt < SENSITIVE_COPY_MS) return 'wait';
  if (hasNativeCheck) return 'clear-if-same-copy';
  return copy.leftApp ? 'forget' : 'clear-if-same-text';
}
