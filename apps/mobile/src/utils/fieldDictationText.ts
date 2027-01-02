// apps/mobile/src/utils/fieldDictationText.ts
//
// Text rules for the mic on a note form field (voice-dictation/useFieldMic.ts): what the
// field holds while the person speaks and after they stop. Dictation never replaces what is
// already in the field; it is added after it.

/**
 * The field's text with the spoken words added after what was there when the mic started.
 * Called with each live (partial) result, so the field shows the words as they come, and once
 * more with the final text. Empty speech leaves the field as it was.
 */
export function appendDictation(base: string, spoken: string): string {
  const words = spoken.trim();
  if (!words) return base;
  if (!base.trim()) return words;
  // A field ending in a space or a new line already has its gap.
  if (/\s$/.test(base)) return base + words;
  return `${base} ${words}`;
}

/**
 * The words of a finished session. The recognizer's final text is usually the fullest; when
 * it comes back empty (a stop right after a revision, an error) the last live result is used.
 * The longer one wins, like the other dictation modes (useFieldDictation).
 */
export function pickSpokenText(finalText: string | null | undefined, lastPartial: string): string {
  const final = (finalText ?? '').trim();
  const partial = lastPartial.trim();
  return partial.length > final.length ? partial : final;
}

/**
 * Whether the field changed under the mic for a reason other than the mic: the person typed,
 * or another filler wrote into it. `written` holds every text the mic itself wrote this session
 * (the form hands values back a render late, so an older write still counts as the mic's).
 */
export function editedByHand(value: string, written: ReadonlySet<string>, base: string): boolean {
  if (value === base) return false;
  return !written.has(value);
}
