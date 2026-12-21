// The confirm card on a demo server ("Try the demo"): under the server's notice, its line on
// what entering gives a visitor and when it is cleared (docs/features/demo-per-visitor.md).
import React from 'react';
import { render } from '@testing-library/react-native';

jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
}));
jest.mock('../OrgLogo', () => ({ OrgLogo: () => null }));
jest.mock('lucide-react-native', () => ({ TriangleAlert: () => null }));

import { ServerConfirmCard } from '../ServerConfirmCard';

const server = {
  kind: 'firstline_older',
  baseUrl: 'https://demo.example.org',
} as unknown as React.ComponentProps<typeof ServerConfirmCard>['server'];

const NOTE = 'Your demo account is yours alone and is cleared after a day without use.';

describe('ServerConfirmCard on a demo', () => {
  const open = (props: Partial<React.ComponentProps<typeof ServerConfirmCard>>) =>
    render(<ServerConfirmCard server={server} onContinue={jest.fn()} onChange={jest.fn()} {...props} />);

  it('shows the entry line under the notice', () => {
    const view = open({ demoNotice: 'Demo. Made-up patients.', demoEntryNote: NOTE });
    expect(view.getByText('Demo. Made-up patients.')).toBeTruthy();
    expect(view.getByTestId('demo-entry-note').props.children).toBe(NOTE);
  });

  it('shows no entry line when the server sends none, or on a server that is not a demo', () => {
    expect(open({ demoNotice: 'Demo. Made-up patients.' }).queryByTestId('demo-entry-note')).toBeNull();
    const plain = open({ demoEntryNote: NOTE });
    expect(plain.queryByTestId('demo-entry-note')).toBeNull();
    expect(plain.getByText("Check that this is your organization's address before you sign in.")).toBeTruthy();
  });
});
