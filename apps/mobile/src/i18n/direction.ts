// apps/mobile/src/i18n/direction.ts
//
// Left to right or right to left: the decision, as a pure function. The calls it leads to
// (React Native's I18nManager, the "close and reopen" notice) are made in one place,
// `directionEffect.ts`.
//
// React Native reads its direction when the app starts. `forceRTL` and `allowRTL` only
// store a wish for the next start, so a change of direction needs the app closed and
// opened again. What each platform does by itself, and every case, is in
// `__tests__/direction.test.ts`.
import type { Direction } from '@firstline/shared/i18n';

/** MMKV: the direction this app last asked React Native for. Absent while it never asked. */
export const DIRECTION_KEY = 'ui_direction_asked';

export interface DirectionInput {
  /**
   * The app sets the direction itself: true in a build that looks its text up. False in an
   * English-only build, which leaves React Native as it is on `main`.
   */
  managed: boolean;
  /** The direction of the language in use. */
  wanted: Direction;
  /** The direction this run started in (`I18nManager.isRTL`). */
  nativeRtl: boolean;
  /** What this app last asked for (the stored `DIRECTION_KEY`), null when it never asked. */
  asked: Direction | null;
  /** At app start, or right after the person picked a language. */
  when: 'start' | 'pick';
}

export interface DirectionStep {
  /** What to tell React Native for the next start; null leaves it alone. */
  set: { allowRTL: boolean; forceRTL: boolean } | null;
  /** The new stored `DIRECTION_KEY`: a direction, null to remove it, undefined to leave it. */
  record: Direction | null | undefined;
  /** Show "Close and reopen the app": this run's direction is not the language's. */
  notice: boolean;
}

const NOTHING: DirectionStep = { set: null, record: undefined, notice: false };

/** A stored `DIRECTION_KEY` as a direction; anything else counts as never asked. */
export function askedDirection(raw: unknown): Direction | null {
  return raw === 'rtl' || raw === 'ltr' ? raw : null;
}

export function decideDirection(input: DirectionInput): DirectionStep {
  const { managed, wanted, nativeRtl, asked, when } = input;

  if (!managed) {
    // An English-only build. A phone that never asked is never touched. One that did (it
    // ran a build with languages before) gets React Native's own defaults back, quietly.
    if (asked === null) return NOTHING;
    return { set: { allowRTL: true, forceRTL: false }, record: null, notice: false };
  }

  const wantedRtl = wanted === 'rtl';
  const differs = nativeRtl !== wantedRtl;
  // Both switches follow the app's language: an Arabic phone does not mirror an English
  // app, and an English phone mirrors an Arabic one.
  const set = { allowRTL: wantedRtl, forceRTL: wantedRtl };

  if (when === 'pick') {
    // Always say it again: an earlier pick in this run may have asked for the other side.
    return { set, record: wanted, notice: differs };
  }

  if (asked === wanted) {
    // Asked before. If this run still started the other way the wish did not hold (the app
    // was killed before it was written, or the platform does not follow): ask once more,
    // without a notice, so nobody is told to reopen at every start.
    return differs ? { set, record: undefined, notice: false } : NOTHING;
  }
  // The first start with this language, or the language changed without a pick (the
  // device's language, or a server that stopped offering the chosen one).
  return { set, record: wanted, notice: differs };
}
