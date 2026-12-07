// apps/mobile/src/services/ServerCheckService.ts
//
// Asks an address whether it is a Firstline server, before anyone signs in to it
// (organization sign-in plan, D2). The decisions are in utils/serverCheck.ts.

import {
  classifyProfileAnswer,
  classifyProvidersAnswer,
  type HttpAnswer,
  type ServerCheckResult,
} from '../utils/serverCheck';

const CHECK_TIMEOUT_MS = 10_000;

/** GET a JSON route with a timeout. Hermes has no AbortSignal.timeout(). */
async function getJson(url: string): Promise<HttpAnswer> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    let json: unknown = null;
    const type = res.headers?.get?.('content-type') ?? '';
    if (/json/i.test(type)) {
      json = await res.json().catch(() => null);
    } else {
      // Some proxies drop the content type; only trust a body that parses as JSON.
      const text = await res.text().catch(() => '');
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
    }
    return { ok: true, status: res.status, json, finalUrl: res.url || null };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}

/** Check a normalized base URL (see utils/serverAddress). */
export async function checkServer(baseUrl: string): Promise<ServerCheckResult> {
  const profile = await getJson(`${baseUrl}/api/org/profile`);
  const first = classifyProfileAnswer(baseUrl, profile);
  if (first !== 'check_providers') return first;
  const providers = await getJson(`${baseUrl}/api/auth/providers`);
  return classifyProvidersAnswer(baseUrl, providers);
}
