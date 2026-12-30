// usePatientIntakeViewModel: what a save sends and what the editor shows after it.
// - The "last saved by" name stays after a save. GET answers `updatedBy` as the person
//   ({ firstName, lastName, email }); the POST answers the stored row, where `updatedBy` is the
//   user's id. The person who just saved is the signed-in admin.
// - "Use the default message" saves the stock text with `mode: 'default'`, as the web does.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { defaultTelegramPrompts } from '@firstline/shared/admin';

const mockGet = jest.fn();
const mockUpdate = jest.fn();
jest.mock('../../../utils/admin/adminApi', () => ({
  adminApi: {
    getPatientIntake: (...a: unknown[]) => mockGet(...a),
    updatePatientIntake: (...a: unknown[]) => mockUpdate(...a),
  },
}));
const mockUser = { current: { id: 'u-omar', firstName: 'Omar', lastName: 'Haddad', email: 'omar@example.org' } as unknown };
jest.mock('../../../services/TokenStorage', () => ({
  TokenStorage: { getUser: () => mockUser.current },
}));

import { usePatientIntakeViewModel } from '../usePatientIntakeViewModel';

const USER_ID = '11111111-2222-4333-8444-555555555555';

describe('usePatientIntakeViewModel', () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockUpdate.mockReset();
    mockUser.current = { id: 'u-omar', firstName: 'Omar', lastName: 'Haddad', email: 'omar@example.org' };
    mockGet.mockResolvedValue({
      success: true,
      patientIntakes: [
        {
          id: 'i1',
          intakeMessage: 'Hello',
          confirmationMessage: 'Thanks',
          mode: 'custom',
          updatedBy: { id: 'u-ana', firstName: 'Ana', lastName: 'Saleh', email: 'ana@example.org' },
          updatedAt: '2026-12-01T10:00:00.000Z',
        },
      ],
    });
    // The stored row, as POST /api/admin/POST/patient-intake answers it.
    mockUpdate.mockImplementation(async (body: Record<string, unknown>) => ({
      success: true,
      patientIntake: {
        id: 'i1',
        ...body,
        updatedBy: USER_ID,
        updatedAt: '2026-12-29T10:00:00.000Z',
      },
    }));
  });

  it('keeps a name in "last saved by" after a save', async () => {
    const { result } = renderHook(() => usePatientIntakeViewModel());
    await waitFor(() => expect(result.current.saved.updatedBy).toBe('Ana Saleh'));
    expect(result.current.history).toHaveLength(1);
    act(() => result.current.setIntakeMessage('Hello again'));
    await act(async () => {
      await result.current.save();
    });
    expect(mockUpdate).toHaveBeenCalledWith({
      intakeMessage: 'Hello again',
      confirmationMessage: 'Thanks',
      mode: 'custom',
    });
    expect(result.current.saved).toMatchObject({
      updatedBy: 'Omar Haddad',
      updatedAt: '2026-12-29T10:00:00.000Z',
    });
    expect(result.current.saved.draft.intakeMessage).toBe('Hello again');
    expect(result.current.hasUnsavedChanges).toBe(false);
  });

  it('shows no name rather than an id when the signed-in user is unknown', async () => {
    mockUser.current = null;
    const { result } = renderHook(() => usePatientIntakeViewModel());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => {
      await result.current.save();
    });
    expect(result.current.saved.updatedBy).toBeNull();
  });

  it('saves the default message in the picked language with mode default, and keeps it as default', async () => {
    const { result } = renderHook(() => usePatientIntakeViewModel());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setDefaultMessage(true));
    act(() => result.current.setLanguage('Arabic'));
    expect(result.current.draft.intakeMessage).toBe(defaultTelegramPrompts.intakeMessage.Arabic);
    expect(result.current.hasUnsavedChanges).toBe(true);
    await act(async () => {
      await result.current.save();
    });
    expect(mockUpdate).toHaveBeenCalledWith({
      intakeMessage: defaultTelegramPrompts.intakeMessage.Arabic,
      confirmationMessage: defaultTelegramPrompts.confirmationMessage.Arabic,
      mode: 'default',
    });
    expect(result.current.saved.draft).toMatchObject({ mode: 'default', language: 'Arabic' });
    // The previous settings are read again after the save, as the web does.
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
  });

  it('turning the custom confirmation off sends it empty, so the built-in one is used', async () => {
    const { result } = renderHook(() => usePatientIntakeViewModel());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.draft.customConfirmation).toBe(true);
    act(() => result.current.setCustomConfirmation(false));
    expect(result.current.preview.confirmation).toBeNull();
    await act(async () => {
      await result.current.save();
    });
    expect(mockUpdate).toHaveBeenCalledWith({ intakeMessage: 'Hello', confirmationMessage: '', mode: 'custom' });
  });

  it('refuses an empty intake message without calling the server', async () => {
    const { result } = renderHook(() => usePatientIntakeViewModel());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setIntakeMessage('   '));
    let answer: unknown;
    await act(async () => {
      answer = await result.current.save();
    });
    expect(answer).toEqual({ ok: false, message: 'The intake message is required.' });
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});
