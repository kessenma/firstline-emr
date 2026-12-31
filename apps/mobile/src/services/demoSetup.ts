// apps/mobile/src/services/demoSetup.ts
//
// "Surgical missions or telehealth?" after the entry: the demo banner's switch (org-modules D14,
// docs/features/demo-per-visitor.md). A visitor's own account asks the server to show the other
// answer (POST /api/demo/setup { setup }, the account from the Bearer token, nothing else in the
// body), then the phone reads its profile again, so every screen follows the newly narrowed
// modules, statuses and specialty names. The server also moves the visitor's own made-up
// patients into the chosen status set; those rows reach the phone by sync like any change.
// The web's half is the banner in apps/web/components/demo/DemoBanner.tsx.

import type { DemoSetup } from '@firstline/shared/demo';

const SWITCH_TIMEOUT_MS = 10_000;

/** What the banner says when the switch did not work (the web says nothing and stays). */
export const DEMO_SETUP_PROBLEM = 'The demo could not be switched. Try again.';

export type DemoSetupSwitch = { ok: true; setup: DemoSetup } | { ok: false; error: string };

export interface DemoSetupDeps {
  /** The route's address on the active server. */
  url: () => string;
  token: () => string | null;
  fetch: typeof fetch;
  /** Read the profile again (orgProfileStore.demoSetupChanged). */
  profileChanged: () => Promise<void>;
}

function defaultDeps(): DemoSetupDeps {
  // Loaded when used: the banner is drawn by suites that mock little.
  const { getApiUrl } = require('../config') as typeof import('../config');
  const { TokenStorage } = require('./TokenStorage') as typeof import('./TokenStorage');
  const { orgProfileStore } = require('./OrgProfileService') as typeof import('./OrgProfileService');
  return {
    url: () => getApiUrl('/demo/setup'),
    token: () => TokenStorage.getAuthToken(),
    fetch: (...args) => fetch(...args),
    profileChanged: () => orgProfileStore.demoSetupChanged(),
  };
}

/** Switch this visitor's own demo to `to`. Never throws. */
export async function switchDemoSetup(to: DemoSetup, deps: DemoSetupDeps = defaultDeps()): Promise<DemoSetupSwitch> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SWITCH_TIMEOUT_MS);
  let response: Response;
  try {
    const token = deps.token();
    response = await deps.fetch(deps.url(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ setup: to }),
      signal: controller.signal,
    });
  } catch {
    return { ok: false, error: DEMO_SETUP_PROBLEM };
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) return { ok: false, error: DEMO_SETUP_PROBLEM };
  try {
    await deps.profileChanged();
  } catch {
    // The switch is made; the profile follows on the next fetch.
  }
  return { ok: true, setup: to };
}
