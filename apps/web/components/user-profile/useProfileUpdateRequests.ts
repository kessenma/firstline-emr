// components/user-profile/useProfileUpdateRequests.ts
'use client';

import { useState, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import type { ProfileUpdateRequest } from '@firstline/shared/admin';
import { profileRequestPath } from '@firstline/shared/user';

export type { ProfileUpdateRequest };

interface CreateRequestParams {
  fieldName: 'doctorSpecialty' | 'accountType';
  /** Ignored by the server (it reads the current value itself); kept for older callers. */
  currentValue?: any;
  requestedValue: any;
}

/**
 * The signed-in person's account type / specialty requests (edge audit Phase 6).
 * `enabled: false` for admins, who change those fields directly.
 */
export function useProfileUpdateRequests(options: { enabled?: boolean } = {}) {
  const { data: session } = useSession();
  // Signed in with the session cookie (web sessions carry no Bearer token).
  const userId = session?.user?.id;
  const queryClient = useQueryClient();

  // Fetch user's profile update requests
  const {
    data: requestsData,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ['profileUpdateRequests', session?.user?.id],
    queryFn: async () => {
      const res = await fetch('/api/profile-update-requests', {
        credentials: 'same-origin',
      });
      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || 'Failed to fetch profile update requests');
      }
      return res.json();
    },
    enabled: !!userId && options.enabled !== false,
  });

  const requests: ProfileUpdateRequest[] = requestsData?.requests || [];

  // Get pending requests by field
  const getPendingRequestByField = useCallback(
    (fieldName: 'doctorSpecialty' | 'accountType'): ProfileUpdateRequest | undefined => {
      return requests.find(
        (req) => req.fieldName === fieldName && req.status === 'pending'
      );
    },
    [requests]
  );

  // Check if field has pending request
  const hasPendingRequest = useCallback(
    (fieldName: 'doctorSpecialty' | 'accountType'): boolean => {
      return !!getPendingRequestByField(fieldName);
    },
    [getPendingRequestByField]
  );

  // Create a new profile update request
  const createRequestMutation = useMutation({
    mutationFn: async (params: CreateRequestParams) => {
      const res = await fetch('/api/profile-update-requests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(params),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to create profile update request');
      }

      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['profileUpdateRequests'] });
    },
  });

  // Create request wrapper with error handling
  const createRequest = useCallback(
    async (params: CreateRequestParams) => {
      try {
        const result = await createRequestMutation.mutateAsync(params);
        return { success: true, data: result };
      } catch (error: any) {
        return { success: false, error: error.message };
      }
    },
    [createRequestMutation]
  );

  // Take back an open request (PATCH /api/profile-update-requests/{id} { action: "withdraw" }).
  const withdrawMutation = useMutation({
    mutationFn: async (requestId: string) => {
      const res = await fetch(`/api${profileRequestPath(requestId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ action: 'withdraw' }),
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || 'Could not withdraw the request. Try again.');
      }
      return res.json();
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['profileUpdateRequests'] });
    },
  });

  const withdrawRequest = useCallback(
    async (requestId: string): Promise<{ success: boolean; error?: string }> => {
      try {
        await withdrawMutation.mutateAsync(requestId);
        return { success: true };
      } catch (error: any) {
        return { success: false, error: error.message };
      }
    },
    [withdrawMutation]
  );

  return {
    requests,
    isLoading,
    error,
    refetch,
    getPendingRequestByField,
    hasPendingRequest,
    createRequest,
    isCreating: createRequestMutation.isPending,
    withdrawRequest,
    isWithdrawing: withdrawMutation.isPending,
  };
}
