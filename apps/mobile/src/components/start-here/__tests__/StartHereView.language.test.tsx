// Start here read in another language (StartHereView.tsx). Held here:
// - English is what it was: every step is drawn and spoken as it is written;
// - a step whose words the reader's list holds is drawn and spoken in the reader's words;
// - a step whose words it does not hold is drawn as it is written. Main marks none of the
//   earlier steps today, so they stay English until their thread marks them.
// The translations here are made up: the English between two marks.
import React from 'react';
import { render } from '@testing-library/react-native';
import { messageKey, setActiveI18n, setLanguage, type Catalog } from '@firstline/shared/i18n';

jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: { displayName: 'Clinic', betaFeatures: ['anesthesia_record'] } }),
}));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, SafeAreaProvider: View };
});
jest.mock('../../PrivacyCover', () => ({ PrivacyCover: () => null }));
jest.mock('react-native-pdf', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: () => <View testID="manual-pdf" /> };
});
jest.mock('../../../services/emergencyManualFile', () => ({
  emergencyManualSource: async () => ({ uri: 'file:///app/assets/SEM_interactive.pdf' }),
}));

import { startHereContent } from '../startHereContent';
import { StartHereView } from '../StartHereView';

const content = startHereContent('anesthesia');
const held = content.steps[content.steps.length - 1];
const others = content.steps.filter((s) => s !== held);
const marked = (text: string) => `«${text}»`;
const page = () => <StartHereView content={content} isAdmin={false} onOpenTab={jest.fn()} />;

afterEach(() => {
  setActiveI18n(null);
});

describe('Start here in another language', () => {
  it('English is what it was: every step is drawn and spoken as it is written', () => {
    const view = render(page());
    content.steps.forEach((s, index) => {
      expect(view.getByLabelText(`Step ${index + 1}. ${s.text}`)).toBeTruthy();
      expect(view.getByText(s.where!)).toBeTruthy();
    });
  });

  it('a step the reader’s list holds is drawn and spoken in the reader’s words; the others are as written', () => {
    const catalog: Record<string, string> = { [messageKey(held.text)]: marked(held.text), [messageKey(held.where!)]: marked(held.where!) };
    setLanguage('de', catalog as Catalog);
    const view = render(page());
    expect(view.getByText(marked(held.text))).toBeTruthy();
    expect(view.getByText(marked(held.where!))).toBeTruthy();
    const spoken = view.getByText(marked(held.text)).props.accessibilityLabel as string;
    expect(spoken).toContain(marked(held.text));
    expect(spoken).toContain(String(content.steps.length));
    expect(view.queryByText(held.text)).toBeNull();
    for (const other of others) {
      expect(view.getByText(other.text)).toBeTruthy();
      expect(view.getByText(other.where!)).toBeTruthy();
    }
  });
});
