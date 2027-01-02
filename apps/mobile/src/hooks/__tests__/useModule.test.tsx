// The organization modules seam on the phone (hooks/useModule.ts): what each profile shape
// means. A profile without `modules` is today's app (surgery on); the anesthesia record needs
// surgery and its Beta switch (docs/features/org-modules/README.md, D1, D2).
import { renderHook } from '@testing-library/react-native';

let mockProfile: Record<string, unknown> | null = null;
jest.mock('../useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: mockProfile }),
}));
jest.mock('../../services/OrgProfileService', () => ({
  orgProfileStore: { getSnapshot: () => ({ profile: mockProfile, logoUri: null }) },
}));

import { ANESTHESIA_RECORD_MODULE, SURGERY_MODULE, moduleOnNow, modulesOnNow, useModule, useModules } from '../useModule';
import { useAnesthesiaFeature } from '../useAnesthesiaFeature';

function seam() {
  const surgery = renderHook(() => useModule(SURGERY_MODULE)).result.current;
  const anesthesia = renderHook(() => useModule(ANESTHESIA_RECORD_MODULE)).result.current;
  const wrapper = renderHook(() => useAnesthesiaFeature()).result.current.enabled;
  const all = renderHook(() => useModules()).result.current;
  return { surgery, anesthesia, wrapper, all, now: { surgery: moduleOnNow(SURGERY_MODULE), all: modulesOnNow() } };
}

beforeEach(() => {
  mockProfile = null;
});

describe('a profile without modules: the defaults, today\'s app', () => {
  it('no profile cached yet: surgery on, the record off', () => {
    expect(seam()).toEqual({ surgery: true, anesthesia: false, wrapper: false, all: ['surgery'], now: { surgery: true, all: ['surgery'] } });
  });

  it('a server from before the seam with the Beta switch on: both on, as before', () => {
    mockProfile = { displayName: 'Org', betaFeatures: ['anesthesia_record'] };
    expect(seam()).toEqual({
      surgery: true,
      anesthesia: true,
      wrapper: true,
      all: ['surgery', 'anesthesia_record'],
      now: { surgery: true, all: ['surgery', 'anesthesia_record'] },
    });
  });
});

describe('a profile with modules', () => {
  it('surgery listed: on; the record follows its Beta switch', () => {
    mockProfile = { displayName: 'Org', modules: ['surgery'], betaFeatures: [] };
    expect(seam()).toMatchObject({ surgery: true, anesthesia: false, wrapper: false, all: ['surgery'] });
    mockProfile = { displayName: 'Org', modules: ['surgery', 'anesthesia_record'], betaFeatures: ['anesthesia_record'] };
    expect(seam()).toMatchObject({ surgery: true, anesthesia: true, wrapper: true });
  });

  it('surgery not listed: off, and the record with it even when its Beta switch is on', () => {
    mockProfile = { displayName: 'Org', modules: [], betaFeatures: ['anesthesia_record'] };
    expect(seam()).toEqual({ surgery: false, anesthesia: false, wrapper: false, all: [], now: { surgery: false, all: [] } });
  });

  it('keys this build does not know are ignored', () => {
    mockProfile = { displayName: 'Org', modules: ['surgery', 'consult_queue'] };
    expect(seam()).toMatchObject({ surgery: true, all: ['surgery'] });
  });
});
