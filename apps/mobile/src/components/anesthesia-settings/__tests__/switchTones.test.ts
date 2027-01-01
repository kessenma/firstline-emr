// The knob of a switch on the Anesthesia settings page must stand out from its track. Seen on
// the simulator in dark mode: the "on" track is near white there, and a white knob on it could
// not be seen. Read from the real theme colours, as a contrast between the two tones.
import { darkColors, lightColors } from '../../../utils/colors';
import { thumbColor } from '../SettingsBlock';

const themes = [
  ['light', lightColors],
  ['dark', darkColors],
] as const;

/** Relative luminance of a `#rrggbb` tone (WCAG). */
function luminance(hex: string): number {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`not a #rrggbb tone: ${hex}`);
  const [r, g, b] = [m[1], m[2], m[3]].map((part) => {
    const v = parseInt(part, 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** How far apart two tones are: 1 is the same tone, 21 is black on white. */
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('the knob of a switch', () => {
  it.each(themes)('stands out from the track of a switch that is on, in %s', (_name, colors) => {
    // The track of a switch that is on (SettingsBlock: trackColor.true).
    expect(contrast(thumbColor(colors, true), colors.primary)).toBeGreaterThan(3);
  });

  it.each(themes)('is not the tone of the track of a switch that is off, in %s', (_name, colors) => {
    // The track of a switch that is off (SettingsBlock: trackColor.false). In light the two are
    // the system's own pale pair (the knob carries a shadow), so only "not the same" is held.
    expect(contrast(thumbColor(colors, false), colors.border)).toBeGreaterThan(1.1);
  });

  it('stands out from the track of a switch that is off in dark', () => {
    expect(contrast(thumbColor(darkColors, false), darkColors.border)).toBeGreaterThan(3);
  });

  it('the page gives both kinds of switch that knob', () => {
    const source = require('fs').readFileSync(require('path').join(__dirname, '..', 'SettingsBlock.tsx'), 'utf8') as string;
    const switches = source.match(/<Switch\b/g) ?? [];
    const knobs = source.match(/thumbColor=\{thumbColor\(colors, /g) ?? [];
    expect(switches.length).toBe(2);
    expect(knobs.length).toBe(switches.length);
  });
});
