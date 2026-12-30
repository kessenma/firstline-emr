import { formatAppVersion } from '../appVersion';

describe('formatAppVersion', () => {
  it('is the version, then the build in brackets', () => {
    expect(formatAppVersion('1.0.141', '142')).toBe('1.0.141 (142)');
    expect(formatAppVersion('1.1.0', '150')).toBe('1.1.0 (150)');
  });

  it('leaves out a build that is missing or the same as the version', () => {
    expect(formatAppVersion('1.0', '')).toBe('1.0');
    expect(formatAppVersion('1.0', null)).toBe('1.0');
    expect(formatAppVersion('1.0', '1.0')).toBe('1.0');
  });

  it('says unknown when the bundle has no version', () => {
    expect(formatAppVersion('', '3')).toBe('unknown (3)');
    expect(formatAppVersion(undefined, undefined)).toBe('unknown');
  });
});
