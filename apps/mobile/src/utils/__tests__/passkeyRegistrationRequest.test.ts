import {
  passkeyOptionsBody,
  passkeyRegistrationHeaders,
  passkeyVerifyBody,
} from '../passkeyRegistrationRequest';

describe('passkey registration requests', () => {
  it('sends the stored session token when there is one', () => {
    expect(passkeyRegistrationHeaders('abc')).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer abc',
    });
    expect(passkeyRegistrationHeaders(null)).toEqual({ 'Content-Type': 'application/json' });
    expect(passkeyRegistrationHeaders('')).toEqual({ 'Content-Type': 'application/json' });
  });

  it('options carry the email, the own id and the signup registration token', () => {
    expect(JSON.parse(passkeyOptionsBody('a@example.test'))).toEqual({ email: 'a@example.test' });
    expect(
      JSON.parse(passkeyOptionsBody('a@example.test', { userId: 'u1', registrationToken: 'r1' })),
    ).toEqual({ email: 'a@example.test', userId: 'u1', registrationToken: 'r1' });
  });

  it('verify carries the signed challenge and the registration token', () => {
    expect(
      JSON.parse(passkeyVerifyBody({ id: 'c1' }, 'ch1', 'ios Device', { registrationToken: 'r1' })),
    ).toEqual({
      credential: { id: 'c1' },
      deviceName: 'ios Device',
      challengeToken: 'ch1',
      registrationToken: 'r1',
    });
  });
});
