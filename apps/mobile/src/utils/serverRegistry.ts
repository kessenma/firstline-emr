// apps/mobile/src/utils/serverRegistry.ts
//
// Pure helpers behind the server settings in config/index.ts (organization sign-in plan,
// F1 and D4): the recent-servers list, the service addresses a server advertises, and the
// one-time upgrade for installs from before "choose your organization".

import { normalizeServerAddress } from './serverAddress';
import { plainTransportAllowed, usableAddress } from './encryptedTransport';

export interface RecentServer {
  baseUrl: string;
  /** The organization's name when we last checked; null for older servers. */
  displayName: string | null;
  lastUsedAt: number;
}

export const MAX_RECENT_SERVERS = 5;

export interface ServerServices {
  powersync: string | null;
  livekit: string | null;
}

const key = (baseUrl: string): string => {
  const n = normalizeServerAddress(baseUrl);
  return n.ok ? n.baseUrl : baseUrl.trim().toLowerCase();
};

/** Parse the stored list; drops anything malformed. Newest first. */
export function parseRecentServers(raw: string | null | undefined): RecentServer[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    const out: RecentServer[] = [];
    for (const item of list) {
      if (!item || typeof item !== 'object' || typeof item.baseUrl !== 'string') continue;
      const n = normalizeServerAddress(item.baseUrl);
      if (!n.ok) continue;
      out.push({
        baseUrl: n.baseUrl,
        displayName:
          typeof item.displayName === 'string' && item.displayName.trim() ? item.displayName : null,
        lastUsedAt: typeof item.lastUsedAt === 'number' ? item.lastUsedAt : 0,
      });
    }
    return out.sort((a, b) => b.lastUsedAt - a.lastUsedAt).slice(0, MAX_RECENT_SERVERS);
  } catch {
    return [];
  }
}

/**
 * Put a server at the top of the recent list: one entry per server (scheme, host and
 * port), newest first, at most `max`. A null name keeps the name we had.
 */
export function addRecentServer(
  list: RecentServer[],
  entry: RecentServer,
  max: number = MAX_RECENT_SERVERS,
): RecentServer[] {
  const k = key(entry.baseUrl);
  const previous = list.find((s) => key(s.baseUrl) === k);
  const merged: RecentServer = {
    baseUrl: k,
    displayName: entry.displayName ?? previous?.displayName ?? null,
    lastUsedAt: entry.lastUsedAt,
  };
  return [merged, ...list.filter((s) => key(s.baseUrl) !== k)]
    .sort((a, b) => b.lastUsedAt - a.lastUsedAt)
    .slice(0, max);
}

/** Remove one server from the recent list. */
export function removeRecentServer(list: RecentServer[], baseUrl: string): RecentServer[] {
  const k = key(baseUrl);
  return list.filter((s) => key(s.baseUrl) !== k);
}

export function parseStoredServices(raw: string | null | undefined): ServerServices | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw);
    if (!o || typeof o !== 'object') return null;
    return {
      powersync: typeof o.powersync === 'string' && o.powersync ? o.powersync : null,
      livekit: typeof o.livekit === 'string' && o.livekit ? o.livekit : null,
    };
  } catch {
    return null;
  }
}

const toWs = (url: string): string =>
  url.replace(/^http(s?):\/\//i, (_m, s: string) => (s ? 'wss://' : 'ws://'));

/**
 * The PowerSync and LiveKit addresses to use (plan D4). In order:
 *   PowerSync: a manual override from Settings, the server's advertised address, the guess.
 *   LiveKit:   the server's advertised address (as ws/wss), the guess.
 * A release build skips stored http:// and ws:// addresses (utils/encryptedTransport.ts).
 */
export function resolveServiceUrls<T extends { POWERSYNC_URL: string; LIVEKIT_URL: string }>(
  derived: T,
  advertised: ServerServices | null,
  hasManualPowerSyncOverride: boolean,
  allowPlain: boolean = plainTransportAllowed(),
): T {
  const advertisedPowerSync = usableAddress(advertised?.powersync, allowPlain);
  const advertisedLiveKit = usableAddress(advertised?.livekit, allowPlain);
  const powersync =
    !hasManualPowerSyncOverride && advertisedPowerSync ? advertisedPowerSync : null;
  const livekit = advertisedLiveKit ? toWs(advertisedLiveKit) : null;
  return {
    ...derived,
    POWERSYNC_URL: powersync ?? derived.POWERSYNC_URL,
    LIVEKIT_URL: livekit ?? derived.LIVEKIT_URL,
  };
}

/** What the app knows on the first start of this version. */
export interface UpgradeInputs {
  /** The upgrade already ran. */
  alreadyDone: boolean;
  /** The id of a stored signed-in user, if any. */
  storedUserId: string | null;
  /** Any other sign the app was used before: a token, a server setting, a local database. */
  hasOtherSignsOfUse: boolean;
  /** The server the app points at now (production unless changed). */
  activeBaseUrl: string;
}

export interface UpgradePlan {
  /** Mark the current server as chosen, so nobody is asked or signed out. */
  markChosen: boolean;
  /** The server the local database belongs to, when the app was used before. */
  localDataServer: string | null;
  /** The user the local database belongs to, when someone is signed in. */
  localDataUserId: string | null;
}

/** First start of this version: keep existing installs on their server (plan, First open). */
export function planUpgrade(input: UpgradeInputs): UpgradePlan | null {
  if (input.alreadyDone) return null;
  const used = !!input.storedUserId || input.hasOtherSignsOfUse;
  if (!used) return { markChosen: false, localDataServer: null, localDataUserId: null };
  return {
    markChosen: true,
    localDataServer: key(input.activeBaseUrl),
    localDataUserId: input.storedUserId,
  };
}
