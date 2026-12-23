import {
  cleanSecrets,
  hasSecrets,
  parseSecrets,
  planSecretLoad,
  serializeSecrets,
} from '../sessionSecrets';

describe('sessionSecrets', () => {
  it('keeps only known keys with text values', () => {
    expect(
      cleanSecrets({ auth_token: 'a', powersync_token: '', user: 'x', powersync_token_expiry: 5 } as any),
    ).toEqual({ auth_token: 'a' });
    expect(cleanSecrets(null)).toEqual({});
  });

  it('round-trips through the stored text and treats junk as empty', () => {
    const text = serializeSecrets({ auth_token: 'a', powersync_token: 'p' });
    expect(parseSecrets(text)).toEqual({ auth_token: 'a', powersync_token: 'p' });
    expect(parseSecrets('not json')).toEqual({});
    expect(parseSecrets(null)).toEqual({});
    expect(hasSecrets({})).toBe(false);
    expect(hasSecrets({ auth_token: 'a' })).toBe(true);
  });

  describe('planSecretLoad', () => {
    it('moves tokens an older build left in MMKV, keeping the person signed in', () => {
      expect(
        planSecretLoad({ secure: {}, legacy: { auth_token: 'old' }, fallbackActive: false }),
      ).toEqual({ values: { auth_token: 'old' }, migrate: true });
    });

    it('uses the secure copy when MMKV has nothing', () => {
      expect(
        planSecretLoad({ secure: { auth_token: 's' }, legacy: {}, fallbackActive: false }),
      ).toEqual({ values: { auth_token: 's' }, migrate: false });
    });

    it('prefers a token still in MMKV over the secure copy (it is at least as new)', () => {
      expect(
        planSecretLoad({
          secure: { auth_token: 's', powersync_token: 'ps' },
          legacy: { auth_token: 'm' },
          fallbackActive: false,
        }),
      ).toEqual({ values: { auth_token: 'm', powersync_token: 'ps' }, migrate: true });
    });

    it('after a failed write, MMKV is the truth, a sign-out included', () => {
      expect(
        planSecretLoad({ secure: { auth_token: 'stale' }, legacy: {}, fallbackActive: true }),
      ).toEqual({ values: {}, migrate: true });
    });

    it('changes nothing while the secure store cannot be read', () => {
      expect(
        planSecretLoad({ secure: null, legacy: { auth_token: 'm' }, fallbackActive: false }),
      ).toEqual({ values: { auth_token: 'm' }, migrate: false });
      expect(planSecretLoad({ secure: null, legacy: {}, fallbackActive: true })).toEqual({
        values: {},
        migrate: false,
      });
    });
  });
});
