import React from 'react';
import { StyleSheet, type TextStyle } from 'react-native';
import { render } from '@testing-library/react-native';
import { Text, textColorKeys } from '../Text';
import { Heading, plainHeadingText } from '../Heading';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import { lightColors, darkColors } from '../../../utils/colors';
import { typeStyles } from '../../../theme/typography';
import { contrastRatio } from '@firstline/shared/org';

// These suites check the bundled Inter faces (Phase 6), so they take the flag explicitly; the
// app default is off (Q33), covered by TextSystemFaces.test.tsx.
jest.mock('@firstline/shared/theme', () => ({
  ...jest.requireActual('@firstline/shared/theme'),
  nativeFontsBundled: true,
}));

let mockScheme: 'light' | 'dark' = 'light';
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: () => mockScheme,
}));

let mockWidth = 402;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWidth, height: 874, scale: 3, fontScale: 1 }),
}));

const flat = (el: { props: { [key: string]: any } }): TextStyle =>
  StyleSheet.flatten(el.props.style) ?? {};

describe('ui/Text', () => {
  beforeEach(() => {
    mockScheme = 'light';
  });

  test('defaults to body in the text colour', () => {
    const { getByText } = render(
      <ThemeProvider>
        <Text>Paracetamol</Text>
      </ThemeProvider>,
    );
    const style = flat(getByText('Paracetamol'));
    expect(style.fontSize).toBe(typeStyles.body.fontSize);
    expect(style.lineHeight).toBe(typeStyles.body.lineHeight);
    expect(style.color).toBe(lightColors.text);
  });

  test('role, colour role and tabular figures', () => {
    const { getByText } = render(
      <ThemeProvider>
        <Text role="caption" color="secondary" tabular>
          12:04
        </Text>
      </ThemeProvider>,
    );
    const style = flat(getByText('12:04'));
    expect(style.fontSize).toBe(12);
    expect(style.color).toBe(lightColors.textSecondary);
    expect(style.fontVariant).toEqual(['tabular-nums']);
  });

  test("a weight in style picks Inter's file of that weight, never fontWeight on the face", () => {
    const { getByText } = render(
      <ThemeProvider>
        <Text style={{ fontWeight: '600' }}>Amoxicillin</Text>
      </ThemeProvider>,
    );
    const style = flat(getByText('Amoxicillin'));
    expect(style.fontFamily).toBe('Inter-SemiBold');
    expect(style.fontWeight).toBeUndefined();
  });

  test('passes maxFontSizeMultiplier and numberOfLines through', () => {
    const { getByText } = render(
      <ThemeProvider>
        <Text maxFontSizeMultiplier={1.35} numberOfLines={1}>
          Chrome
        </Text>
      </ThemeProvider>,
    );
    const el = getByText('Chrome');
    expect(el.props.maxFontSizeMultiplier).toBe(1.35);
    expect(el.props.numberOfLines).toBe(1);
  });

  test('style still wins for layout', () => {
    const { getByText } = render(
      <ThemeProvider>
        <Text style={{ marginTop: 6 }}>Spaced</Text>
      </ThemeProvider>,
    );
    expect(flat(getByText('Spaced')).marginTop).toBe(6);
  });

  test.each([
    ['light', lightColors],
    ['dark', darkColors],
  ] as const)('%s: default and secondary text reach 4.5:1 on background and surface', (_m, colors) => {
    for (const role of ['default', 'secondary'] as const) {
      for (const ground of [colors.background, colors.surface, colors.surfaceSecondary]) {
        const fg = colors[textColorKeys[role]].toLowerCase();
        expect(contrastRatio(fg, ground.toLowerCase())).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  test('dark mode picks the dark colours', () => {
    mockScheme = 'dark';
    const { getByText } = render(
      <ThemeProvider>
        <Text color="secondary">Meta</Text>
      </ThemeProvider>,
    );
    expect(flat(getByText('Meta')).color).toBe(darkColors.textSecondary);
  });
});

describe('ui/Heading', () => {
  beforeEach(() => {
    mockWidth = 402;
  });

  test('is a header in the page title role by default', () => {
    const { getByText } = render(
      <ThemeProvider>
        <Heading>Patients</Heading>
      </ThemeProvider>,
    );
    const el = getByText('Patients');
    expect(el.props.accessibilityRole).toBe('header');
    expect(flat(el).fontSize).toBe(typeStyles.pageTitle.fontSize);
  });

  test('levels 2 and 3 are section and card titles', () => {
    const { getByText } = render(
      <ThemeProvider>
        <Heading level={2}>Demographics</Heading>
        <Heading level={3}>Medicines</Heading>
      </ThemeProvider>,
    );
    expect(flat(getByText('Demographics')).fontSize).toBe(20);
    expect(flat(getByText('Medicines')).fontSize).toBe(16);
  });

  test('caps the text scale so the longest word fits (no "Welco / me")', () => {
    mockWidth = 375;
    const { getByText } = render(
      <ThemeProvider>
        <Heading>Welcome back</Heading>
      </ThemeProvider>,
    );
    const cap = getByText('Welcome back').props.maxFontSizeMultiplier as number;
    // 7 letters x 28 pt x 0.66 em = 129 pt per scale step; 343 pt of width -> 2.65x
    expect(cap).toBeGreaterThan(1);
    expect(cap * 28 * 0.66 * 'Welcome'.length).toBeLessThanOrEqual(375 - 32);
  });

  test('never above a cap the caller gives', () => {
    const { getByText } = render(
      <ThemeProvider>
        <Heading maxFontSizeMultiplier={1.35}>Hi</Heading>
      </ThemeProvider>,
    );
    expect(getByText('Hi').props.maxFontSizeMultiplier).toBe(1.35);
  });

  test('plainHeadingText reads strings and numbers only', () => {
    expect(plainHeadingText(['Visits ', 3])).toBe('Visits 3');
    expect(plainHeadingText(<Text>x</Text>)).toBeNull();
    expect(plainHeadingText(null)).toBeNull();
  });
});
