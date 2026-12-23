// The confirm card of a server against this app's data shape number (utils/dataShape.ts): a
// server that is behind, or ahead, cannot be signed in to, so the card says which and its
// Continue is off. Today (both at 1, or a server from before the number) nothing changes.
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
}));
jest.mock('../OrgLogo', () => ({ OrgLogo: () => null }));
jest.mock('lucide-react-native', () => ({ TriangleAlert: () => null }));

/** This app's number, for the tests that stand in a newer build. */
let mockAppShape = 1;
jest.mock('../../../utils/dataShape', () => {
  const real = jest.requireActual('../../../utils/dataShape');
  return { ...real, dataShapeStanding: (profile: unknown) => real.dataShapeStanding(profile, mockAppShape) };
});

import { ServerConfirmCard } from '../ServerConfirmCard';

type Props = React.ComponentProps<typeof ServerConfirmCard>;
const firstline = (dataShape?: number) =>
  ({
    kind: 'firstline',
    baseUrl: 'https://clinic.example.org',
    profile: { displayName: 'Example Clinic', ...(dataShape === undefined ? {} : { dataShape }) },
  }) as unknown as Props['server'];
const older = { kind: 'firstline_older', baseUrl: 'https://old.example.org' } as unknown as Props['server'];

const NOT_UPDATED = 'This server has not been updated yet.';
const TOO_OLD = 'This app is too old for this server. Update the app.';

function open(server: Props['server']) {
  const onContinue = jest.fn();
  const onChange = jest.fn();
  const view = render(<ServerConfirmCard server={server} onContinue={onContinue} onChange={onChange} />);
  const continueOff = () =>
    view.root.findAll((node) => node.props.accessibilityState?.disabled === true && node.findAllByProps({ children: 'Continue' }).length > 0)
      .length > 0;
  return { ...view, onContinue, onChange, continueOff };
}

beforeEach(() => {
  mockAppShape = 1;
});

describe('the server card and the data shape number', () => {
  it('today: the same number, a server without the number, an older server: no sentence, Continue works', () => {
    for (const server of [firstline(1), firstline(), older]) {
      const view = open(server);
      expect(view.queryByTestId('data-shape-sentence')).toBeNull();
      expect(view.queryByText(NOT_UPDATED)).toBeNull();
      expect(view.queryByText(TOO_OLD)).toBeNull();
      expect(view.continueOff()).toBe(false);
      fireEvent.press(view.getByText('Continue'));
      expect(view.onContinue).toHaveBeenCalledTimes(1);
      view.unmount();
    }
  });

  it('a server with a lower number: "has not been updated yet", Continue off, Change stays', () => {
    mockAppShape = 2;
    for (const server of [firstline(1), firstline()]) {
      const view = open(server);
      expect(view.getByText(NOT_UPDATED)).toBeTruthy();
      expect(view.queryByText(TOO_OLD)).toBeNull();
      expect(view.continueOff()).toBe(true);
      fireEvent.press(view.getByText('Continue'));
      expect(view.onContinue).not.toHaveBeenCalled();
      fireEvent.press(view.getByText('Change'));
      expect(view.onChange).toHaveBeenCalledTimes(1);
      view.unmount();
    }
  });

  it('a server with a higher number: the "too old" sentence, Continue off, Change stays', () => {
    const view = open(firstline(2));
    expect(view.getByText(TOO_OLD)).toBeTruthy();
    expect(view.queryByText(NOT_UPDATED)).toBeNull();
    expect(view.continueOff()).toBe(true);
    fireEvent.press(view.getByText('Continue'));
    expect(view.onContinue).not.toHaveBeenCalled();
    fireEvent.press(view.getByText('Change'));
    expect(view.onChange).toHaveBeenCalledTimes(1);
  });

  it('a server too old to have a profile is not judged by a number it cannot state', () => {
    mockAppShape = 2;
    const view = open(older);
    expect(view.queryByTestId('data-shape-sentence')).toBeNull();
    expect(view.continueOff()).toBe(false);
  });
});
