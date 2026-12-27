// Phase 9: the organization's colours on the phone (utils/orgThemeColors.ts), built from the
// profile the app caches per server, so they apply offline from the first screen.
import { lightColors, darkColors } from '../colors';
import { createTheme } from '../theme';
import { parseCachedOrgProfile } from '../orgProfile';
import {
  brandedColors,
  orgThemeFromProfile,
  orgThemeKey,
  PHONE_BRANDABLE_KEYS,
} from '../orgThemeColors';
import { contrastRatio, orgTheme } from '@firstline/shared/org';

const TEAL = '#0f766e';
const AMBER = '#b45309';

function cachedEntry(profile: Record<string, unknown>): string {
  return JSON.stringify({
    profile: {
      name: 'Clinic',
      displayName: 'Clinic',
      shortName: 'Clinic',
      logoHash: null,
      logoUrls: null,
      brandPatientPages: false,
      showPoweredBy: true,
      staffDocumentVersions: {},
      ...profile,
    },
    logoFile: null,
    logoHash: null,
    fetchedAt: 1,
  });
}

describe('orgThemeColors', () => {
  it('no colours: Firstline greyscale, the very same objects', () => {
    expect(orgThemeFromProfile(null)).toBeNull();
    expect(orgThemeFromProfile({ primaryColor: null, secondaryColor: null })).toBeNull();
    expect(orgThemeFromProfile({ primaryColor: 'teal', secondaryColor: null })).toBeNull();
    expect(createTheme('light').colors).toBe(lightColors);
    expect(createTheme('dark', null).colors).toBe(darkColors);
  });

  it('builds both modes from the cached profile (offline launch)', () => {
    const cached = parseCachedOrgProfile(
      cachedEntry({ primaryColor: TEAL, secondaryColor: AMBER, themeVersion: '1a2b3c4d' }),
    );
    expect(cached?.profile?.themeVersion).toBe('1a2b3c4d');
    const brand = orgThemeFromProfile(cached?.profile);
    expect(brand).not.toBeNull();
    const light = createTheme('light', brand!.light).colors;
    const dark = createTheme('dark', brand!.dark).colors;
    const expected = orgTheme(TEAL, AMBER);
    expect(light.primary).toBe(expected.light.primary);
    expect(light.primaryForeground).toBe(expected.light.primaryForeground);
    expect(light.primaryText).toBe(expected.light.primaryText);
    expect(light.ring).toBe(expected.light.ring);
    expect(dark.primary).toBe(expected.dark.primary);
    expect(dark.primaryText).toBe(expected.dark.primaryText);
  });

  it('changes only primary, its label, links and the ring; status colours never', () => {
    for (const mode of ['light', 'dark'] as const) {
      const base = mode === 'light' ? lightColors : darkColors;
      const branded = brandedColors(base, orgTheme('#991b1b', '#fde047')[mode]);
      const changedKeys = (Object.keys(base) as (keyof typeof base)[]).filter((k) => base[k] !== branded[k]);
      for (const key of changedKeys) expect(PHONE_BRANDABLE_KEYS).toContain(key);
      for (const key of ['error', 'errorText', 'destructive', 'success', 'successText', 'warning', 'warningText', 'accent', 'text', 'background'] as const) {
        if (key in base) expect(branded[key]).toBe(base[key]);
      }
    }
  });

  it('a label on the primary fill reads at 4.5:1 or more in both modes, for every test colour', () => {
    for (const hex of [TEAL, '#991b1b', '#fde047']) {
      for (const mode of ['light', 'dark'] as const) {
        const c = createTheme(mode, orgTheme(hex, null)[mode]).colors;
        expect(contrastRatio(c.primaryForeground, c.primary)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('rebuilds on the server version, or on the colours for older servers', () => {
    expect(orgThemeKey({ primaryColor: TEAL, secondaryColor: null, themeVersion: 'aa' })).toBe('v:aa');
    expect(orgThemeKey({ primaryColor: TEAL, secondaryColor: null, themeVersion: 'bb' })).not.toBe(
      orgThemeKey({ primaryColor: TEAL, secondaryColor: null, themeVersion: 'aa' }),
    );
    expect(orgThemeKey({ primaryColor: TEAL, secondaryColor: null })).toBe(`c:${TEAL}|`);
    expect(orgThemeKey(null)).toBe('none');
  });

  it('ignores a themeVersion that is not a short word', () => {
    const cached = parseCachedOrgProfile(cachedEntry({ primaryColor: TEAL, themeVersion: '<script>' }));
    expect(cached?.profile?.themeVersion).toBeUndefined();
  });
});
