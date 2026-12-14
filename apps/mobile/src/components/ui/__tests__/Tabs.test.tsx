import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import { Tabs, TabsList, TabsTrigger } from '../Tabs';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import { lightColors, darkColors } from '../../../utils/colors';

let mockScheme: 'light' | 'dark' = 'light';
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: () => mockScheme,
}));

type Rgb = [number, number, number];

function parseHex(hex: string): { rgb: Rgb; alpha: number } {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const rgb = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) as Rgb;
  const alpha = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
  return { rgb, alpha };
}

/** `top` painted over the opaque `bottom`. */
function blend(top: string, bottom: string): Rgb {
  const t = parseHex(top);
  const b = parseHex(bottom).rgb;
  return t.rgb.map((c, i) => c * t.alpha + b[i] * (1 - t.alpha)) as Rgb;
}

function luminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const VARIANTS = ['default', 'styled', 'underline', 'pills', 'chip'] as const;

describe.each([
  ['light', lightColors],
  ['dark', darkColors],
] as const)('Tabs in %s mode', (scheme, colors) => {
  beforeEach(() => {
    mockScheme = scheme;
  });

  it.each(VARIANTS)('the selected %s tab label is readable on its background', variant => {
    const { getByText } = render(
      <ThemeProvider>
        <Tabs value="single" onValueChange={() => {}} variant={variant}>
          <TabsList>
            <TabsTrigger value="single" label="Single Patient" />
            <TabsTrigger value="bulk" label="Bulk Upload" />
          </TabsList>
        </Tabs>
      </ThemeProvider>,
    );

    const labelColor: string = StyleSheet.flatten(getByText('Single Patient').props.style).color;

    // What the label is drawn on: the trigger's own fill, else the list's, else the screen.
    let trigger: any = getByText('Single Patient').parent;
    while (trigger && !StyleSheet.flatten(trigger.props.style)?.paddingHorizontal) {
      trigger = trigger.parent;
    }
    const triggerBg: string | undefined = StyleSheet.flatten(trigger.props.style).backgroundColor;
    const listBg = variant === 'default' ? colors.surfaceSecondary : colors.background;
    const under = blend(listBg, colors.background);
    const bg =
      triggerBg && triggerBg !== 'transparent'
        ? blend(triggerBg, `#${under.map(c => Math.round(c).toString(16).padStart(2, '0')).join('')}`)
        : under;

    expect(contrast(parseHex(labelColor).rgb, bg)).toBeGreaterThanOrEqual(3);
  });

  it('the selected pills label uses the inverse text color', () => {
    const { getByText } = render(
      <ThemeProvider>
        <Tabs value="single" onValueChange={() => {}} variant="pills">
          <TabsList>
            <TabsTrigger value="single" label="Single Patient" />
            <TabsTrigger value="bulk" label="Bulk Upload" />
          </TabsList>
        </Tabs>
      </ThemeProvider>,
    );
    expect(StyleSheet.flatten(getByText('Single Patient').props.style).color).toBe(
      colors.textInverse,
    );
    expect(StyleSheet.flatten(getByText('Bulk Upload').props.style).color).toBe(
      colors.textSecondary,
    );
  });
});
