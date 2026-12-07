// apps/mobile/src/utils/serverCheck.ts
//
// "Is this a Firstline server?" (organization sign-in plan, Flows → First open). Pure: the
// fetching lives in services/ServerCheckService. Two requests at most:
//
//   GET /api/org/profile     200 JSON with displayName → Firstline (name, logo)
//                            404                       → ask /api/auth/providers
//   GET /api/auth/providers  JSON with `credentials`   → Firstline, older version
//   anything else (HTML, other JSON, captive portal)   → not Firstline
//   no answer / timeout                                → unreachable

import type { PublicOrgProfile } from '@firstline/shared/org';
import { parseOrgProfile } from './orgProfile';
import { hostLabel, normalizeServerAddress } from './serverAddress';

export type ServerCheckResult =
  | { kind: 'firstline'; baseUrl: string; profile: PublicOrgProfile }
  | { kind: 'firstline_older'; baseUrl: string }
  | { kind: 'not_firstline'; baseUrl: string; message: string }
  | { kind: 'unreachable'; baseUrl: string; message: string };

/** One HTTP answer, reduced to what the check needs. */
export type HttpAnswer =
  | { ok: true; status: number; json: unknown; finalUrl?: string | null }
  | { ok: false };

export const NOT_FIRSTLINE_MESSAGE = "This doesn't look like a Firstline server.";

export function unreachableMessage(baseUrl: string): string {
  return `Couldn't reach ${hostLabel(baseUrl)}. Check the address and your connection.`;
}

function serverErrorMessage(baseUrl: string): string {
  return `${hostLabel(baseUrl)} isn't answering properly right now. Try again in a moment.`;
}

/** Where a redirect ended up, when that is another server. */
function redirectedElsewhere(baseUrl: string, finalUrl: string | null | undefined): string | null {
  if (!finalUrl) return null;
  const to = normalizeServerAddress(finalUrl);
  const from = normalizeServerAddress(baseUrl);
  if (!from.ok) return null;
  if (!to.ok) return finalUrl;
  return to.baseUrl === from.baseUrl ? null : to.baseUrl;
}

function notFirstline(baseUrl: string, finalUrl?: string | null): ServerCheckResult {
  const elsewhere = redirectedElsewhere(baseUrl, finalUrl);
  return {
    kind: 'not_firstline',
    baseUrl,
    message: elsewhere
      ? `This address forwards to ${hostLabel(elsewhere)}. Try entering that address instead.`
      : NOT_FIRSTLINE_MESSAGE,
  };
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * Classify the /api/org/profile answer. Returns 'check_providers' when the server has no
 * profile route (404): it may be a Firstline server from before organization profiles.
 */
export function classifyProfileAnswer(
  baseUrl: string,
  answer: HttpAnswer,
): ServerCheckResult | 'check_providers' {
  if (!answer.ok) return { kind: 'unreachable', baseUrl, message: unreachableMessage(baseUrl) };
  if (answer.status === 404) return 'check_providers';
  if (answer.status >= 500) {
    return { kind: 'unreachable', baseUrl, message: serverErrorMessage(baseUrl) };
  }
  if (answer.status < 200 || answer.status >= 300) return notFirstline(baseUrl, answer.finalUrl);
  if (redirectedElsewhere(baseUrl, answer.finalUrl)) return notFirstline(baseUrl, answer.finalUrl);

  if (!isObject(answer.json) || typeof answer.json.displayName !== 'string') {
    return notFirstline(baseUrl);
  }
  const profile = parseOrgProfile(answer.json);
  if (!profile) return notFirstline(baseUrl);
  return { kind: 'firstline', baseUrl, profile };
}

/** Classify the /api/auth/providers answer (asked only after a 404 for the profile). */
export function classifyProvidersAnswer(baseUrl: string, answer: HttpAnswer): ServerCheckResult {
  if (!answer.ok) return { kind: 'unreachable', baseUrl, message: unreachableMessage(baseUrl) };
  if (answer.status >= 500) {
    return { kind: 'unreachable', baseUrl, message: serverErrorMessage(baseUrl) };
  }
  if (answer.status !== 200) return notFirstline(baseUrl, answer.finalUrl);
  if (redirectedElsewhere(baseUrl, answer.finalUrl)) return notFirstline(baseUrl, answer.finalUrl);
  if (isObject(answer.json) && 'credentials' in answer.json) {
    return { kind: 'firstline_older', baseUrl };
  }
  return notFirstline(baseUrl);
}

/** The name to show for a checked server. */
export function checkedServerName(result: ServerCheckResult): string {
  if (result.kind === 'firstline') return result.profile.displayName;
  if (result.kind === 'firstline_older') return 'Firstline server (older version)';
  return hostLabel(result.baseUrl);
}
