// apps/mobile/src/hooks/useOrgTheme.ts
//
// The organization's colours of the server the app points at (design-system Phase 9), for
// ThemeProvider. Read from the cached profile, so they apply offline from the first screen;
// rebuilt only when the server's themeVersion changes (Q20). No colours: null (Firstline's
// greyscale theme). Mounted once in App.tsx.

import { useMemo, useSyncExternalStore } from 'react';
import { orgProfileStore } from '../services/OrgProfileService';
import { orgThemeFromProfile, orgThemeKey, type OrgThemeByMode } from '../utils/orgThemeColors';

export function useOrgTheme(): OrgThemeByMode | null {
  const { profile } = useSyncExternalStore(orgProfileStore.subscribe, orgProfileStore.getSnapshot);
  const key = orgThemeKey(profile);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => orgThemeFromProfile(profile), [key]);
}
