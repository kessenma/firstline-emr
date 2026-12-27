// ui/Text, ui/Heading and ui/Button with the app's default faces: `nativeFontsBundled` is off
// until the sweeps (Kyle, Q33), so role text draws the system face (SF Pro on iOS) with a
// `fontWeight`, and mono the system monospace. Text.test.tsx and Button.test.tsx turn the flag
// on to check the bundled Inter faces.
import React from 'react';
import { StyleSheet, type TextStyle } from 'react-native';
import { render } from '@testing-library/react-native';
import { nativeFontsBundled } from '@firstline/shared/theme';
import { Text } from '../Text';
import { Heading } from '../Heading';
import { Button } from '../Button';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import { SYSTEM_MONO_FAMILY } from '../../../theme/typography';

jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: () => 'light',
}));

const flat = (el: { props: { [key: string]: any } }): TextStyle =>
  StyleSheet.flatten(el.props.style) ?? {};

const inTheme = (el: React.ReactElement) => render(<ThemeProvider>{el}</ThemeProvider>);

describe('system faces while nativeFontsBundled is off (Q33)', () => {
  test('the flag is off', () => {
    expect(nativeFontsBundled).toBe(false);
  });

  test('a role draws the system face with its weight', () => {
    const style = flat(inTheme(<Text role="bodyStrong">Amoxicillin</Text>).getByText('Amoxicillin'));
    expect(style.fontFamily).toBeUndefined();
    expect(style.fontWeight).toBe('600');
    expect(style.fontSize).toBe(14);
  });

  test("a caller's weight stays a weight (no Inter file swapped in)", () => {
    const style = flat(inTheme(<Text style={{ fontWeight: '700' }}>Dose</Text>).getByText('Dose'));
    expect(style.fontFamily).toBeUndefined();
    expect(style.fontWeight).toBe('700');
  });

  test('code is the system monospace', () => {
    const style = flat(inTheme(<Text role="code">E11.9</Text>).getByText('E11.9'));
    expect(style.fontFamily).toBe(SYSTEM_MONO_FAMILY);
  });

  test('a heading and a button label carry no bundled family', () => {
    const r = inTheme(
      <>
        <Heading level={1}>Patients</Heading>
        <Button>Save</Button>
      </>,
    );
    for (const label of ['Patients', 'Save']) {
      const style = flat(r.getByText(label));
      expect(String(style.fontFamily ?? '')).not.toMatch(/^Inter-|^GeistMono-/);
      expect(style.fontWeight).toBeDefined();
    }
  });
});
