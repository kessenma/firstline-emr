// Version numbers as a server reports them (docs/features/versions-and-whats-new/plan.md, D12).
import { describe, expect, test } from 'bun:test';
import { compareReleases, isReleaseVersion, parseSemver, versionCommit, versionLabel } from './index';

describe('parseSemver', () => {
  test('reads releases, prereleases and build parts', () => {
    expect(parseSemver('1.2.3')).toEqual({ major: 1, minor: 2, patch: 3, prerelease: null, build: null });
    expect(parseSemver('1.2.3-rc.1')?.prerelease).toBe('rc.1');
    expect(parseSemver('1.2.3+12.abc1234')?.build).toBe('12.abc1234');
    expect(parseSemver('0.0.0-abc1234')?.prerelease).toBe('abc1234');
  });

  test('refuses what is not a version', () => {
    for (const v of ['1.0', 'v1.2.3', '1.2', '01.2.3', '1.2.3-', '', ' ', 'main', null, 3, undefined]) {
      expect(parseSemver(v)).toBeNull();
    }
  });
});

describe('release numbers', () => {
  test('only x.y.z counts as a release', () => {
    expect(isReleaseVersion('1.2.3')).toBe(true);
    expect(isReleaseVersion('1.0')).toBe(false);
    expect(isReleaseVersion('1.2.3+4.abc1234')).toBe(false);
    expect(isReleaseVersion('0.0.0-abc1234')).toBe(false);
  });

  test('ordered by number, not by text', () => {
    expect(compareReleases('1.10.0', '1.9.0')!).toBeGreaterThan(0);
    expect(compareReleases('1.2.3', '1.2.3')).toBe(0);
    expect(compareReleases('2.0.0', '10.0.0')!).toBeLessThan(0);
    expect(compareReleases('1.0', '1.0.0')).toBeNull();
  });
});

describe('versionLabel', () => {
  test('a release, commits after one, and no release yet', () => {
    expect(versionLabel('1.2.0')).toBe('1.2.0');
    expect(versionLabel('1.2.0+12.abc1234')).toBe('1.2.0 plus 12 commits');
    expect(versionLabel('1.2.0+1.abc1234')).toBe('1.2.0 plus 1 commit');
    expect(versionLabel('0.0.0-abc1234')).toBe('no release yet');
    expect(versionLabel('0.0.0-unknown')).toBe('no release yet');
    expect(versionLabel('1.3.0-rc.1')).toBe('1.3.0-rc.1');
  });

  test('anything else is shown as it is', () => {
    expect(versionLabel('weird')).toBe('weird');
  });
});

describe('versionCommit', () => {
  test('the commit a version names', () => {
    expect(versionCommit('1.2.0+12.abc1234')).toBe('abc1234');
    expect(versionCommit('0.0.0-abc1234')).toBe('abc1234');
    expect(versionCommit('1.2.0')).toBeNull();
    expect(versionCommit('0.0.0-unknown')).toBeNull();
  });
});
