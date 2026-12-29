// The loader reads the bundled What's new file; under jest that is the shared fixture
// (jest.config.js moduleNameMapper), which proves the mapping and the import path.
import { whatsNew } from '../data';
import { phoneReleases } from '@firstline/shared/whatsNew';

describe('whatsNew data', () => {
  it('loads the releases', () => {
    expect(whatsNew.releases.length).toBeGreaterThan(0);
    expect(whatsNew.releases[0].unreleased).toBe(true);
  });

  it('works with the shared rules', () => {
    expect(phoneReleases(whatsNew, '1.0.1', false).open.map((r) => r.version)).toEqual(['1.1.0']);
  });
});
