// apps/mobile/src/utils/__tests__/sensitiveCopy.test.ts
import { SENSITIVE_COPY_MS, sensitiveCopyStep } from '../sensitiveCopy';

const AT = 1_000_000;

describe('sensitiveCopyStep', () => {
  test('waits for a minute', () => {
    expect(SENSITIVE_COPY_MS).toBe(60_000);
    expect(sensitiveCopyStep({ copiedAt: AT, leftApp: false }, AT + 59_999, true)).toBe('wait');
    expect(sensitiveCopyStep({ copiedAt: AT, leftApp: true }, AT + 59_999, false)).toBe('wait');
  });

  test('Android: the module clears it if the clipboard still holds that copy, after a visit elsewhere too', () => {
    expect(sensitiveCopyStep({ copiedAt: AT, leftApp: false }, AT + 60_000, true)).toBe('clear-if-same-copy');
    expect(sensitiveCopyStep({ copiedAt: AT, leftApp: true }, AT + 600_000, true)).toBe('clear-if-same-copy');
  });

  test('iOS: cleared when the app stayed in front, left alone after a visit to another app', () => {
    expect(sensitiveCopyStep({ copiedAt: AT, leftApp: false }, AT + 60_000, false)).toBe('clear-if-same-text');
    expect(sensitiveCopyStep({ copiedAt: AT, leftApp: true }, AT + 60_000, false)).toBe('forget');
  });
});
