// apps/mobile/src/services/sessionRights.ts
//
// Ask the server for the signed-in user (GET /api/user/{id}, Bearer auth token). AuthContext
// turns the answer into the rights the phone acts on (utils/sessionUser.decideRightsRefresh).

import { getApiUrl } from '../config';
import { TokenStorage } from './TokenStorage';
import type { ServerUserReply } from '../utils/sessionUser';

const TIMEOUT_MS = 10_000;

/**
 * The server's answer, or null when it couldn't be reached. No usable auth token
 * (missing or expired) is answered like the server would: 401.
 */
export async function fetchServerUser(userId: string): Promise<ServerUserReply> {
  const token = TokenStorage.getAuthToken();
  if (!token) return { status: 401, body: null };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(getApiUrl(`/user/${encodeURIComponent(userId)}`), {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        // Rights must come from the server, never from the phone's HTTP cache.
        'Cache-Control': 'no-cache',
      },
      signal: controller.signal,
    });
    const body = await response.json().catch(() => null);
    return { status: response.status, body };
  } catch (error) {
    console.warn(
      '[sessionRights] Could not reach the server:',
      error instanceof Error ? error.name : 'unknown error',
    );
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}
