// MedGemma's "look first" flag on the phone (docs/features/medgemma/telehealth.md, request (d)):
// flagged patients first, each part in the order it had; the mark drops at once for a patient
// this phone already holds as triaged; the card shows "Look first" with the Beta badge and no
// reason, and the badge says what it is.
import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { LOOK_FIRST_WORDS } from '@firstline/shared/medgemma';
import { lookFirstShown, notTriagedHere, withLookFirst } from '../medgemma/lookFirst';
import { MobilePatientDashboardTable } from '../../components/MobilePatientDashboardTable';
import { ThemeProvider } from '../../contexts/ThemeContext';
import type { PatientWithMessages } from '../../types/patient';

jest.mock('../../hooks/useOrgProfile', () => ({ useOrgProfile: () => ({ profile: null }) }));
jest.mock('@shopify/flash-list', () => {
  const { View } = require('react-native');
  return {
    FlashList: ({ data, renderItem, keyExtractor }: any) => (
      <View>
        {data.map((item: any, index: number) => (
          <View key={keyExtractor(item)}>{renderItem({ item, index })}</View>
        ))}
      </View>
    ),
  };
});

const row = (id: string, over: Partial<{ priority: string | null; specialties: string[] }> = {}) => ({
  id,
  priority: 'Not Selected',
  specialties: [] as string[],
  ...over,
});

describe('the order', () => {
  it('flagged patients first, each part in its own order; nothing moves without a flag', () => {
    const rows = [row('a', { priority: 'Urgent', specialties: ['Psychiatry'] }), row('b'), row('c'), row('d')];
    expect(withLookFirst(rows, new Set(['d', 'b'])).map((r) => r.id)).toEqual(['b', 'd', 'a', 'c']);
    expect(withLookFirst(rows, new Set()).map((r) => r.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('a patient this phone holds as triaged loses the mark at once (priority or specialty)', () => {
    const rows = [row('a', { priority: 'Routine' }), row('b', { specialties: ['Psychiatry'] }), row('c', { priority: '' }), row('d', { priority: null })];
    expect([...lookFirstShown(rows, new Set(['a', 'b', 'c', 'd', 'gone']))]).toEqual(['c', 'd']);
    expect(withLookFirst(rows, new Set(['a', 'd'])).map((r) => r.id)).toEqual(['d', 'a', 'b', 'c']);
    expect(notTriagedHere({ id: 'x' })).toBe(true);
    expect(notTriagedHere({ id: 'x', priority: 'Emergency' })).toBe(false);
  });
});

describe('the mark on the card', () => {
  const patient = (id: string, lastName: string) =>
    ({ id, firstName: 'Test', lastName, status: 'New', priority: 'Not Selected', hasTelegram: true, unreadMessages: 0 }) as unknown as PatientWithMessages;

  it('"Look first" and Beta on the flagged card only; the badge explains, no reason anywhere', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const view = render(
      <ThemeProvider>
        <MobilePatientDashboardTable data={[patient('p-1', 'Awad'), patient('p-2', 'Barakat')]} lookFirstIds={new Set(['p-1'])} />
      </ThemeProvider>,
    );
    expect(view.getByTestId('look-first-p-1')).toBeTruthy();
    expect(view.queryByTestId('look-first-p-2')).toBeNull();
    expect(view.getAllByText(LOOK_FIRST_WORDS.mark)).toHaveLength(1);
    fireEvent.press(view.getByTestId('look-first-p-1-beta'));
    expect(alert).toHaveBeenCalledWith(LOOK_FIRST_WORDS.mark, LOOK_FIRST_WORDS.note);
    alert.mockRestore();
  });

  it('no set, no mark', () => {
    const view = render(
      <ThemeProvider>
        <MobilePatientDashboardTable data={[patient('p-1', 'Awad')]} />
      </ThemeProvider>,
    );
    expect(view.queryByText(LOOK_FIRST_WORDS.mark)).toBeNull();
  });
});
