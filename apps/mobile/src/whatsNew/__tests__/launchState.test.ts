// The start of a run (W4): a fresh install is nothing stored and no server chosen, read while
// App.tsx loads; it gets its stamp at once. An update keeps what was stored, and the Profile
// list's "New" tags compare with the set as it was at the start.
jest.mock('../seenStore', () => {
  const memory: { value: string | null } = { value: null };
  return {
    __memory: memory,
    SEEN_KEY: 'whatsNew.seenLines',
    readStoredSeen: () => memory.value,
    writeStoredSeen: jest.fn((text: string) => {
      memory.value = text;
    }),
  };
});
jest.mock('../../config', () => {
  const chosen = { value: false };
  return { __chosen: chosen, isServerChosen: () => chosen.value };
});

import { parseSeen, serializeSeen } from '@firstline/shared/whatsNew';
import { captureLaunchState, _forgetLaunchState } from '../launchState';
import { freshInstallStamp } from '../rules';
import { whatsNew } from '../data';

const store = jest.requireMock('../seenStore') as { __memory: { value: string | null }; writeStoredSeen: jest.Mock };
const config = jest.requireMock('../../config') as { __chosen: { value: boolean } };

beforeEach(() => {
  _forgetLaunchState();
  store.__memory.value = null;
  store.writeStoredSeen.mockClear();
  config.__chosen.value = false;
});

describe('captureLaunchState', () => {
  it('a fresh install: stamped at once, and nothing is tagged New', () => {
    const state = captureLaunchState();
    expect(state.isFreshInstall).toBe(true);
    expect(state.storedAtStart).toBeNull();
    expect(store.__memory.value).toBe(serializeSeen(freshInstallStamp(whatsNew)));
    expect(state.seenAtStart).toEqual(freshInstallStamp(whatsNew));
  });

  it('an update from a build without this feature: nothing written, every line tagged New', () => {
    config.__chosen.value = true;
    const state = captureLaunchState();
    expect(state.isFreshInstall).toBe(false);
    expect(store.writeStoredSeen).not.toHaveBeenCalled();
    expect(state.seenAtStart).toBeNull();
  });

  it('an update with a stored set: kept as it was, and it is what the tags compare with', () => {
    config.__chosen.value = true;
    store.__memory.value = '["0000abcd"]';
    const state = captureLaunchState();
    expect(state).toEqual({ storedAtStart: '["0000abcd"]', isFreshInstall: false, seenAtStart: parseSeen('["0000abcd"]') });
    expect(store.writeStoredSeen).not.toHaveBeenCalled();
  });

  it('read once: a server chosen later in the run does not change the answer', () => {
    expect(captureLaunchState().isFreshInstall).toBe(true);
    config.__chosen.value = true;
    expect(captureLaunchState().isFreshInstall).toBe(true);
    expect(store.writeStoredSeen).toHaveBeenCalledTimes(1);
  });
});
