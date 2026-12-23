// The confirm card on a demo server ("Try the demo"): the server's notice is its one line on the
// demo (docs/features/demo-mode-contract.md, section 1). Servers from before 23 Dec 2026 also
// sent `entryNote`, a second line saying the same; the card no longer has a place for it.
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

const texts = (view: ReturnType<typeof render>) =>
  view.root
    .findAll((n) => typeof n.type === 'string' && typeof n.props.children === 'string')
    .map((n) => n.props.children as string);

describe('ServerConfirmCard on a demo', () => {
  const open = (props: Partial<React.ComponentProps<typeof ServerConfirmCard>>) =>
    render(<ServerConfirmCard server={server} onContinue={jest.fn()} onChange={jest.fn()} {...props} />);

  it("shows the server's notice as its one line on the demo", () => {
    const view = open({ demoNotice: 'Demo. Made-up patients.' });
    expect(view.getByText('Demo. Made-up patients.')).toBeTruthy();
    expect(view.queryByTestId('demo-entry-note')).toBeNull();
    expect(texts(view).filter((t) => /patients|cleared|yours/i.test(t))).toEqual(['Demo. Made-up patients.']);
  });

  it("on a server that is not a demo: the organization's line", () => {
    const plain = open({});
    expect(plain.getByText("Check that this is your organization's address before you sign in.")).toBeTruthy();
  });
});
