// apps/mobile/src/i18n/__tests__/startAligned.test.tsx
//
// Text on its starting edge in a right-to-left run (startAligned.tsx): nothing changes in a
// left-to-right run; right to left, `Text` and `TextInput` get `textAlign: 'left'` in front
// of their own style, which React Native reads as the starting edge, and an alignment a
// screen wrote itself still wins.
import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const RN = require('react-native');

function alignOf(element: React.ReactElement): unknown {
  const tree = render(element).toJSON() as { props: { style?: unknown } };
  return (StyleSheet.flatten(tree.props.style as never) as { textAlign?: string } | undefined)?.textAlign;
}

describe('text on its starting edge', () => {
  it('leaves a left-to-right run alone', () => {
    RN.I18nManager.isRTL = false;
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { alignTextToStart, textStartsAtTheStart } = require('../startAligned');
    const before = RN.Text;
    expect(alignTextToStart()).toBe(false);
    expect(textStartsAtTheStart()).toBe(false);
    expect(RN.Text).toBe(before);
    expect(alignOf(<RN.Text>Name</RN.Text>)).toBeUndefined();
  });

  it('gives Text and TextInput a written alignment in a right-to-left run', () => {
    RN.I18nManager.isRTL = true;
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { alignTextToStart, textStartsAtTheStart } = require('../startAligned');
    const state = RN.TextInput.State;
    expect(alignTextToStart()).toBe(true);
    expect(textStartsAtTheStart()).toBe(true);
    // Once is enough: a second call changes nothing.
    const wrapped = RN.Text;
    expect(alignTextToStart()).toBe(true);
    expect(RN.Text).toBe(wrapped);

    expect(alignOf(<RN.Text>الاسم</RN.Text>)).toBe('left');
    // A TextInput's alignment is not turned by React Native, so its edge is named as it is.
    expect(alignOf(<RN.TextInput placeholder="الاسم" />)).toBe('right');
    // What a screen wrote itself wins.
    expect(alignOf(<RN.Text style={{ textAlign: 'center' }}>العنوان</RN.Text>)).toBe('center');
    expect(alignOf(<RN.Text style={[{ color: 'red' }, { textAlign: 'right' }]}>120</RN.Text>)).toBe('right');
    // Other code asks TextInput.State which field has the keyboard.
    expect(RN.TextInput.State).toBe(state);
    RN.I18nManager.isRTL = false;
  });
});
