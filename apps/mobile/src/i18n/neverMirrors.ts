// apps/mobile/src/i18n/neverMirrors.ts
//
// What keeps its left-to-right order on a right-to-left screen (docs/features/languages,
// contract.md → Values that never change with the language). React Native mirrors every row
// when the app runs right to left; these two helpers take single parts out of that.
//
//   keepsLtr()          a row that is one clinical value: a number field with its unit, the two
//                       numbers of a blood pressure, feet and inches. Mirrored, `120 / 80 mmHg`
//                       is drawn as `mmHg 80 / 120`.
//   scrollsUpright()    a scroll view that went wrong when mirrored. Seen on an iOS simulator in
//                       Arabic: a bottom sheet's body was empty once the sheet grew to full
//                       height, and the chart's sideways tab strip opened on its last tabs and
//                       was empty after a redraw. Why was not found; React Native turns a
//                       right-to-left scroll view around and counts its sideways position from
//                       the other edge, which is the likely place. The scroll view stays left
//                       to right (`outer`) and its content is set right to left again (`inner`).
//                       A sideways strip takes `outer` only, so it keeps the English order.
//
// Both answer `undefined` in a left-to-right run, so English and German screens get no new style.
import { I18nManager, type ViewStyle } from 'react-native';

/** The direction this run draws in. React Native fixes it when the app starts. */
export function runsRightToLeft(): boolean {
  try {
    return I18nManager.isRTL === true;
  } catch {
    return false;
  }
}

const LTR: ViewStyle = { direction: 'ltr' };
const RTL: ViewStyle = { direction: 'rtl' };

/** Style for a row that must read left to right in every language. */
export function keepsLtr(): ViewStyle | undefined {
  return runsRightToLeft() ? LTR : undefined;
}

/** Styles for a scroll view (`outer`) and its content (`inner`) that must not be mirrored as a scroll view. */
export function scrollsUpright(): { outer: ViewStyle; inner: ViewStyle } | undefined {
  return runsRightToLeft() ? { outer: LTR, inner: RTL } : undefined;
}

const TURNED: ViewStyle = { transform: [{ scaleX: -1 }] };

/**
 * Style for an icon that points along the reading direction: back, forward, send. In a
 * right-to-left run it is turned to point the other way. Icons that are things (a phone, a
 * clock, a pill) never take it.
 */
export function turnsWithDirection(): ViewStyle | undefined {
  return runsRightToLeft() ? TURNED : undefined;
}

/**
 * The items of a sideways strip that sits in a left-to-right scroll view (`scrollsUpright().outer`),
 * in the order to draw them: reversed in a right-to-left run, so the first item is at the
 * right edge. The strip then has to open on its far end (`scrollToEnd`).
 */
export function inReadingOrder<T>(items: readonly T[]): T[] {
  return runsRightToLeft() ? [...items].reverse() : [...items];
}
