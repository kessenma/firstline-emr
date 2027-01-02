// The sign-in, sign-up and "update the app" screens sit on a ground that is dark in both
// appearances (theme/signInGround.ts). Without a logo of its own the organization shows the
// Firstline mark, a black-on-transparent mask tinted by the PHONE's scheme: on an iPhone in light
// mode it was black on that dark ground (the Pixel was in dark mode, so it looked fine there).
// Every screen on that ground passes the ground's text colour, so the mark is light on any phone.
import fs from 'fs';
import path from 'path';
import React from 'react';
import { render } from '@testing-library/react-native';
import { StyleSheet, useColorScheme } from 'react-native';

jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({ __esModule: true, default: jest.fn(() => 'light') }));
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: null, logoUri: null, displayName: 'Made-up Clinic' }),
}));

import { OrgLogo } from '../OrgLogo';
import { signInGround } from '../../../theme/signInGround';
import { brandColors } from '../../../utils/colors';

const tintOf = (view: ReturnType<typeof render>) =>
  StyleSheet.flatten(view.getByLabelText('Firstline').props.style).tintColor;

describe('the Firstline mark on the dark sign-in ground', () => {
  it('with the ground colour it is light whatever the phone scheme', () => {
    for (const scheme of ['light', 'dark'] as const) {
      (useColorScheme as jest.Mock).mockReturnValue(scheme);
      expect(tintOf(render(<OrgLogo color={signInGround.text} />))).toBe(signInGround.text);
    }
    // Without it, the mark follows the scheme (black in light mode): right on a light screen only.
    (useColorScheme as jest.Mock).mockReturnValue('light');
    expect(tintOf(render(<OrgLogo />))).toBe(brandColors.black);
  });

  it('every screen drawn on the dark ground passes the ground colour to the logo', () => {
    const src = path.join(__dirname, '..', '..', '..');
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) return e.name === '__tests__' ? [] : walk(p);
        return p.endsWith('.tsx') ? [p] : [];
      });
    const onGround = walk(src).filter((file) => {
      const text = fs.readFileSync(file, 'utf8');
      return text.includes('<AnimatedGradientBackground') && /<(OrgLogo|FirstlineMark)\b/.test(text);
    });
    expect(onGround.map((f) => path.relative(src, f)).sort()).toEqual([
      'screens/AppTooOldScreen.tsx',
      'screens/LoginScreen.tsx',
      'screens/UpdateRequiredScreen.tsx',
      'screens/signup/SignupScreen.tsx',
    ]);
    for (const file of onGround) {
      const tags = fs.readFileSync(file, 'utf8').match(/<(OrgLogo|FirstlineMark)\b[^>]*>/g) ?? [];
      for (const tag of tags) expect([path.basename(file), tag.includes('color={ground.text}')]).toEqual([path.basename(file), true]);
    }
  });
});
