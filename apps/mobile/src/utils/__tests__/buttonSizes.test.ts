import { touchTarget } from '@firstline/shared/theme';
import {
  buttonBoxStyle,
  buttonHeight,
  buttonHitSlop,
  buttonIconSize,
  isIconSize,
  labelStyleName,
  sizeOf,
} from '../buttonSizes';

const SIZES = ['sm', 'md', 'lg', 'icon-sm', 'icon', 'icon-lg'] as const;

describe('button sizes (D8 phone column)', () => {
  it('heights: sm 36, md 44, lg 52 on iOS; md and icon 48 on Android', () => {
    expect(SIZES.map((s) => buttonHeight(s, 'ios'))).toEqual([36, 44, 52, 36, 44, 52]);
    expect(SIZES.map((s) => buttonHeight(s, 'android'))).toEqual([36, 48, 52, 36, 48, 52]);
  });

  it.each(SIZES)('%s reaches the touch target with its hitSlop (44 pt iOS, 48 dp Android)', (size) => {
    for (const [os, target] of [['ios', touchTarget.ios], ['android', touchTarget.android]] as const) {
      const slop = buttonHitSlop(size, os);
      expect(buttonHeight(size, os) + (slop?.top ?? 0) + (slop?.bottom ?? 0)).toBeGreaterThanOrEqual(target);
    }
  });

  it('only the small sizes carry a hitSlop', () => {
    expect(buttonHitSlop('sm', 'ios')).toEqual({ top: 4, bottom: 4, left: 4, right: 4 });
    expect(buttonHitSlop('icon-sm', 'android')).toEqual({ top: 6, bottom: 6, left: 6, right: 6 });
    expect(buttonHitSlop('md', 'ios')).toBeUndefined();
    expect(buttonHitSlop('lg', 'android')).toBeUndefined();
  });

  it('label sizes are a min height (big text grows the button); icon sizes are squares', () => {
    expect(buttonBoxStyle('md', 'ios')).toMatchObject({ minHeight: 44, paddingHorizontal: 16 });
    expect(buttonBoxStyle('md', 'ios').height).toBeUndefined();
    expect(buttonBoxStyle('icon', 'ios')).toMatchObject({ width: 44, height: 44 });
    expect(buttonBoxStyle('icon-lg', 'android')).toMatchObject({ width: 52, height: 52 });
  });

  it('labels: sm 13, md 15, lg 17 via typeStyles.buttonSm/Md/Lg', () => {
    expect(['sm', 'md', 'lg'].map((s) => labelStyleName(s as 'sm'))).toEqual(['buttonSm', 'buttonMd', 'buttonLg']);
  });

  it('icons: 16, 20 on the large sizes', () => {
    expect(SIZES.map(buttonIconSize)).toEqual([16, 16, 20, 16, 16, 20]);
  });

  it('the old size name `default` is md', () => {
    expect(sizeOf('default')).toBe('md');
    expect(buttonHeight('default', 'ios')).toBe(44);
    expect(isIconSize('icon')).toBe(true);
    expect(isIconSize('default')).toBe(false);
  });
});
