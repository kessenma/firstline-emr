import React from 'react';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { contrastRatio } from '@firstline/shared/org';
import { radius } from '@firstline/shared/theme';
import { lightColors, darkColors } from '../../../utils/colors';
import { buttonIntents, type ButtonVariant } from '../../../utils/buttonColors';
import { Button } from '../Button';

// These suites check the bundled Inter faces (Phase 6), so they take the flag explicitly; the
// app default is off (Q33), covered by TextSystemFaces.test.tsx.
jest.mock('@firstline/shared/theme', () => ({
  ...jest.requireActual('@firstline/shared/theme'),
  nativeFontsBundled: true,
}));

// The Button reads its colors from the theme; swap the theme per test.
let mockColors: Record<string, string> = lightColors;
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => mockColors,
}));

const VARIANTS: ButtonVariant[] = [...buttonIntents, 'default'];

/** The label colour and the button's own box as the Button renders them. */
function rendered(el: React.ReactElement, label = 'Save') {
  const r = render(React.cloneElement(el as React.ReactElement<{ testID?: string }>, { testID: 'btn' }));
  const text = StyleSheet.flatten(r.getByText(label).props.style);
  // The host view Pressable draws: style already resolved for the unpressed state.
  const host = r.getByTestId('btn');
  const box = StyleSheet.flatten(host.props.style);
  return { text, box, pressable: host.props, r };
}

afterEach(() => {
  mockColors = lightColors;
});

describe('Button contrast, every intent, both themes (rendered)', () => {
  for (const [name, colors] of Object.entries({ light: lightColors, dark: darkColors })) {
    const surfaces = [
      colors.background, colors.backgroundSecondary, colors.surface,
      colors.surfaceSecondary, colors.surfaceTertiary,
    ];
    for (const disabled of [false, true]) {
      it(`${name}${disabled ? ' disabled' : ''}: every label reaches 4.5:1 on what is behind it`, () => {
        mockColors = colors;
        const low: string[] = [];
        for (const v of VARIANTS) {
          const { text, box, r } = rendered(<Button variant={v} disabled={disabled}>Save</Button>);
          const behind = box.backgroundColor === 'transparent' ? surfaces : [box.backgroundColor as string];
          const worst = Math.min(...behind.map((bg) => contrastRatio(text.color as string, bg)));
          if (worst < 4.5) low.push(`${v} ${worst.toFixed(2)}`);
          r.unmount();
        }
        expect(low).toEqual([]);
      });
    }
  }
});

describe('Button roles', () => {
  it('primary fills with the theme primary in both modes (no fixed navy)', () => {
    for (const colors of [lightColors, darkColors]) {
      mockColors = colors;
      const { box, text } = rendered(<Button>Save</Button>);
      expect(box.backgroundColor).toBe(colors.primary);
      expect(text.color).toBe(colors.primaryForeground);
    }
  });

  it('`default` (old name) draws exactly what primary draws', () => {
    const a = rendered(<Button variant="default">Save</Button>);
    const b = rendered(<Button variant="primary">Save</Button>, 'Save');
    expect(a.box.backgroundColor).toBe(b.box.backgroundColor);
    expect(a.text.color).toBe(b.text.color);
  });

  it('disabled uses muted roles, never opacity', () => {
    const { box, text } = rendered(<Button disabled>Save</Button>);
    expect(box.backgroundColor).toBe(lightColors.surfaceTertiary);
    expect(text.color).toBe(lightColors.textSecondary);
    expect(box.opacity).toBeUndefined();
  });

  it('surface="dark" reads the dark roles in light mode (sign-in gradient)', () => {
    mockColors = lightColors;
    const { box, text } = rendered(<Button surface="dark">Save</Button>);
    expect(box.backgroundColor).toBe(darkColors.primary);
    expect(text.color).toBe(darkColors.primaryForeground);
  });

  it('radius 6 (Q22)', () => {
    expect(rendered(<Button>Save</Button>).box.borderRadius).toBe(radius.control);
  });
});

describe('Button sizes and labels', () => {
  it('md: min height 44, label 15/20 weight 600 (the Inter SemiBold file, no fontWeight)', () => {
    const { box, text } = rendered(<Button>Save</Button>);
    expect(box.minHeight).toBe(44);
    expect(text).toMatchObject({ fontSize: 15, lineHeight: 20, fontFamily: 'Inter-SemiBold' });
    expect(text.fontWeight).toBeUndefined();
  });

  it("a caller's weight picks the file of that weight instead of a synthesised one", () => {
    const { text } = rendered(<Button textStyle={{ fontWeight: '700' }}>Save</Button>);
    expect(text.fontFamily).toBe('Inter-Bold');
    expect(text.fontWeight).toBeUndefined();
  });

  it('sm: 36 high with hitSlop 4 (44 pt), label 13', () => {
    const { box, text, pressable } = rendered(<Button size="sm">Save</Button>);
    expect(box.minHeight).toBe(36);
    expect(pressable.hitSlop).toEqual({ top: 4, bottom: 4, left: 4, right: 4 });
    expect(text.fontSize).toBe(13);
  });

  it('lg: 52 high, label 17', () => {
    const { box, text } = rendered(<Button size="lg">Save</Button>);
    expect(box.minHeight).toBe(52);
    expect(text.fontSize).toBe(17);
  });

  it('icon: a 44 pt square with the label read out', () => {
    const r = render(<Button size="icon" icon={<Text>x</Text>} accessibilityLabel="Close" testID="b" />);
    const p = r.getByTestId('b');
    expect(StyleSheet.flatten(p.props.style)).toMatchObject({ width: 44, height: 44 });
    expect(p.props.accessibilityLabel).toBe('Close');
  });

  it('a string label names the button; role and state are set', () => {
    const { pressable } = rendered(<Button disabled>Save</Button>);
    expect(pressable.accessibilityLabel).toBe('Save');
    expect(pressable.accessibilityRole).toBe('button');
    expect(pressable.accessibilityState).toMatchObject({ disabled: true });
  });

  it('link is underlined', () => {
    expect(rendered(<Button variant="link">Save</Button>).text.textDecorationLine).toBe('underline');
  });
});

describe('Button behaviour', () => {
  it('loading shows a spinner, sets busy and ignores presses', () => {
    const onPress = jest.fn();
    const r = render(<Button loading onPress={onPress} testID="b">Save</Button>);
    expect(r.UNSAFE_getAllByType(ActivityIndicator)).toHaveLength(1);
    const p = r.getByTestId('b');
    expect(p.props.accessibilityState).toMatchObject({ busy: true, disabled: true });
    fireEvent.press(r.getByText('Save'));
    expect(onPress).not.toHaveBeenCalled();
  });

  it('an icon component gets the label colour and the size', () => {
    const Icon = jest.fn(() => null);
    render(<Button leftIcon={Icon}>Save</Button>);
    expect(Icon).toHaveBeenCalled();
    const props = (Icon.mock.calls[0] as unknown as [{ color: string; size: number }])[0];
    expect(props).toMatchObject({ color: lightColors.primaryForeground, size: 16 });
  });

  it('presses reach onPress; disabled presses do not', () => {
    const onPress = jest.fn();
    const r = render(<Button onPress={onPress}>Go</Button>);
    fireEvent.press(r.getByText('Go'));
    expect(onPress).toHaveBeenCalledTimes(1);
    const off = jest.fn();
    const r2 = render(<Button disabled onPress={off}>Stop</Button>);
    fireEvent.press(r2.getByText('Stop'));
    expect(off).not.toHaveBeenCalled();
  });
});
