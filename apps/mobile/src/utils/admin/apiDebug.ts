import { getApiUrl } from '../../config';
import { getStoredToken } from '../storage'; // Fix import path
import { demoBlockedMessage } from '../demoBlocked';
import { errorForLog } from '../logSafe';

/**
 * Check if the admin API is accessible and returning valid responses
 */
export async function checkAdminApiHealth(): Promise<{
  isAccessible: boolean;
  hasAuth: boolean;
  error?: string;
}> {
  try {
    const token = await getStoredToken();

    if (!token) {
      return {
        isAccessible: false,
        hasAuth: false,
        error: 'No authentication token found',
      };
    }

    console.log('[API Debug] Testing API connection...');
    console.log('[API Debug] Has token:', !!token);

    // Try a simple endpoint
    const url = getApiUrl('/admin/GET/existing-admins');
    console.log('[API Debug] Testing URL:', url);

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });

    console.log('[API Debug] Response status:', response.status);
    console.log(
      '[API Debug] Content-Type:',
      response.headers.get('content-type'),
    );

    // A demo server's "not allowed" is a 403 too, and says nothing about the sign-in.
    if (
      response.status === 403 &&
      demoBlockedMessage(403, await response.text().catch(() => ''))
    ) {
      return { isAccessible: true, hasAuth: true };
    }

    if (response.status === 401 || response.status === 403) {
      return {
        isAccessible: true,
        hasAuth: false,
        error: 'Authentication failed. Token may be invalid or expired.',
      };
    }

    const contentType = response.headers.get('content-type');
    if (!contentType?.includes('application/json')) {
      console.error('[API Debug] The answer is not JSON, status:', response.status);
      return {
        isAccessible: false,
        hasAuth: true,
        error: `API returned HTML instead of JSON. This usually means the endpoint doesn't exist or there's a server error.`,
      };
    }

    return {
      isAccessible: true,
      hasAuth: true,
    };
  } catch (error) {
    console.error('[API Debug] Error:', errorForLog(error));
    return {
      isAccessible: false,
      hasAuth: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
