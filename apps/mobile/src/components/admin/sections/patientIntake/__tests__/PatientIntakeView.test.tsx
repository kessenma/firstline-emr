// The phone admin's Telegram Intake Messages section, drawn with its real view model: the
// default message switch shows the language choice and locks the text, a language puts its
// stock message in the field and the preview, and the previous settings list the stored rows.
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { defaultTelegramPrompts } from '@firstline/shared/admin';

const mockGet = jest.fn();
const mockUpdate = jest.fn();
jest.mock('../../../../../utils/admin/adminApi', () => ({
  adminApi: {
    getPatientIntake: (...a: unknown[]) => mockGet(...a),
    updatePatientIntake: (...a: unknown[]) => mockUpdate(...a),
  },
}));
jest.mock('../../../../../services/TokenStorage', () => ({
  TokenStorage: { getUser: () => ({ id: 'u1', firstName: 'Omar', lastName: 'Haddad' }) },
}));
jest.mock('../../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../../utils/colors').lightColors,
}));
// The animated switch needs the native animation module; a plain view stands in for it (the
// row around it is the switch).
jest.mock('../../../../ui/ToggleSwitch', () => {
  const { View } = require('react-native');
  return { ToggleSwitch: () => <View /> };
});

import { PatientIntakeView } from '../PatientIntakeView';

const stock = defaultTelegramPrompts;

beforeEach(() => {
  mockGet.mockReset();
  mockUpdate.mockReset();
  mockGet.mockResolvedValue({
    success: true,
    patientIntakes: [
      {
        id: 'i1',
        intakeMessage: 'Hello from the clinic',
        confirmationMessage: '',
        mode: 'custom',
        updatedBy: { id: 'u-ana', firstName: 'Ana', lastName: 'Saleh' },
        updatedAt: '2026-12-01T10:00:00.000Z',
      },
    ],
  });
});

describe('PatientIntakeView', () => {
  it('opens on the stored message, with the built-in confirmation note and the previous settings', async () => {
    const screen = render(<PatientIntakeView />);
    await waitFor(() => expect(screen.getByLabelText('Intake message')).toBeTruthy());
    expect(screen.getByLabelText('Intake message').props.value).toBe('Hello from the clinic');
    expect(screen.queryByLabelText('English')).toBeNull();
    expect(screen.getByText(/the server sends its built-in thank-you/)).toBeTruthy();
    expect(screen.getByText('Previous settings')).toBeTruthy();
    expect(screen.getByText(/^Custom · Ana Saleh/)).toBeTruthy();
  });

  it('the default switch offers the languages, locks the text and fills the preview', async () => {
    const screen = render(<PatientIntakeView />);
    await waitFor(() => expect(screen.getByLabelText('Intake message')).toBeTruthy());
    await act(async () => {
      fireEvent.press(screen.getByRole('switch', { name: 'Use the default intake message' }));
    });
    expect(screen.getByLabelText('English')).toBeTruthy();
    const field = screen.getByLabelText('Intake message');
    expect(field.props.value).toBe(stock.intakeMessage.English);
    expect(field.props.editable).toBe(false);

    await act(async () => {
      fireEvent.press(screen.getByLabelText('French'));
    });
    expect(screen.getByLabelText('Intake message').props.value).toBe(stock.intakeMessage.French);
    expect(screen.getByLabelText(`Bot: ${stock.intakeMessage.French}`)).toBeTruthy();
  });

  it('the custom confirmation switch shows its field and the preview shows the text', async () => {
    const screen = render(<PatientIntakeView />);
    await waitFor(() => expect(screen.getByLabelText('Intake message')).toBeTruthy());
    expect(screen.queryByLabelText('Confirmation message')).toBeNull();
    await act(async () => {
      fireEvent.press(screen.getByRole('switch', { name: 'Send a custom confirmation message' }));
    });
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Confirmation message'), 'Thank you, we will call.');
    });
    expect(screen.getByLabelText('Bot, after the form: Thank you, we will call.')).toBeTruthy();
  });
});
