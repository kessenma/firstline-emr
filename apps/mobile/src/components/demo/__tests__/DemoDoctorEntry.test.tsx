// Who a visitor may enter a demo as, and the second button on the sign-in screen's demo panel:
// "Enter as a doctor" shows only when the server's profile lists the role, and says what that
// entry lets a visitor try on the phone.
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { parseDemoInfo, parseOrgProfile } from '../../../utils/orgProfile';
import {
  DEMO_DOCTOR_ENTRY_LABEL,
  DEMO_DOCTOR_ENTRY_NOTE,
  DEMO_DOCTOR_ROLE,
  DEMO_ENTRY_LABEL,
  demoEntryOnOpen,
  offersDoctorEntry,
} from '../../../utils/demoEntry';
import { DemoDoctorEntry } from '../DemoDoctorEntry';

jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
}));

describe('offersDoctorEntry', () => {
  it('is true when the server lists the role beside its default', () => {
    expect(offersDoctorEntry({ roles: ['admin', 'doctor'] })).toBe(true);
    expect(offersDoctorEntry({ roles: ['admin', 'doctor', 'triage'] })).toBe(true);
  });

  it('is false on a demo from before the doctor entry, and on a server that is no demo', () => {
    expect(offersDoctorEntry({ roles: ['admin'] })).toBe(false);
    expect(offersDoctorEntry({ roles: [] })).toBe(false);
    expect(offersDoctorEntry(null)).toBe(false);
    expect(offersDoctorEntry(undefined)).toBe(false);
  });

  it('is false when the doctor is already what "Enter the demo" comes in as', () => {
    expect(offersDoctorEntry({ roles: ['doctor'] })).toBe(false);
    expect(offersDoctorEntry({ roles: ['doctor', 'admin'] })).toBe(false);
  });

  it('reads the profile as the server sends it: the role survives parsing, unknown words do not add it', () => {
    const body = { name: 'Example Clinic', displayName: 'Example Clinic', logoHash: null, logoUrls: null };
    const withDoctor = parseOrgProfile({ ...body, demo: { roles: ['admin', 'doctor'], notice: 'Demo.' } });
    expect(offersDoctorEntry(withDoctor?.demo)).toBe(true);
    expect(offersDoctorEntry(parseDemoInfo({ roles: ['admin'], notice: 'Demo.' }))).toBe(false);
    expect(offersDoctorEntry(parseDemoInfo({ roles: ['admin', 'Doctor', 'surgeon'], notice: 'Demo.' }))).toBe(false);
    expect(offersDoctorEntry(parseOrgProfile(body)?.demo)).toBe(false);
  });

  it('the role it sends is the one word the server knows', () => {
    expect(DEMO_DOCTOR_ROLE).toBe('doctor');
  });
});

describe('demoEntryOnOpen: what the sign-in screen does, coming from the confirm card', () => {
  const both = { roles: ['admin', 'doctor'] as const };
  const adminOnly = { roles: ['admin'] as const };

  it('the main button enters with no role, whatever the server offers', () => {
    expect(demoEntryOnOpen('enter', { roles: [...both.roles] })).toEqual({});
    expect(demoEntryOnOpen('enter', { roles: [...adminOnly.roles] })).toEqual({});
    expect(demoEntryOnOpen('enter', null)).toEqual({});
  });

  it('"Enter as a doctor" enters as the doctor where the server offers the role', () => {
    expect(demoEntryOnOpen('doctor', { roles: [...both.roles] })).toEqual({ role: 'doctor' });
  });

  it('and enters nothing where it does not: never the admin in the doctor\'s place', () => {
    expect(demoEntryOnOpen('doctor', { roles: [...adminOnly.roles] })).toBeNull();
    expect(demoEntryOnOpen('doctor', null)).toBeNull();
  });

  it('the sign-in form, or no start at all, enters nothing', () => {
    expect(demoEntryOnOpen('account', { roles: [...both.roles] })).toBeNull();
    expect(demoEntryOnOpen(null, { roles: [...both.roles] })).toBeNull();
    expect(demoEntryOnOpen(undefined, { roles: [...both.roles] })).toBeNull();
  });

  it('the first entry is worded the same in both places', () => {
    expect(DEMO_ENTRY_LABEL).toBe('Enter the demo');
  });
});

describe('the button on the demo panel', () => {
  const entry = (props: Partial<React.ComponentProps<typeof DemoDoctorEntry>> = {}) => {
    const onEnter = jest.fn();
    const view = render(
      <DemoDoctorEntry demo={{ roles: ['admin', 'doctor'] }} entering={false} disabled={false} onEnter={onEnter} {...props} />,
    );
    return { ...view, onEnter };
  };

  it('says "Enter as a doctor" with one plain line about what that lets a visitor try', () => {
    const view = entry();
    expect(view.getByText('Enter as a doctor')).toBeTruthy();
    expect(view.getByText('A doctor, not an admin. Chart a made-up case in the anesthesia record.')).toBeTruthy();
    expect(DEMO_DOCTOR_ENTRY_LABEL).toBe('Enter as a doctor');
    // One line, and it promises nothing about doses or advice.
    expect(DEMO_DOCTOR_ENTRY_NOTE).not.toMatch(/dose|advice|recommend/i);
  });

  it('a tap enters, once', () => {
    const view = entry();
    fireEvent.press(view.getByText('Enter as a doctor'));
    expect(view.onEnter).toHaveBeenCalledTimes(1);
  });

  it('renders nothing on a server that does not offer the role', () => {
    expect(entry({ demo: { roles: ['admin'] } }).toJSON()).toBeNull();
    expect(entry({ demo: null }).toJSON()).toBeNull();
  });

  it('while an entry runs it cannot be tapped, and its own entry shows a spinner in place of the label', () => {
    const other = entry({ disabled: true });
    fireEvent.press(other.getByText('Enter as a doctor'));
    expect(other.onEnter).not.toHaveBeenCalled();

    const own = entry({ disabled: true, entering: true });
    expect(own.queryByText('Enter as a doctor')).toBeNull();
    // The line stays, so the panel does not jump.
    expect(own.getByText(DEMO_DOCTOR_ENTRY_NOTE)).toBeTruthy();
  });
});
