// apps/mobile/src/utils/admin/phoneBuildsApi.ts
// The admin call behind the phone's Phone Builds section (PRG10): which app build each signed-in
// phone runs, and the counts below the minimum and unknown. Pure: the fetch, the address and the
// token come in, so this is tested without the app.
//
//   GET /api/admin/GET/phone-builds → PhoneBuildsReport (@firstline/shared/version)
import {
  FIRST_VERSION_THAT_REPORTS,
  type PhoneBuildRow,
  type PhoneBuildsReport,
  type PhoneMinimums,
} from '@firstline/shared/version';
import type { AdminCallDeps } from './betaFeaturesApi';

export async function loadPhoneBuilds(deps: AdminCallDeps): Promise<PhoneBuildsReport> {
  if (!deps.token) throw new Error('Sign in again to see phone builds.');
  const res = await deps.fetch(deps.apiUrl('/admin/GET/phone-builds'), {
    headers: { Authorization: `Bearer ${deps.token}` },
  });
  if (!res.ok) {
    throw new Error(res.status === 401 ? 'Sign in again to see phone builds.' : 'Could not load phone builds.');
  }
  return (await res.json()) as PhoneBuildsReport;
}

const PLATFORM_NAMES = { ios: 'iPhone', android: 'Android' } as const;

export function platformName(platform: PhoneBuildRow['platform']): string {
  return platform ? PLATFORM_NAMES[platform] : 'Phone';
}

function phones(n: number): string {
  return `${n} ${n === 1 ? 'phone' : 'phones'}`;
}

/** The summary lines, as the web section words them. */
export function phoneBuildsSummary(report: Pick<PhoneBuildsReport, 'counts' | 'minimums'>): {
  below: string;
  unknown: string;
  total: string;
} {
  const one = (p: keyof PhoneMinimums) =>
    `${PLATFORM_NAMES[p]} ${report.minimums[p] === null ? 'none' : `build ${report.minimums[p]}`}`;
  return {
    below: `${phones(report.counts.belowMinimum)} on a build older than the minimum`,
    unknown: `${phones(report.counts.unknown)} on an unknown build (older than ${FIRST_VERSION_THAT_REPORTS})`,
    total: `${phones(report.counts.phones)} signed in · Minimum: ${one('ios')} · ${one('android')}`,
  };
}

/** "3 h ago" style, from the row's ISO time; "just now" under a minute. */
export function lastSeenLabel(iso: string, now: Date = new Date()): string {
  const ms = now.getTime() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 60_000) return 'just now';
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.floor(h / 24)} days ago`;
}
