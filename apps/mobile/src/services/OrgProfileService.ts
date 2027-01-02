// apps/mobile/src/services/OrgProfileService.ts
//
// The organization profile of the server the app points at (plan D12): name and logo,
// plus the current staff document versions. Fetched from GET /api/org/profile and
// cached per server address in MMKV, with the logo downloaded to the app's document
// directory so it still shows offline.
//
// - On start, on a server change and (lightly) on foreground: show the cache for the
//   active server at once, then fetch again. Foreground fetches again once the copy is older
//   than a minute, so a phone left open picks up what an admin changed elsewhere. No timer.
// - Every fetch asks the server itself, never the phone's HTTP cache (orgProfileFetchUrl).
// - After this phone changed something the profile reports (a beta feature switched in the
//   admin section), `betaFeaturesChanged` takes the server's answer at once and fetches again.
// - Network trouble keeps the cache; a 404 (older server) clears it to "none".
// - State is keyed by server, so one client's logo never shows on another client's server.
//
// A small external store (subscribe/getSnapshot) rather than a context, so the loading
// and login screens can read it before any provider is mounted.

import { getBaseUrl, setServerServices } from '../config';
import { storage } from '../utils/storage';
import {
  APP_LOGO_SIZE,
  demoInfoOf,
  interpretProfileResponse,
  isLogoFallbackUrl,
  logoCacheFileName,
  normalizeServerKey,
  orgProfileFetchHeaders,
  orgProfileFetchUrl,
  orgProfileStorageKey,
  parseCachedOrgProfile,
  resolveServerUrl,
  withBetaFeatures,
  type CachedOrgProfile,
} from '../utils/orgProfile';
import type { PublicOrgProfile } from '@firstline/shared/org';
import type { DemoInfo } from '@firstline/shared/demo';
import { setPatientDraftLanguages, setPatientLanguagesOff } from '@firstline/shared/constants/patientDraftLanguages';

type RNFSModule = typeof import('@dr.pogodin/react-native-fs');
let _rnfs: RNFSModule | null = null;
function getRNFS(): RNFSModule {
  if (!_rnfs) _rnfs = require('@dr.pogodin/react-native-fs') as RNFSModule;
  return _rnfs;
}

const LOGO_DIR = 'org-logos';
const FETCH_TIMEOUT_MS = 10000;
/**
 * Foreground refreshes are skipped when the last good fetch is newer than this: one minute,
 * which is also how long the server lets a client keep its answer.
 */
export const FOREGROUND_REFRESH_MS = 60 * 1000;

export interface OrgProfileState {
  /** Normalized address of the server this state belongs to. */
  serverKey: string;
  baseUrl: string;
  /** Null: no profile (nothing cached yet, or an older server). Show Firstline. */
  profile: PublicOrgProfile | null;
  /** Something an <Image> can show: the cached file, or the server URL until it's cached. */
  logoUri: string | null;
}

type Listener = () => void;

function logoDir(): string {
  return `${getRNFS().DocumentDirectoryPath}/${LOGO_DIR}`;
}

function fileUri(path: string): string {
  return path.startsWith('file://') ? path : `file://${path}`;
}

/**
 * The signed-in account's token, read only for a demo server's profile (orgProfileFetchHeaders).
 * Loaded when asked: the store is read before sign-in, and by tests that mock little.
 */
function signedInToken(): string | null {
  try {
    const { TokenStorage } = require('./TokenStorage') as typeof import('./TokenStorage');
    return TokenStorage.getAuthToken();
  } catch {
    return null;
  }
}

