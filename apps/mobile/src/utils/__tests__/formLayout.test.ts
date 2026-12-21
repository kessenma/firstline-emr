// apps/mobile/src/utils/__tests__/formLayout.test.ts
import { formBottomPad, sheetHiddenBelow } from '../formLayout';
import { createMinimizedSheetsStore } from '../minimizedSheets';

describe('formBottomPad', () => {
  it('rests above the bottom chrome while the keyboard is down', () => {
    expect(
      formBottomPad({
        keyboardShown: false,
        keyboardOverlap: 0,
        restingInset: 92,
      }),
    ).toBe(92);
    // An overlap left over from the last keyboard never counts while it is down.
    expect(
      formBottomPad({
        keyboardShown: false,
        keyboardOverlap: 300,
        restingInset: 34,
      }),
    ).toBe(34);
  });

  it('rides on the keyboard while it is up: the chrome is under the keyboard then', () => {
    expect(
      formBottomPad({
        keyboardShown: true,
        keyboardOverlap: 310,
        restingInset: 92,
      }),
    ).toBe(310);
  });

  it('adds nothing where the system already made the room (measured overlap 0)', () => {
    expect(
      formBottomPad({
        keyboardShown: true,
        keyboardOverlap: 0,
        restingInset: 92,
        os: 'ios',
      }),
    ).toBe(0);
  });

  it('in an iPhone sheet leaves the room to the sheet, which lifts its content itself', () => {
    expect(
      formBottomPad({
        keyboardShown: true,
        keyboardOverlap: 336,
        restingInset: 34,
        inSheet: true,
        os: 'ios',
      }),
    ).toBe(0);
  });

  it('in an Android sheet makes the room itself (edge to edge: nothing is resized)', () => {
    expect(
      formBottomPad({
        keyboardShown: true,
        keyboardOverlap: 290,
        restingInset: 24,
        inSheet: true,
        os: 'android',
      }),
    ).toBe(290);
  });

  it('never goes negative or fractional', () => {
    expect(
      formBottomPad({
        keyboardShown: false,
        keyboardOverlap: 0,
        restingInset: -4,
      }),
    ).toBe(0);
    expect(
      formBottomPad({
        keyboardShown: true,
        keyboardOverlap: 12.6,
        restingInset: 0,
      }),
    ).toBe(13);
    expect(
      formBottomPad({
        keyboardShown: true,
        keyboardOverlap: NaN,
        restingInset: 0,
      }),
    ).toBe(0);
  });
});

describe('sheetHiddenBelow', () => {
  it('is how far the sheet sits below its highest position', () => {
    expect(sheetHiddenBelow(0)).toBe(0); // full height: the footer is on screen
    expect(sheetHiddenBelow(84.5)).toBe(84.5); // 90 % of a 845 pt container
    expect(sheetHiddenBelow(120, 20)).toBe(100);
  });

  it('is never negative (over-dragged above the top)', () => {
    expect(sheetHiddenBelow(-12)).toBe(0);
    expect(sheetHiddenBelow(NaN)).toBe(0);
  });
});

describe('minimized sheets store', () => {
  it('says whether any sheet is folded down and tells listeners once per change', () => {
    const store = createMinimizedSheetsStore();
    const listener = jest.fn();
    const off = store.subscribe(listener);
    expect(store.any()).toBe(false);
    store.set('a', true);
    store.set('a', true); // no change, no call
    store.set('b', true);
    store.set('a', false);
    expect(store.any()).toBe(true);
    store.set('b', false);
    expect(store.any()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(4);
    off();
    store.set('a', true);
    expect(listener).toHaveBeenCalledTimes(4);
  });
});
