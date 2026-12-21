// The confirm card ("Is this your organization?", and a demo's "Try the demo"): an optional
// second way in under the main button. Without it the card is what it always was, which the
// link sheet (AppLinkHost) and Settings → Server (ServerSwitcher) rely on.
import React from 'react';
import { ActivityIndicator } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { contrastRatio } from '@firstline/shared/org';
import { darkColors, lightColors } from '../../../utils/colors';
import { buttonContentColor } from '../../ui/Button';

let mockColors: Record<string, string> = lightColors;
jest.mock('../../../contexts/ThemeContext', () => ({ useThemeColors: () => mockColors }));
jest.mock('lucide-react-native', () => ({ TriangleAlert: () => null }));
jest.mock('../OrgLogo', () => ({ OrgLogo: () => null }));

import { ServerConfirmCard } from '../ServerConfirmCard';

const server = {
  kind: 'firstline' as const,
  baseUrl: 'https://demo.example.org',
  profile: { name: 'Example Clinic', displayName: 'Example Clinic', logoHash: null, logoUrls: null },
} as unknown as React.ComponentProps<typeof ServerConfirmCard>['server'];

const second = (over: Record<string, unknown> = {}) => ({
  label: 'Enter as a doctor',
  note: 'A doctor, not an admin. Chart a made-up case in the anesthesia record.',
  onPress: jest.fn(),
  ...over,
});

afterEach(() => {
  mockColors = lightColors;
});

describe('ServerConfirmCard', () => {
  const card = (props: Partial<React.ComponentProps<typeof ServerConfirmCard>> = {}) => {
    const onContinue = jest.fn();
    const onChange = jest.fn();
    const view = render(<ServerConfirmCard server={server} onContinue={onContinue} onChange={onChange} {...props} />);
    return { ...view, onContinue, onChange };
  };

  it('without a second entry: Continue and Change, as always', () => {
    const view = card();
    expect(view.getByText('Continue')).toBeTruthy();
    expect(view.getByText('Change')).toBeTruthy();
    expect(view.queryByTestId('server-confirm-second-entry')).toBeNull();
    fireEvent.press(view.getByText('Continue'));
    expect(view.onContinue).toHaveBeenCalledTimes(1);
  });

  it('the labels a caller sets are kept (the link sheet\'s "Switch and sign out" / "Cancel")', () => {
    const view = card({ continueLabel: 'Switch and sign out', changeLabel: 'Cancel', warning: "You'll be signed out." });
    expect(view.getByText('Switch and sign out')).toBeTruthy();
    expect(view.getByText('Cancel')).toBeTruthy();
    expect(view.getByText("You'll be signed out.")).toBeTruthy();
  });

  it('with a second entry: its button and its line sit between the main button and Change', () => {
    const entry = second();
    const view = card({ continueLabel: 'Enter the demo', demoNotice: 'Demo. Made-up patients.', secondEntry: entry });
    const all = view.root
      .findAll((n) => typeof n.type === 'string' && typeof n.props.children === 'string')
      .map((n) => n.props.children as string);
    expect(all.slice(all.indexOf('Enter the demo'))).toEqual(['Enter the demo', 'Enter as a doctor', entry.note, 'Change']);
    fireEvent.press(view.getByText('Enter as a doctor'));
    expect(entry.onPress).toHaveBeenCalledTimes(1);
    expect(view.onContinue).not.toHaveBeenCalled();
    fireEvent.press(view.getByText('Enter the demo'));
    expect(view.onContinue).toHaveBeenCalledTimes(1);
  });

  it('while the main entry runs: the spinner is on the main button and nothing can be tapped', () => {
    const entry = second();
    const view = card({ continueLabel: 'Enter the demo', busy: true, secondEntry: entry });
    expect(view.queryByText('Enter the demo')).toBeNull();
    expect(view.UNSAFE_getAllByType(ActivityIndicator)).toHaveLength(1);
    fireEvent.press(view.getByText('Enter as a doctor'));
    fireEvent.press(view.getByText('Change'));
    expect(entry.onPress).not.toHaveBeenCalled();
    expect(view.onChange).not.toHaveBeenCalled();
  });

  it('while the second entry runs: the spinner is on its button, the main one keeps its label and is off', () => {
    const entry = second({ busy: true });
    const view = card({ continueLabel: 'Enter the demo', busy: true, secondEntry: entry });
    expect(view.queryByText('Enter as a doctor')).toBeNull();
    expect(view.UNSAFE_getAllByType(ActivityIndicator)).toHaveLength(1);
    fireEvent.press(view.getByText('Enter the demo'));
    expect(view.onContinue).not.toHaveBeenCalled();
    // The line stays, so the card does not jump.
    expect(view.getByText(entry.note)).toBeTruthy();
  });

  it('the second entry reads on the card in both themes: label and line at 4.5:1 or better', () => {
    for (const colors of [lightColors, darkColors]) {
      mockColors = colors;
      const view = card({ secondEntry: second() });
      const flat = (style: unknown): Record<string, unknown> =>
        Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : ((style as Record<string, unknown>) ?? {});
      const label = flat(view.getByText('Enter as a doctor').props.style).color as string;
      const note = flat(view.getByText(second().note).props.style).color as string;
      expect(label).toBe(buttonContentColor('tealOutline', colors, false));
      // An outline button has no fill: its label and the line sit on the card's surface.
      expect(contrastRatio(label, colors.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(note, colors.surface)).toBeGreaterThanOrEqual(4.5);
      view.unmount();
    }
  });
});
