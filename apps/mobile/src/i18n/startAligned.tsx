// apps/mobile/src/i18n/startAligned.tsx
//
// Text that fills its row stood on the left in Arabic while the boxes around it mirrored
// (docs/features/languages, testing.md → first simulator pass, open item 3).
//
// Why: a `Text` or `TextInput` with no `textAlign` of its own is drawn with iOS's "natural"
// alignment, and natural follows the languages the app declares to iOS, not the direction
// React Native runs in. The app declares English only, so natural stays left. An alignment
// that is written out is different: React Native itself turns `left` into the starting edge
// of a right-to-left run (and `right` into the far edge).
//
// So in a right-to-left run, and only there, every `Text` and `TextInput` gets
// `textAlign: 'left'` in front of its own style. A style that names an alignment (centred
// titles, numbers on the far edge) still wins, and a row held left to right with `keepsLtr()`
// keeps its text on the left, because React Native turns nothing inside it.
//
// It is done once, where `react-native` hands out the two components, instead of in each of
// the roughly 270 files that draw text. English and German runs are not touched at all, and
// nothing happens under jest. If React Native ever stops handing its components out this
// way, the call does nothing and the text is back on the left: no screen breaks.
//
// Declaring Arabic to iOS (a native change, Phase 6) would make "natural" right by itself;
// this file can go then.
import React from 'react';
import type { TextStyle } from 'react-native';
import { runsRightToLeft } from './neverMirrors';

/** React Native reads `left` on a `Text` as the starting edge in a right-to-left run. */
const START: TextStyle = { textAlign: 'left' };
/**
 * It does not turn the alignment of a `TextInput` (seen on the simulator: with `left`, what is
 * typed and the placeholder stayed on the left under a label on the right). There the edge
 * is named as it is.
 */
const INPUT_START: TextStyle = { textAlign: 'right' };

let done = false;

/** Whether text is being put on its starting edge in this run. */
export function textStartsAtTheStart(): boolean {
  return done;
}

/**
 * Call once while the app loads, before the first screen is drawn. Does nothing in a
 * left-to-right run. Returns whether the two components were replaced.
 */
export function alignTextToStart(): boolean {
  if (done || !runsRightToLeft()) return done;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const RN = require('react-native');
    const wrapped: Record<string, unknown> = {};
    for (const name of ['Text', 'TextInput'] as const) {
      const Original = RN[name];
      if (!Original) return false;
      const Wrapped = React.forwardRef<unknown, { style?: unknown }>((props, ref) =>
        React.createElement(Original, { ...props, ref, style: [name === 'TextInput' ? INPUT_START : START, props.style] }),
      );
      Wrapped.displayName = name;
      // `TextInput.State` (which field has the keyboard) is read by other code.
      if (Original.State) (Wrapped as unknown as { State: unknown }).State = Original.State;
      wrapped[name] = Wrapped;
    }
    for (const name of Object.keys(wrapped)) {
      Object.defineProperty(RN, name, { configurable: true, enumerable: true, get: () => wrapped[name] });
    }
    done = RN.Text === wrapped.Text && RN.TextInput === wrapped.TextInput;
  } catch {
    done = false;
  }
  return done;
}
