import {
  EMPTY_INTAKE_MESSAGES,
  intakeMessagesChanged,
  intakeMessagesProblem,
  latestIntakeMessages,
} from '../patientIntakeMessages';

describe('latestIntakeMessages', () => {
  it('takes the newest saved texts and who saved them', () => {
    const state = latestIntakeMessages([
      {
        id: 'b',
        intakeMessage: 'Welcome',
        confirmationMessage: 'Thank you',
        updatedAt: '2026-12-01T10:00:00.000Z',
        updatedBy: { id: 'u1', firstName: 'Lina', lastName: 'Saad' },
      },
      { id: 'a', intakeMessage: 'Old' },
    ]);
    expect(state).toEqual({
      intakeMessage: 'Welcome',
      confirmationMessage: 'Thank you',
      updatedBy: 'Lina Saad',
      updatedAt: '2026-12-01T10:00:00.000Z',
    });
  });

  it('falls back to the email, and to empty texts when nothing is saved', () => {
    expect(
      latestIntakeMessages([{ id: 'a', intakeMessage: 'Hi', updatedBy: { id: 'u', email: 'x@y.z' } }])
        .updatedBy,
    ).toBe('x@y.z');
    expect(latestIntakeMessages([])).toBe(EMPTY_INTAKE_MESSAGES);
    expect(latestIntakeMessages(undefined)).toBe(EMPTY_INTAKE_MESSAGES);
  });
});

describe('intakeMessagesProblem', () => {
  it('needs an intake message; the confirmation may be empty', () => {
    expect(intakeMessagesProblem({ intakeMessage: '  ', confirmationMessage: 'x' })).toMatch(
      /required/,
    );
    expect(intakeMessagesProblem({ intakeMessage: 'Hi', confirmationMessage: '' })).toBeNull();
  });
});

describe('intakeMessagesChanged', () => {
  it('compares both texts', () => {
    const a = { intakeMessage: 'Hi', confirmationMessage: 'Bye' };
    expect(intakeMessagesChanged(a, { ...a })).toBe(false);
    expect(intakeMessagesChanged(a, { ...a, confirmationMessage: 'Ciao' })).toBe(true);
  });
});
