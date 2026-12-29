// usePatientIntakeViewModel: the "last saved by" name stays after a save. GET answers
// `updatedBy` as the person ({ firstName, lastName, email }); the POST answers the stored row,
// where `updatedBy` is the user's id, so the name went blank after every save. The person who
// just saved is the signed-in admin.
import { act, renderHook, waitFor } from '@testing-library/react-native';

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
    mockGet.mockResolvedValue({
      success: true,
      patientIntakes: [
        {
          id: 'i1',
          intakeMessage: 'Hello',
          confirmationMessage: 'Thanks',
          updatedBy: { id: 'u-ana', firstName: 'Ana', lastName: 'Saleh', email: 'ana@example.org' },
          updatedAt: '2026-12-01T10:00:00.000Z',
        },
      ],
    });
    // The stored row, as POST /api/admin/POST/patient-intake answers it.
    mockUpdate.mockResolvedValue({
      success: true,
      patientIntake: {
        id: 'i1',
        intakeMessage: 'Hello again',
        confirmationMessage: 'Thanks',
        updatedBy: USER_ID,
        updatedAt: '2026-12-29T10:00:00.000Z',
      },
    });
  });

  it('keeps a name in "last saved by" after a save', async () => {
    const { result } = renderHook(() => usePatientIntakeViewModel());
    await waitFor(() => expect(result.current.saved.updatedBy).toBe('Ana Saleh'));
    act(() => result.current.setIntakeMessage('Hello again'));
    await act(async () => {
      await result.current.save();
    });
    expect(result.current.saved).toMatchObject({
      intakeMessage: 'Hello again',
      updatedBy: 'Omar Haddad',
      updatedAt: '2026-12-29T10:00:00.000Z',
    });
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
});
