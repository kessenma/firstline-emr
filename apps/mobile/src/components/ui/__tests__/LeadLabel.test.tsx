// A lead's label after a name (components/ui/LeadLabel.tsx). Held here:
// - no label, nothing drawn; a label is shown as it was handed over, never reworded;
// - it is text, not a button, and takes no colour but the theme's text and outline;
// - the row it shares with a name wraps, so the label can move under the name;
// - the component's own file spells no label (the words live in the shared labels file).
// How it looks was seen on a simulator.
import fs from 'fs';
import path from 'path';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { render } from '@testing-library/react-native';
import { LEAD_ROLES, MISSION_ROLE_LABELS } from '@firstline/shared/my-cases';
import { lightColors, darkColors } from '../../../utils/colors';

let mockDark = false;
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => (mockDark ? require('../../../utils/colors').darkColors : require('../../../utils/colors').lightColors),
  useIsDarkMode: () => mockDark,
}));

import { LEAD_NAME_ROW, LeadLabel } from '../LeadLabel';

const flat = (style: unknown) => (StyleSheet.flatten(style as never) ?? {}) as Record<string, unknown>;
const WORDS = MISSION_ROLE_LABELS.anesthesia_lead.label;

beforeEach(() => {
  mockDark = false;
});

describe('a lead’s label', () => {
  it('draws nothing without a label', () => {
    expect(render(<LeadLabel />).toJSON()).toBeNull();
    expect(render(<LeadLabel label={null} />).toJSON()).toBeNull();
    expect(render(<LeadLabel label="" />).toJSON()).toBeNull();
  });

  it('shows the label as handed over', () => {
    const view = render(<LeadLabel label={WORDS} />);
    expect(view.getByTestId('lead-label').props.children).toBe(WORDS);
    const two = `${WORDS} · ${MISSION_ROLE_LABELS.surgical_lead.label}`;
    expect(render(<LeadLabel label={two} testID="both" />).getByTestId('both').props.children).toBe(two);
  });

  it('is text only: not a button, nothing to press', () => {
    const view = render(<LeadLabel label={WORDS} />);
    const label = view.getByTestId('lead-label');
    expect(label.type as unknown).toBe('Text');
    expect(label.props.onPress).toBeUndefined();
    expect(label.props.accessibilityRole).toBeUndefined();
    expect(view.root.findAll((n) => typeof n.props.onPress === 'function')).toHaveLength(0);
  });

  it('takes the theme’s text and outline colours in light and in dark, and no fill', () => {
    let style = flat(render(<LeadLabel label={WORDS} />).getByTestId('lead-label').props.style);
    expect(style.color).toBe(lightColors.text);
    expect(style.borderColor).toBe(lightColors.borderStrong);
    expect(style.backgroundColor).toBeUndefined();
    expect(style.borderWidth).toBe(1);
    mockDark = true;
    style = flat(render(<LeadLabel label={WORDS} />).getByTestId('lead-label').props.style);
    expect(style.color).toBe(darkColors.text);
    expect(style.borderColor).toBe(darkColors.borderStrong);
    expect(style.backgroundColor).toBeUndefined();
  });

  it('has no line limit and no fixed width, and is never wider than its row', () => {
    const label = render(<LeadLabel label={WORDS} />).getByTestId('lead-label');
    const style = flat(label.props.style);
    expect(label.props.numberOfLines).toBeUndefined();
    expect(label.props.maxFontSizeMultiplier).toBeUndefined();
    expect(style.width).toBeUndefined();
    expect(style.maxWidth).toBe('100%');
  });

  it('the row a name shares with it wraps, so the label can go under the name', () => {
    expect(LEAD_NAME_ROW.flexDirection).toBe('row');
    expect(LEAD_NAME_ROW.flexWrap).toBe('wrap');
    const view = render(
      <View style={LEAD_NAME_ROW} testID="row">
        <Text>Sara Example</Text>
        <LeadLabel label={WORDS} />
      </View>,
    );
    const said = view.getByTestId('row').findAllByType(Text).map((t) => String(t.props.children));
    expect(said).toEqual(['Sara Example', WORDS]);
  });

  it('its own file spells no lead’s label', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'LeadLabel.tsx'), 'utf8');
    for (const role of LEAD_ROLES) {
      expect(source).not.toContain(MISSION_ROLE_LABELS[role].label);
      expect(source).not.toContain(MISSION_ROLE_LABELS[role].plural);
    }
  });
});
