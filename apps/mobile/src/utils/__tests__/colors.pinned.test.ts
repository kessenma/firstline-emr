// Pins every phone colour to the value it had on main before lightColors/darkColors moved into
// @firstline/shared/theme (semantic.ts). colors.pinned.json was written from the old
// colors.ts. A failure here means a colour on the phone changed: if that is on purpose (the
// design-system colour phase), update the JSON in the same commit and say so.
//
// Intended changes since main (one line each):
// - `placeholder` added (design-system Phase 4, audit M2): #6b6b6b light, #8f8f8f dark, so input
//   placeholders reach 4.5:1; they were textTertiary (2.7:1 light, 3.2-4.2:1 dark).
// - Button roles added (design-system Phase 5d, D8): `primaryForeground`, `primaryText`,
//   `destructive`, `destructiveForeground`, `errorText`. New keys only; no old value changed.
// - Greyscale theme (design-system Phase 7, Kyle's Q1/Q29-Q31): every value moved to neutral
//   greys (near-black primary, near-white in dark; quiet grey secondary and accent; no navy,
//   cream or blue tint) and conventional status colours (green, amber, red, blue). `white` and
//   `black` no longer flip in dark mode; `navy` removed (no screen used it). New keys: `muted`,
//   `input`, `ring`, `accentForeground`, `destructiveHover`, and a foreground and a text colour
//   per status (`successForeground`, `successText`, ...). Values and contrast:
//   packages/shared/src/theme/semantic.ts and semantic.test.ts.
import pinned from './colors.pinned.json';
import { lightColors, darkColors } from '../colors';
import { lightTheme, darkTheme } from '../theme';

describe('phone colours are the pinned table', () => {
  test.each([
    ['light', lightColors, pinned.light],
    ['dark', darkColors, pinned.dark],
  ] as const)('%s: same keys, same values', (_mode, actual, expected) => {
    expect({ ...actual }).toEqual(expected);
    expect(Object.keys(actual)).toEqual(Object.keys(expected));
  });

  test('the pinned table is complete (67 colours per theme since Phase 7)', () => {
    expect(Object.keys(pinned.light)).toHaveLength(67);
    expect(Object.keys(pinned.dark)).toHaveLength(67);
  });

  test('createTheme hands the same colours to screens', () => {
    expect({ ...lightTheme.colors }).toEqual(pinned.light);
    expect({ ...darkTheme.colors }).toEqual(pinned.dark);
  });
});
