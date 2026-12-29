import { getApiUrl } from '../../config';
import { getStoredToken } from '../storage';
import { demoBlockedMessage } from '../demoBlocked';
import { errorForLog } from '../logSafe';
import { sessionEvents } from '../../services/sessionEvents';

export interface AdminApiHealth {
  isAccessible: boolean;
  hasAuth: boolean;
  /**
   * The server said the session is missing or has ended (401). AuthContext checks the
   * session and says so itself when it signs out, so the dashboard shows no second alert.
   */
  sessionEnded?: boolean;
  error?: string;
}

export const ADMIN_SESSION_ENDED_TEXT = 'Your session has ended. Sign in again.';
export const NOT_AN_ADMIN_TEXT = 'This account is not an admin on this server.';

/**
 * What one answer of the admin ping says. Admin routes answer 401 for a missing or ended
 * session and 403 for a signed-in person who isn't an admin (web lib/org/http.ts).
 */
export function readAdminHealthAnswer(
  status: number,
  contentType: string | null,
  bodyText: string,
): AdminApiHealth {
  // A demo server's "not allowed" is a 403 too, and says nothing about the sign-in.
  if (status === 403 && demoBlockedMessage(403, bodyText)) {
    return { isAccessible: true, hasAuth: true };
  }
  if (status === 401) {
    return { isAccessible: true, hasAuth: false, sessionEnded: true, error: ADMIN_SESSION_ENDED_TEXT };
  }
  if (status === 403) {
    return { isAccessible: true, hasAuth: false, error: NOT_AN_ADMIN_TEXT };
  }
  if (status >= 500) {
    return {
      isAccessible: false,
      hasAuth: true,
      error: `The server had a problem answering (${status}). Try again in a moment.`,
    };
  }
  if (status < 200 || status >= 300) {
    return { isAccessible: false, hasAuth: true, error: `The admin API answered ${status}.` };
  }
  if (!contentType?.includes('application/json')) {
    return {
      isAccessible: false,
      hasAuth: true,
      error: `API returned HTML instead of JSON. This usually means the endpoint doesn't exist or there's a server error.`,
    };
  }
  return { isAccessible: true, hasAuth: true };
}

/**
 * Check if the admin API is accessible and returning valid responses
 */
export async function checkAdminApiHealth(): Promise<AdminApiHealth> {
  try {
    const token = await getStoredToken();

    if (!token) {
      return {
        isAccessible: false,
        hasAuth: false,
        error: 'No authentication token found',
      };
    }

    const url = getApiUrl('/admin/GET/existing-admins');
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });
    console.log('[API Debug] Response status:', response.status);

    const bodyText = response.ok ? '' : await response.text().catch(() => '');
    const health = readAdminHealthAnswer(response.status, response.headers.get('content-type'), bodyText);
    // Ended or missing session: AuthContext asks the server and signs out only if it is over.
    if (health.sessionEnded) sessionEvents.emitUnauthorized();
    return health;
  } catch (error) {
    console.error('[API Debug] Error:', errorForLog(error));
    return {
      isAccessible: false,
      hasAuth: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
