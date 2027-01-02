// apps/mobile/src/i18n/__tests__/Turned.test.tsx
//
// Back and send arrows turn round in a right-to-left run. Seen on an iOS simulator in Arabic:
// with the turn given to the icon itself the chart's back and send arrows were not drawn at all;
// on a View around the icon they show, pointing the other way. English gets the icon alone.
import fs from 'fs';
import path from 'path';
import React from 'react';
import { I18nManager, Text, View } from 'react-native';
import { render } from '@testing-library/react-native';
import { Turned } from '../Turned';

const started = I18nManager.isRTL;
afterEach(() => {
  I18nManager.isRTL = started;
});

const SRC = path.join(__dirname, '..', '..');

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === '__tests__' ? [] : files(p);
    return /\.tsx?$/.test(e.name) ? [p] : [];
  });
}

describe('Turned', () => {
  it('left to right: the icon alone, no View around it', () => {
    I18nManager.isRTL = false;
    const shown = render(<Turned><Text>icon</Text></Turned>);
    expect(shown.UNSAFE_queryAllByType(View)).toHaveLength(0);
    expect(shown.getByText('icon')).toBeTruthy();
  });

  it('right to left: a View around the icon takes the turn', () => {
    I18nManager.isRTL = true;
    const shown = render(<Turned><Text>icon</Text></Turned>);
    const views = shown.UNSAFE_queryAllByType(View);
    expect(views).toHaveLength(1);
    expect(views[0].props.style).toEqual({ transform: [{ scaleX: -1 }] });
  });

  it('no icon takes the turn as its own style any more, and the 21 arrows use Turned', () => {
    const all = files(SRC).map((f) => fs.readFileSync(f, 'utf8'));
    expect(all.filter((s) => s.includes('style={turnsWithDirection()}'))).toHaveLength(0);
    const uses = all.reduce((n, s) => n + (s.split('<Turned>').length - 1), 0);
    // 21: the two What's new chevrons (Profile's row, a folded earlier version) joined the 19.
    expect(uses).toBe(21);
  });
});
