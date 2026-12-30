// The "No connection" box a server list shows (Notifications parts, OnlineProblem) and the
// send error under the notice form: in dark mode it was light pink (`errorLight`) with grey
// words and a pale outline button on it. It now takes the error's own 10% tint over the card,
// with the error's text colour and the plain text colour, readable at 4.5:1 in both modes
// (admin parity M7, lead follow-up 2).
import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import { contrastRatio } from '@firstline/shared/org';
import { ThemeProvider } from '../../../../../contexts/ThemeContext';
import { lightColors, darkColors } from '../../../../../utils/colors';
import { errorBoxColors, tintOver } from '../../../../../utils/statusBox';
import { OnlineProblem } from '../NotificationParts';

let mockScheme: 'light' | 'dark' = 'light';
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: () => mockScheme,
}));

const TEXT = 4.5;

describe('tintOver', () => {
  it('paints a colour at an alpha over a ground', () => {
    expect(tintOver('#ff0000', 0.1, '#ffffff')).toBe('#ffe6e6');
    expect(tintOver('#ffffff', 0.5, '#000000')).toBe('#808080');
    // Not hex (an rgba ground): the colour with that alpha, as the old boxes did.
    expect(tintOver('#ff0000', 0.1, 'rgba(0,0,0,1)')).toBe('#ff00001a');
  });
});

describe.each([
  ['light', lightColors],
  ['dark', darkColors],
] as const)('the no-connection box in %s mode', (scheme, colors) => {
  beforeEach(() => {
    mockScheme = scheme;
  });

  it('reads at 4.5:1 or more, words and note', () => {
    const box = errorBoxColors(colors);
    expect(contrastRatio(box.text, box.background)).toBeGreaterThanOrEqual(TEXT);
    expect(contrastRatio(box.note, box.background)).toBeGreaterThanOrEqual(TEXT);
  });

  it('is drawn with those colours, not the light pink', () => {
    const view = render(
      <ThemeProvider>
        <OnlineProblem error="Couldn't load the list." offline onRetry={() => {}} />
      </ThemeProvider>,
    );
    const box = errorBoxColors(colors);
    const ground = StyleSheet.flatten(view.getByTestId('online-problem').props.style).backgroundColor;
    expect(ground).toBe(box.background);
    expect(ground).not.toBe(colors.errorLight);
    expect(StyleSheet.flatten(view.getByTestId('online-problem-text').props.style).color).toBe(box.text);
    expect(StyleSheet.flatten(view.getByTestId('online-problem-note').props.style).color).toBe(box.note);
    expect(view.getByText("No connection. Couldn't load the list.")).toBeTruthy();
    expect(view.getByText('Try again')).toBeTruthy();
  });
});
