// apps/mobile/src/hooks/__tests__/specialtyAndStatusSet.test.ts
//
// The phone's pickers read the cached organization profile (org-modules D5, D7, Phase 5): the
// status set from the surgery module, the specialty names from `specialtyFields`. The profile
// here stands in for the one OrgProfileService keeps per server (also while offline).

import { renderHook } from '@testing-library/react-native';
import { SURGICAL_STATUSES, TELEHEALTH_STATUSES } from '@firstline/shared/patient';
import { DoctorSpecialties } from '@firstline/shared/constants';

let mockProfile: Record<string, unknown> | null = null;
jest.mock('../useOrgProfile', () => ({ useOrgProfile: () => ({ profile: mockProfile }) }));

import { useStatusSet } from '../useStatusSet';
import { useOfferedSpecialtyNames, useSpecialtyChoices } from '../useSpecialtyChoices';

const TELEHEALTH_PROFILE = {
  modules: [],
  specialtyFields: [
    {
      key: 'medicine',
      name: 'Medicine',
      beta: false,
      specialties: [
        { id: '1', key: 'medicine_family', name: 'Family medicine', onPatients: true },
        { id: '2', key: 'medicine_internal', name: 'Internal medicine', onPatients: true },
      ],
    },
    {
      key: 'mental_health',
      name: 'Mental health',
      beta: true,
      specialties: [
        { id: '3', key: 'mental_health', name: 'Mental health', onPatients: true },
        { id: '4', key: 'mental_health_psychiatry', name: 'Psychiatry', onPatients: true },
        { id: '5', key: 'staff_only', name: 'Peer supervisor', onPatients: false },
      ],
    },
  ],
};

afterEach(() => {
  mockProfile = null;
});

describe('useStatusSet', () => {
  it('is the surgical set with no profile, or with surgery on', () => {
    expect(renderHook(() => useStatusSet()).result.current).toEqual(SURGICAL_STATUSES);
    mockProfile = { modules: ['surgery'] };
    expect(renderHook(() => useStatusSet()).result.current).toEqual(SURGICAL_STATUSES);
  });

  it('is the telehealth set with surgery off', () => {
    mockProfile = TELEHEALTH_PROFILE;
    expect(renderHook(() => useStatusSet()).result.current).toEqual(TELEHEALTH_STATUSES);
  });
});

describe('useOfferedSpecialtyNames / useSpecialtyChoices', () => {
  it('offers the eight orthopedic names when the profile has no fields (older server)', () => {
    expect(renderHook(() => useOfferedSpecialtyNames('patients')).result.current).toEqual([...DoctorSpecialties]);
  });

  it("offers a telehealth organization's Medicine and mental health names only", () => {
    mockProfile = TELEHEALTH_PROFILE;
    const patients = renderHook(() => useOfferedSpecialtyNames('patients')).result.current;
    expect(patients).toEqual(['Family medicine', 'Internal medicine', 'Mental health', 'Psychiatry']);
    for (const ortho of DoctorSpecialties) expect(patients).not.toContain(ortho);
    // A name that doesn't go on patients is still offered to people.
    expect(renderHook(() => useOfferedSpecialtyNames('people')).result.current).toContain('Peer supervisor');
  });

  it('keeps names someone already holds, after the offered ones', () => {
    mockProfile = TELEHEALTH_PROFILE;
    const { result } = renderHook(() => useSpecialtyChoices('patients', ['Spine', 'Psychiatry', null]));
    expect(result.current).toEqual(['Family medicine', 'Internal medicine', 'Mental health', 'Psychiatry', 'Spine']);
  });
});