/** Fetch with a timeout. Hermes has no AbortSignal.timeout(). */
async function fetchWithTimeout(url: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Blob → data: URL. No Buffer on Hermes; FileReader is RN's own. */
function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the logo'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Tells the shared patient-language rule which draft patient languages (today: German) the
 * active server has switched on, so the phone reads a patient's language as the web does
 * (docs/features/languages, plan D7). Called with every profile the store takes on: the
 * cached one at start, a fetched one, another server's. No profile, or a profile without the
 * field (an older server, the setting unset): none is on, and a patient stored as "German"
 * is read as English.
 */
function tellPatientDraftLanguages(profile: PublicOrgProfile | null): void {
  try {
    setPatientDraftLanguages(profile?.patientDraftLanguages ?? null);
    // Machine-written patient languages an admin switched off (D23). Absent: all on.
    setPatientLanguagesOff(profile?.patientLanguagesOff ?? []);
  } catch {
    // The rule keeps what it had; nothing else depends on this call.
  }
}

class OrgProfileStore {
  private state: OrgProfileState;
  private listeners = new Set<Listener>();
  private inflight: Promise<void> | null = null;
  private inflightKey = '';
  private lastGoodFetch = new Map<string, number>();

  constructor() {
    this.state = this.stateFromCache(this.currentBaseUrl());
    tellPatientDraftLanguages(this.state.profile);
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): OrgProfileState => this.state;

  private emit(next: OrgProfileState) {
    this.state = next;
    tellPatientDraftLanguages(next.profile);
    this.listeners.forEach((l) => l());
  }

  private currentBaseUrl(): string {
    try {
      return getBaseUrl();
    } catch {
      return '';
    }
  }

  private readCache(serverKey: string): CachedOrgProfile | null {
    if (!serverKey) return null;
    try {
      return parseCachedOrgProfile(storage.getString(orgProfileStorageKey(serverKey)));
    } catch {
      return null;
    }
  }

  private writeCache(serverKey: string, entry: CachedOrgProfile) {
    try {
      storage.set(orgProfileStorageKey(serverKey), JSON.stringify(entry));
    } catch (error) {
      console.warn('[OrgProfile] Could not save the profile cache:', error);
    }
  }

  private logoUriFor(baseUrl: string, entry: CachedOrgProfile | null): string | null {
    const profile = entry?.profile;
    if (!entry || !profile?.logoUrls || !profile.logoHash) return null;
    if (entry.logoFile && entry.logoHash === profile.logoHash) {
      try {
        return fileUri(`${logoDir()}/${entry.logoFile}`);
      } catch {
        // Native module missing (tests): fall through to the server URL.
      }
    }
    return resolveServerUrl(baseUrl, profile.logoUrls[APP_LOGO_SIZE]);
  }

  private stateFromCache(baseUrl: string): OrgProfileState {
    const serverKey = normalizeServerKey(baseUrl);
    const entry = this.readCache(serverKey);
    return {
      serverKey,
      baseUrl,
      profile: entry?.profile ?? null,
      logoUri: this.logoUriFor(baseUrl, entry),
    };
  }

  /**
   * Make sure the state belongs to the active server: if the server changed, switch to
   * the new server's cached profile at once. Returns true when it switched.
   */
  syncServer(): boolean {
    const baseUrl = this.currentBaseUrl();
    const serverKey = normalizeServerKey(baseUrl);
    if (serverKey === this.state.serverKey) return false;
    this.emit(this.stateFromCache(baseUrl));
    return true;
  }

  /**
   * The demo block of the active server's profile, or null when that server isn't a demo
   * (docs/features/demo-mode-contract.md, section 1). Code outside React asks here;
   * components use `useOrgProfile().demo`. A profile without the field (older servers)
   * is not a demo.
   */
  getDemo(): DemoInfo | null {
    this.syncServer();
    return demoInfoOf(this.state.profile);
  }

  /** True when the active server says it is a demo. */
  isDemo(): boolean {
    return this.getDemo() !== null;
  }

  /**
   * Use a profile the server check has just fetched, without waiting for the next fetch.
   * Entering the demo needs this: the banner and the demo rules must hold from the first
   * signed-in screen, also when the follow-up fetch fails.
   */
  adopt(baseUrl: string, profile: PublicOrgProfile): void {
    const serverKey = normalizeServerKey(baseUrl);
    if (!serverKey) return;
    const previous = this.readCache(serverKey);
    const entry: CachedOrgProfile = {
      profile,
      logoFile: previous?.logoFile ?? null,
      logoHash: previous?.logoHash ?? null,
      fetchedAt: Date.now(),
    };
    this.writeCache(serverKey, entry);
    this.applyIfCurrent(serverKey, baseUrl, entry);
  }

  /** Show the active server's cache, then fetch its profile again. */
  refresh(): Promise<void> {
    this.syncServer();
    const { serverKey, baseUrl } = this.state;
    if (!serverKey) return Promise.resolve();
    if (this.inflight && this.inflightKey === serverKey) return this.inflight;
    this.inflightKey = serverKey;
    this.inflight = this.fetchProfile(serverKey, baseUrl).finally(() => {
      if (this.inflightKey === serverKey) this.inflight = null;
    });
    return this.inflight;
  }

  /**
   * This phone has just switched a beta feature and the server answered with the keys that are
   * on now. The copy here takes that answer at once, so what the feature shows or hides follows
   * without a restart, also when the fetch after it fails. Then the profile is fetched again;
   * a fetch that started before the switch may carry the old list, so it is waited for first
   * and not reused.
   */
  async betaFeaturesChanged(enabledKeys: readonly string[]): Promise<void> {
    this.syncServer();
    const { serverKey, baseUrl } = this.state;
    if (!serverKey) return;
    const cached = this.readCache(serverKey);
    if (cached?.profile) {
      const entry: CachedOrgProfile = { ...cached, profile: withBetaFeatures(cached.profile, enabledKeys) };
      this.writeCache(serverKey, entry);
      this.applyIfCurrent(serverKey, baseUrl, entry);
    }
    const before = this.inflightKey === serverKey ? this.inflight : null;
    if (before) await before.catch(() => undefined);
    await this.refresh();
  }

  /**
   * A demo visitor switched between surgical missions and telehealth (POST /api/demo/setup):
   * fetch the profile again, waiting for a fetch that started before the switch first, so the
   * screens read the newly narrowed modules and specialty names.
   */
  async demoSetupChanged(): Promise<void> {
    this.syncServer();
    const before = this.inflightKey === this.state.serverKey ? this.inflight : null;
    if (before) await before.catch(() => undefined);
    await this.refresh();
  }

  /** Foreground: refresh unless the last good fetch is recent. */
  refreshIfStale(): Promise<void> {
    this.syncServer();
    const last = this.lastGoodFetch.get(this.state.serverKey) ?? 0;
    if (Date.now() - last < FOREGROUND_REFRESH_MS) return Promise.resolve();
    return this.refresh();
  }

  private async fetchProfile(serverKey: string, baseUrl: string): Promise<void> {
    let status = 0;
    let json: unknown = null;
    try {
      // A demo visitor's own profile is narrowed by their answer (org-modules D14): the demo
      // gets the session; every other server's request carries none.
      const onDemo = demoInfoOf(this.readCache(serverKey)?.profile) !== null;
      const res = await fetchWithTimeout(orgProfileFetchUrl(baseUrl, Date.now()), {
        headers: orgProfileFetchHeaders(onDemo, onDemo ? signedInToken() : null),
      });
      status = res.status;
      if (res.ok) json = await res.json().catch(() => null);
    } catch {
      // Offline or timed out: keep the cache.
      return;
    }

    const outcome = interpretProfileResponse(status, json);
    if (outcome.kind === 'error') return;
    this.lastGoodFetch.set(serverKey, Date.now());

    // The server's own PowerSync and LiveKit addresses (plan D4), used from the next
    // connection on. Older servers say nothing: the app goes back to guessing.
    try {
      setServerServices(baseUrl, outcome.kind === 'profile' ? outcome.profile.services : undefined);
    } catch (error) {
      console.warn('[OrgProfile] Could not save the service addresses:', error);
    }

    const previous = this.readCache(serverKey);
    const profile = outcome.kind === 'profile' ? outcome.profile : null;
    let entry: CachedOrgProfile = {
      profile,
      logoFile: previous?.logoFile ?? null,
      logoHash: previous?.logoHash ?? null,
      fetchedAt: Date.now(),
    };

    // Logo gone, or replaced: drop the old file.
    if (entry.logoFile && entry.logoHash !== (profile?.logoHash ?? null)) {
      await this.deleteLogoFile(entry.logoFile);
      entry = { ...entry, logoFile: null, logoHash: null };
    } else if (entry.logoFile && !(await this.logoFileExists(entry.logoFile))) {
      entry = { ...entry, logoFile: null, logoHash: null };
    }
    this.writeCache(serverKey, entry);
    this.applyIfCurrent(serverKey, baseUrl, entry);

    if (profile?.logoUrls && profile.logoHash && !entry.logoFile) {
      const file = await this.downloadLogo(serverKey, baseUrl, profile);
      if (file) {
        // Re-read: the profile may have changed again while downloading.
        const latest = this.readCache(serverKey);
        if (latest?.profile?.logoHash === profile.logoHash) {
          const withLogo = { ...latest, logoFile: file, logoHash: profile.logoHash };
          this.writeCache(serverKey, withLogo);
          this.applyIfCurrent(serverKey, baseUrl, withLogo);
        } else {
          await this.deleteLogoFile(file);
        }
      }
    }
  }

  private applyIfCurrent(serverKey: string, baseUrl: string, entry: CachedOrgProfile) {
    if (this.state.serverKey !== serverKey) return;
    this.emit({
      serverKey,
      baseUrl,
      profile: entry.profile,
      logoUri: this.logoUriFor(baseUrl, entry),
    });
  }

  private async downloadLogo(
    serverKey: string,
    baseUrl: string,
    profile: PublicOrgProfile,
  ): Promise<string | null> {
    if (!profile.logoUrls || !profile.logoHash) return null;
    try {
      const rnfs = getRNFS();
      const dir = logoDir();
      if (!(await rnfs.exists(dir))) await rnfs.mkdir(dir);
      const name = logoCacheFileName(serverKey, profile.logoHash);
      const path = `${dir}/${name}`;
      if (await rnfs.exists(path)) return name;
      // fetch rather than RNFS.downloadFile: the logo route redirects to the Firstline
      // icon when storage is down, and only fetch tells us where we ended up. Caching
      // that icon under the logo's hash would keep it until the next upload.
      const res = await fetchWithTimeout(
        resolveServerUrl(baseUrl, profile.logoUrls[APP_LOGO_SIZE]),
      );
      if (!res.ok || isLogoFallbackUrl(res.url)) return null;
      const dataUrl = await blobToDataUrl(await res.blob());
      const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
      if (!base64) return null;
      const tmp = `${path}.download`;
      await rnfs.writeFile(tmp, base64, 'base64');
      await rnfs.moveFile(tmp, path);
      return name;
    } catch (error) {
      console.warn('[OrgProfile] Could not cache the logo:', error);
      return null;
    }
  }

  private async logoFileExists(name: string): Promise<boolean> {
    try {
      return await getRNFS().exists(`${logoDir()}/${name}`);
    } catch {
      return false;
    }
  }

  private async deleteLogoFile(name: string) {
    try {
      const rnfs = getRNFS();
      const path = `${logoDir()}/${name}`;
      if (await rnfs.exists(path)) await rnfs.unlink(path);
    } catch {
      // A leftover file is harmless.
    }
  }
}

export const orgProfileStore = new OrgProfileStore();
