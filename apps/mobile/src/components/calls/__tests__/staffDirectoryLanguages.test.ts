// The Contacts tab (staff directory) lists each colleague's languages with their levels, read
// from the synced users row (sync rules staff_directory: languages, language_levels).
import { speaksLine } from '@firstline/shared/constants/knownLanguages';

jest.mock('../../../hooks/powersync', () => ({ usePowerSyncQuery: jest.fn() }));
jest.mock('../../../stores/useCallDirectoryStore', () => ({
  selectContactsFallback: jest.fn(),
  useCallDirectoryStore: jest.fn(),
}));
jest.mock('../useCallDirectoryOwner', () => ({ useCallDirectoryOwner: jest.fn() }));
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('../../../config', () => ({ getApiUrl: jest.fn() }));
jest.mock('../../../utils/storage', () => ({ getStoredToken: jest.fn() }));

import { mapRow } from '../useStaffDirectory';

const row = {
  id: 'u1',
  first_name: 'Made',
  last_name: 'Up',
  email: 'made@example.test',
  account_type: null,
  doctor_specialty: '["Spine"]',
  image: null,
  languages: '["Arabic","English","Kurdish (Sorani)"]',
  language_levels: '{"Arabic":"native","English":"fluent"}',
};

describe('the staff directory row', () => {
  it('carries languages and levels from the synced row', () => {
    const user = mapRow(row);
    expect(user.languages).toEqual(['Arabic', 'English', 'Kurdish (Sorani)']);
    expect(user.languageLevels).toEqual({ Arabic: 'native', English: 'fluent' });
    expect(speaksLine(user.languages, user.languageLevels)).toBe(
      'Speaks Arabic · native, English · fluent, Kurdish (Sorani)',
    );
  });

  it('a row synced before the new columns shows no language line', () => {
    const user = mapRow({ ...row, languages: null, language_levels: null });
    expect(speaksLine(user.languages, user.languageLevels)).toBe('');
  });
});
