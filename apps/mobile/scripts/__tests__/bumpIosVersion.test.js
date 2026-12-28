// apps/mobile/scripts/bump-ios-version.js: every upload raises only the build number; the
// marketing version moves at a release (docs/features/versions-and-whats-new/plan.md, D2).
const { nextVersion } = require('../bump-ios-version');

const current = { major: 1, minor: 0, patch: 141, build: 142 };

describe('nextVersion', () => {
  it('raises only the build number by default and for "build"', () => {
    expect(nextVersion(current)).toEqual({ major: 1, minor: 0, patch: 141, build: 143 });
    expect(nextVersion(current, 'build')).toEqual({ major: 1, minor: 0, patch: 141, build: 143 });
  });

  it('moves the marketing version for a release, and the build number with it', () => {
    expect(nextVersion(current, 'patch')).toEqual({ major: 1, minor: 0, patch: 142, build: 143 });
    expect(nextVersion(current, 'minor')).toEqual({ major: 1, minor: 1, patch: 0, build: 143 });
    expect(nextVersion(current, 'major')).toEqual({ major: 2, minor: 0, patch: 0, build: 143 });
  });

  it('refuses a type it does not know instead of guessing', () => {
    expect(() => nextVersion(current, 'pacth')).toThrow('Unknown bump type');
  });

  it('leaves the version it was given alone', () => {
    nextVersion(current, 'minor');
    expect(current).toEqual({ major: 1, minor: 0, patch: 141, build: 142 });
  });
});
