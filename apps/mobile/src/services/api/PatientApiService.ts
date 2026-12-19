// apps/mobile/src/services/api/PatientApiService.ts
// Patient API service: creates patients over HTTP (bulk upload). Reads go through PowerSync
// hooks, not this class.

import {
  BaseApiService,
  ApiRequestOptions,
  ApiResponse,
  ApiError,
} from './BaseApiService';
import { Patient } from '../../types/patient';

export class PatientApiService extends BaseApiService {
  private static instance: PatientApiService | null = null;
  private cacheKey = 'patients';

  private constructor() {
    super();
    this.setupInterceptors();
  }

  /**
   * Get singleton instance
   */
  static getInstance(): PatientApiService {
    if (!PatientApiService.instance) {
      PatientApiService.instance = new PatientApiService();
    }
    return PatientApiService.instance;
  }

  /**
   * Setup request/response interceptors
   */
  private setupInterceptors(): void {
    // Add authentication interceptor
    this.addRequestInterceptor({
      onRequest: async options => {
        const token = this.getAuthToken();
        if (token && !options.headers?.Authorization) {
          options.headers = {
            ...options.headers,
            Authorization: `Bearer ${token}`,
          };
        }
        return options;
      },
    });

    // Add response caching interceptor
    this.addResponseInterceptor({
      onResponse: async response => {
        // Cache successful responses for offline fallback
        if (response.source === 'http' && response.synced) {
          await this.setCachedResponse(this.cacheKey, response);
        }
        return response;
      },
    });
  }

  // ============================================================================
  // HTTP API Methods
  // ============================================================================

  /**
   * Create a new patient (HTTP)
   */
  async createPatient(
    patient: Omit<Patient, 'id'>,
  ): Promise<ApiResponse<Patient>> {
    // Paths are relative to getApiUrl(), which already ends in /api; the server's routes are
    // /api/patient and /api/patient/[id].
    return this.request<Patient>('/patient', {
      method: 'POST',
      body: patient,
    });
  }

  // ============================================================================
  // PowerSync Implementation (Required by BaseApiService)
  // ============================================================================

  /**
   * No patient endpoint is served from PowerSync here (createPatient is HTTP only).
   */
  protected async powerSyncRequest<T>(
    _endpoint: string,
    _options: ApiRequestOptions,
  ): Promise<ApiResponse<T>> {
    throw new ApiError(
      'Endpoint not supported for PowerSync',
      undefined,
      'powersync',
      false,
    );
  }

  protected shouldUsePowerSync(_endpoint: string): boolean {
    return false;
  }

  /**
   * Cache management
   */
  protected async getCachedResponse<T>(
    _endpoint: string,
  ): Promise<ApiResponse<T> | null> {
    // TODO: Implement proper caching
    return null;
  }

  protected async setCachedResponse<T>(
    _key: string,
    _response: ApiResponse<T>,
  ): Promise<void> {
    // TODO: Implement proper caching
  }

  /**
   * Reset singleton instance (for testing)
   */
  static reset(): void {
    PatientApiService.instance = null;
  }
}
