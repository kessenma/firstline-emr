import { demoBlockedMessage } from '../utils/demoBlocked';
import { TokenStorage } from './TokenStorage';
import { getBaseUrl } from '../config';
import { sessionEvents } from './sessionEvents';
import { phoneAppHeaders } from './phoneApp';
import { addressForLog, errorForLog } from '../utils/logSafe';

interface RequestOptions extends RequestInit {
  requiresAuth?: boolean;
}

interface ApiResponse<T = any> {
  data?: T;
  error?: string;
  status: number;
  /** True when a demo server refused the action (403 with `demo: true`). */
  demoBlocked?: boolean;
}

class ApiClient {
  // Server root (no /api): endpoints passed in start with /api/. Without an explicit base the
  // client follows the configured server (getBaseUrl), like the other services; it used to
  // default to http://localhost:3000, so every call missed the real server.
  private baseUrl: string | null;

  constructor(baseUrl: string | null = null) {
    this.baseUrl = baseUrl;
  }

  /**
   * Pin the base URL (tests, tools). Pass null to follow the configured server again.
   */
  setBaseUrl(url: string | null): void {
    this.baseUrl = url;
  }

  /**
   * Get the current base URL
   */
  getBaseUrl(): string {
    return this.baseUrl ?? getBaseUrl();
  }

  /**
   * Make an authenticated API request
   */
  private async request<T = any>(
    endpoint: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<T>> {
    const { requiresAuth = true, headers = {}, ...restOptions } = options;

    const url = `${this.getBaseUrl()}${endpoint}`;
    const baseHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      // This build, for the server's Phone Builds list (services/phoneApp.ts).
      ...phoneAppHeaders(),
    };
    const extraHeaders = Array.isArray(headers)
      ? {}
      : (headers as Record<string, string>);
    const finalHeaders: Record<string, string> = {
      ...baseHeaders,
      ...extraHeaders,
    };

    // Add JWT token if authentication is required
    if (requiresAuth) {
      // Use Auth token from TokenStorage (NOT PowerSync token!)
      const authToken = TokenStorage.getAuthToken();
      if (authToken) {
        finalHeaders.Authorization = `Bearer ${authToken}`;
        console.log('🔐 Added JWT auth token to request headers');
      } else {
        console.warn('⚠️ No JWT auth token found for authenticated request');
        return {
          error: 'Authentication required',
          status: 401,
        };
      }
    }

    try {
      console.log(`📡 API Request: ${options.method || 'GET'} ${addressForLog(url)}`);

      const response = await fetch(url, {
        ...restOptions,
        headers: finalHeaders,
      });

      console.log(`📡 API Response: ${response.status} ${response.statusText}`);

      if (!response.ok) {
        // Try to parse error message from response
        const errorData = await response.json().catch(() => ({}));

        // A demo server's "not allowed" (403, demo: true). The session is fine: show the
        // server's text and leave the stored sign-in alone.
        const demoMessage = demoBlockedMessage(response.status, errorData);
        if (demoMessage) {
          return {
            error: demoMessage,
            status: response.status,
            demoBlocked: true,
          };
        }

        const errorMessage =
          errorData.error ||
          errorData.message ||
          `Request failed: ${response.statusText}`;

        // Refused: AuthContext asks the server about the session and signs out through
        // its one sign-out path if it is over (clearing storage here left the app half
        // signed out).
        if (response.status === 401) {
          console.log('🔐 Unauthorized response, asking AuthContext to check the session');
          sessionEvents.emitUnauthorized();
        }

        return {
          error: errorMessage,
          status: response.status,
        };
      }

      const data = await response.json();
      return {
        data,
        status: response.status,
      };
    } catch (error) {
      console.error('❌ API request error:', errorForLog(error));
      return {
        error:
          error instanceof Error ? error.message : 'Network request failed',
        status: 0,
      };
    }
  }

  /**
   * GET request
   */
  async get<T = any>(
    endpoint: string,
    options: Omit<RequestOptions, 'method' | 'body'> = {},
  ): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, {
      ...options,
      method: 'GET',
    });
  }

  /**
   * POST request
   */
  async post<T = any>(
    endpoint: string,
    data?: any,
    options: Omit<RequestOptions, 'method' | 'body'> = {},
  ): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, {
      ...options,
      method: 'POST',
      body: data ? JSON.stringify(data) : undefined,
    });
  }

  /**
   * PATCH request
   */
  async patch<T = any>(
    endpoint: string,
    data?: any,
    options: Omit<RequestOptions, 'method' | 'body'> = {},
  ): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, {
      ...options,
      method: 'PATCH',
      body: data ? JSON.stringify(data) : undefined,
    });
  }

  /**
   * PUT request
   */
  async put<T = any>(
    endpoint: string,
    data?: any,
    options: Omit<RequestOptions, 'method' | 'body'> = {},
  ): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, {
      ...options,
      method: 'PUT',
      body: data ? JSON.stringify(data) : undefined,
    });
  }

  /**
   * DELETE request
   */
  async delete<T = any>(
    endpoint: string,
    options: Omit<RequestOptions, 'method' | 'body'> = {},
  ): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, {
      ...options,
      method: 'DELETE',
    });
  }
}

// Export singleton instance
export const apiClient = new ApiClient();
