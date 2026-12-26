// Pins every phone colour to the value it had on main before lightColors/darkColors moved into
// @firstline/shared/theme (semantic.ts). colors.pinned.json was written from the old
// colors.ts. A failure here means a colour on the phone changed: if that is on purpose (the
// design-system colour phase), update the JSON in the same commit and say so.
import pinned from './colors.pinned.json';
import { lightColors, darkColors } from '../colors';
import { lightTheme, darkTheme } from '../theme';

describe('phone colours stay as they were on main', () => {
  test.each([
    ['light', lightColors, pinned.light],
    ['dark', darkColors, pinned.dark],
  ] as const)('%s: same keys, same values', (_mode, actual, expected) => {
    expect({ ...actual }).toEqual(expected);
    expect(Object.keys(actual)).toEqual(Object.keys(expected));
  });

  test('the pinned table is complete (51 colours per theme)', () => {
    expect(Object.keys(pinned.light)).toHaveLength(51);
    expect(Object.keys(pinned.dark)).toHaveLength(51);
  });

  test('createTheme hands the same colours to screens', () => {
    expect({ ...lightTheme.colors }).toEqual(pinned.light);
    expect({ ...darkTheme.colors }).toEqual(pinned.dark);
  });
});
