// Who a visitor may enter a demo as, and the second button on the sign-in screen's demo panel:
// "Enter as a clinician" shows only when the server's profile lists the role, and says what that
// entry lets a visitor try on the phone.
import React from 'react';
import { ActivityIndicator } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { parseDemoInfo, parseOrgProfile } from '../../../utils/orgProfile';
import {
  DEMO_DOCTOR_ENTRY_LABEL,
  DEMO_DOCTOR_ENTRY_NOTE,
  DEMO_DOCTOR_ROLE,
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

describe('the button on the demo panel', () => {
  const entry = (props: Partial<React.ComponentProps<typeof DemoDoctorEntry>> = {}) => {
    const onEnter = jest.fn();
    const view = render(
      <DemoDoctorEntry demo={{ roles: ['admin', 'doctor'] }} entering={false} disabled={false} onEnter={onEnter} {...props} />,
    );
    return { ...view, onEnter };
  };

  it('says "Enter as a clinician" with one plain line about what that lets a visitor try', () => {
    const view = entry();
    expect(view.getByText('Enter as a clinician')).toBeTruthy();
    expect(view.getByText('A clinician, not an admin. Chart a made-up case in the anesthesia record.')).toBeTruthy();
    expect(DEMO_DOCTOR_ENTRY_LABEL).toBe('Enter as a clinician');
    // One line, and it promises nothing about doses or advice.
    expect(DEMO_DOCTOR_ENTRY_NOTE).not.toMatch(/dose|advice|recommend/i);
  });

  it('a tap enters, once', () => {
    const view = entry();
    fireEvent.press(view.getByText('Enter as a clinician'));
    expect(view.onEnter).toHaveBeenCalledTimes(1);
  });

  it('renders nothing on a server that does not offer the role', () => {
    expect(entry({ demo: { roles: ['admin'] } }).toJSON()).toBeNull();
    expect(entry({ demo: null }).toJSON()).toBeNull();
  });

  it('while an entry runs it cannot be tapped, and its own entry shows a spinner beside the label', () => {
    const other = entry({ disabled: true });
    fireEvent.press(other.getByText('Enter as a clinician'));
    expect(other.onEnter).not.toHaveBeenCalled();

    const own = entry({ disabled: true, entering: true });
    // The shared Button's `loading`: spinner in front, label kept (the button keeps its width).
    expect(own.UNSAFE_getAllByType(ActivityIndicator)).toHaveLength(1);
    fireEvent.press(own.getByText('Enter as a clinician'));
    expect(own.onEnter).not.toHaveBeenCalled();
    // The line stays, so the panel does not jump.
    expect(own.getByText(DEMO_DOCTOR_ENTRY_NOTE)).toBeTruthy();
  });
});
