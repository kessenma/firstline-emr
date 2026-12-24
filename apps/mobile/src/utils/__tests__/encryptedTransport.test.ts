import {
  ENCRYPTED_CALL_REASON,
  encryptedCallAddress,
  isPlainTransport,
  plainTransportAllowed,
  powersyncAddressProblem,
  usableAddress,
} from '../encryptedTransport';

describe('encryptedTransport', () => {
  it('jest runs as a development build', () => {
    expect(plainTransportAllowed()).toBe(true);
  });

  it('follows the build: a release build does not accept plain addresses', () => {
    const g = globalThis as { __DEV__?: boolean };
    const before = g.__DEV__;
    try {
      g.__DEV__ = false;
      expect(plainTransportAllowed()).toBe(false);
      expect(usableAddress('http://192.168.1.20:6061')).toBeNull();
      expect(usableAddress('https://sync.emr.example.org')).toBe('https://sync.emr.example.org');
    } finally {
      g.__DEV__ = before;
    }
  });

  it('knows which addresses are plain', () => {
    expect(isPlainTransport('http://emr.example.org')).toBe(true);
    expect(isPlainTransport('HTTP://emr.example.org')).toBe(true);
    expect(isPlainTransport(' ws://localhost:7880')).toBe(true);
    expect(isPlainTransport('https://emr.example.org')).toBe(false);
    expect(isPlainTransport('wss://livekit.emr.example.org')).toBe(false);
    expect(isPlainTransport(null)).toBe(false);
    expect(isPlainTransport('')).toBe(false);
  });

  describe('usableAddress', () => {
    it('release: refuses http:// and ws://, keeps https:// and wss://', () => {
      expect(usableAddress('http://localhost:6061', false)).toBeNull();
      expect(usableAddress('ws://10.0.2.2:7880', false)).toBeNull();
      expect(usableAddress('https://sync.emr.example.org', false)).toBe('https://sync.emr.example.org');
      expect(usableAddress('wss://livekit.emr.example.org', false)).toBe('wss://livekit.emr.example.org');
    });

    it('development: keeps plain addresses', () => {
      expect(usableAddress('http://localhost:6061', true)).toBe('http://localhost:6061');
      expect(usableAddress('ws://10.0.2.2:7880', true)).toBe('ws://10.0.2.2:7880');
    });

    it('empty input gives null', () => {
      expect(usableAddress(null, true)).toBeNull();
      expect(usableAddress(undefined, false)).toBeNull();
      expect(usableAddress('   ', true)).toBeNull();
    });
  });

  describe('encryptedCallAddress', () => {
    it('release: refuses a ws:// or http:// call address with a sentence', () => {
      expect(() => encryptedCallAddress('ws://livekit.emr.example.org', false)).toThrow(ENCRYPTED_CALL_REASON);
      expect(() => encryptedCallAddress('http://192.168.1.20:7880', false)).toThrow(ENCRYPTED_CALL_REASON);
      expect(encryptedCallAddress('wss://livekit.emr.example.org', false)).toBe('wss://livekit.emr.example.org');
    });

    it('development: a local ws:// call address is used', () => {
      expect(encryptedCallAddress('ws://localhost:7880', true)).toBe('ws://localhost:7880');
    });
  });

  describe('powersyncAddressProblem', () => {
    it('an empty field means the server decides: no problem', () => {
      expect(powersyncAddressProblem('', false)).toBeNull();
      expect(powersyncAddressProblem('  ', true)).toBeNull();
    });

    it('release: https:// only', () => {
      expect(powersyncAddressProblem('https://sync.emr.example.org', false)).toBeNull();
      expect(powersyncAddressProblem('http://192.168.1.20:6061', false)).toBe(
        'The PowerSync address must start with https://',
      );
      expect(powersyncAddressProblem('sync.emr.example.org', false)).toBe(
        'The PowerSync address must start with https://',
      );
    });

    it('development: http:// or https://', () => {
      expect(powersyncAddressProblem('http://localhost:6061', true)).toBeNull();
      expect(powersyncAddressProblem('ftp://x', true)).toBe(
        'The PowerSync address must start with http:// or https://',
      );
    });
  });
});
