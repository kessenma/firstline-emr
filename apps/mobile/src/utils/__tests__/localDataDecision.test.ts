import { changesLabel, decideLocalData, type LocalDataInputs } from '../localDataDecision';

const A = 'https://a.example.org';
const B = 'https://b.example.org';

const inputs = (over: Partial<LocalDataInputs> = {}): LocalDataInputs => ({
  lastServer: A,
  nextServer: A,
  lastUserByServer: { [A]: 'user-1' },
  nextUserId: undefined,
  pendingCount: 0,
  online: true,
  ownerSignedIn: false,
  ...over,
});

describe('decideLocalData', () => {
  it('keeps an empty or unknown database', () => {
    expect(decideLocalData(inputs({ lastServer: null, nextServer: B, pendingCount: 3 }))).toEqual({
      action: 'keep',
    });
  });

  it('keeps the data when the same person signs in again on the same server', () => {
    expect(decideLocalData(inputs({ nextUserId: 'user-1', pendingCount: 4 }))).toEqual({
      action: 'keep',
    });
  });

  it('keeps the data while only the same server is chosen again', () => {
    expect(decideLocalData(inputs({ nextServer: 'https://A.example.org/' }))).toEqual({
      action: 'keep',
    });
  });

  it('keeps the data when the previous person is unknown (install from before)', () => {
    expect(
      decideLocalData(inputs({ lastUserByServer: {}, nextUserId: 'user-2', pendingCount: 1 })),
    ).toEqual({ action: 'keep' });
  });

  it('clears for another server when nothing is unsent', () => {
    expect(decideLocalData(inputs({ nextServer: B }))).toEqual({ action: 'clear', reason: 'server' });
  });

  it('treats another port as another server', () => {
    expect(
      decideLocalData(
        inputs({ lastServer: 'http://localhost:3000', nextServer: 'http://localhost:3300' }),
      ),
    ).toEqual({ action: 'clear', reason: 'server' });
  });

  it('clears for another person on the same server when nothing is unsent', () => {
    expect(decideLocalData(inputs({ nextUserId: 'user-2' }))).toEqual({
      action: 'clear',
      reason: 'user',
    });
  });

  it('offers to send first while the owner is signed in and online', () => {
    expect(
      decideLocalData(inputs({ nextServer: B, pendingCount: 3, ownerSignedIn: true, online: true })),
    ).toEqual({
      action: 'ask',
      reason: 'server',
      pendingCount: 3,
      choices: ['send', 'discard', 'cancel'],
    });
  });

  it('offers only discard or cancel when offline', () => {
    expect(
      decideLocalData(inputs({ nextServer: B, pendingCount: 2, ownerSignedIn: true, online: false })),
    ).toMatchObject({ action: 'ask', choices: ['discard', 'cancel'] });
  });

  it('offers only discard or cancel when the owner is signed out', () => {
    expect(decideLocalData(inputs({ nextServer: B, pendingCount: 1 }))).toMatchObject({
      action: 'ask',
      reason: 'server',
      choices: ['discard', 'cancel'],
    });
  });

  it('never sends another person’s changes under the new person', () => {
    expect(
      decideLocalData(inputs({ nextUserId: 'user-2', pendingCount: 5, ownerSignedIn: true })),
    ).toEqual({ action: 'ask', reason: 'user', pendingCount: 5, choices: ['discard', 'cancel'] });
  });

  it('finds the last user whatever form the server key is in', () => {
    expect(
      decideLocalData(
        inputs({ lastUserByServer: { 'https://A.example.org:443': 'user-1' }, nextUserId: 'user-2' }),
      ),
    ).toEqual({ action: 'clear', reason: 'user' });
  });
});

describe('changesLabel', () => {
  it('counts changes', () => {
    expect(changesLabel(1)).toBe('1 change');
    expect(changesLabel(3)).toBe('3 changes');
  });
});
