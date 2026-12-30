// apps/mobile/src/viewModels/admin/usePasswordResetViewModel.ts
// ViewModel for password reset functionality in admin dashboard

import { useState, useCallback, useEffect, useRef } from 'react';
import { TokenStorage } from '../../services/TokenStorage';
import { getBaseUrl } from '../../config';
import type { ForgotPasswordUserSearchResponse } from '../../types/admin';
import type {
  AdminTwoFactorPolicySummary,
  AdminTwoFactorSummary,
  TwoFactorResetCodeResult,
  TwoFactorResetRequestListItem,
} from '@firstline/shared/2fa';
import { adminApi } from '../../utils/admin/adminApi';
import { adminErrorText, isTwoFactorSummary } from '../../utils/admin/twoFactorReset';
import { clearSignInLimit } from '../../utils/admin/userSectionsApi';
import { readFailure } from '../../utils/apiFailure';
import { serverAnswerError } from '../../utils/logSafe';

interface UsePasswordResetViewModelReturn {
  // Search state
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  
  // User state
  selectedUser: ForgotPasswordUserSearchResponse['user'] | null;
  
  // Loading states
  isSearching: boolean;
  isGeneratingLink: boolean;
  isSendingEmail: boolean;
  isClearingLinks: boolean;
  
  // Error state
  error: Error | null;
  
  // Actions
  /** Search the typed email, or `email` when given (e.g. from the waiting list). */
  searchUser: (email?: string) => Promise<void>;
  generateResetLink: () => Promise<void>;
  sendResetEmail: () => Promise<void>;
  clearExpiredLinks: () => Promise<void>;
  clearSelectedUser: () => void;
  
  // Computed
  isLinkExpired: boolean;

  // Two-factor sign-in of the person found, with the organization's reset setting
  twoFactor: TwoFactorSummary | null;
  isLoadingTwoFactor: boolean;
  twoFactorError: string | null;
  isResettingTwoFactor: boolean;
  /** The temporary code from the last reset (shown once). */
  twoFactorReset: TwoFactorResetCodeResult | null;
  loadTwoFactor: () => Promise<void>;
  /** Reset the person's second step. False (and twoFactorError set) when it failed. */
  resetTwoFactor: () => Promise<boolean>;
  clearTwoFactorReset: () => void;

  // Two administrators (organization setting "two_admins")
  /** Requests waiting for a second administrator, or approved and the code not made. */
  resetRequests: TwoFactorResetRequestListItem[];
  loadResetRequests: () => Promise<void>;
  /** Ask a second administrator to approve a reset of the person found. */
  askTwoFactorReset: () => Promise<boolean>;
  /** Approve (the reset happens now) or decline the person's request. */
  decideTwoFactorReset: (approve: boolean) => Promise<boolean>;
  /** Make the temporary code after approval (shown once). */
  makeTwoFactorCode: () => Promise<boolean>;

  /** Clear the person's wrong sign-in tries (a wait or a lock). False (and twoFactorError) on failure. */
  clearSignInLock: () => Promise<boolean>;
  isClearingSignInLock: boolean;
}

type TwoFactorSummary = AdminTwoFactorSummary & AdminTwoFactorPolicySummary;

export function usePasswordResetViewModel(): UsePasswordResetViewModelReturn {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState<ForgotPasswordUserSearchResponse['user'] | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [isGeneratingLink, setIsGeneratingLink] = useState(false);
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [isClearingLinks, setIsClearingLinks] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [twoFactor, setTwoFactor] = useState<TwoFactorSummary | null>(null);
  const [isLoadingTwoFactor, setIsLoadingTwoFactor] = useState(false);
  const [twoFactorError, setTwoFactorError] = useState<string | null>(null);
  const [isResettingTwoFactor, setIsResettingTwoFactor] = useState(false);
  const [twoFactorReset, setTwoFactorReset] = useState<TwoFactorResetCodeResult | null>(null);
  const [resetRequests, setResetRequests] = useState<TwoFactorResetRequestListItem[]>([]);
  // The person the two-factor answers belong to: a late answer for someone else is dropped.
  const twoFactorUserRef = useRef<string | null>(null);

  const fetchTwoFactor = useCallback(async (userId: string) => {
    twoFactorUserRef.current = userId;
    setIsLoadingTwoFactor(true);
    setTwoFactorError(null);
    try {
      const summary = await adminApi.getTwoFactorSummary(userId);
      if (twoFactorUserRef.current !== userId) return;
      if (!isTwoFactorSummary(summary)) {
        setTwoFactor(null);
        setTwoFactorError("Couldn't read two-factor sign-in.");
        return;
      }
      setTwoFactor(summary);
    } catch (err) {
      if (twoFactorUserRef.current !== userId) return;
      setTwoFactor(null);
      setTwoFactorError(adminErrorText(err, "Couldn't read two-factor sign-in."));
    } finally {
      if (twoFactorUserRef.current === userId) setIsLoadingTwoFactor(false);
    }
  }, []);

  const forgetTwoFactor = useCallback(() => {
    twoFactorUserRef.current = null;
    setTwoFactor(null);
    setTwoFactorError(null);
    setTwoFactorReset(null);
    setIsLoadingTwoFactor(false);
  }, []);

  // Get API base URL and token
  const getAuthHeaders = useCallback(() => {
    const token = TokenStorage.getAuthToken();

    if (!token) {
      throw new Error('No authentication token found');
    }

    return {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    };
  }, []);

  // Search for user by email (the typed one, or one given)
  const searchUser = useCallback(async (email?: string) => {
    const query = (typeof email === 'string' ? email : searchQuery).trim();
    if (typeof email === 'string') setSearchQuery(email);
    if (!query) {
      setError(new Error('Please enter an email address'));
      return;
    }

    try {
      setIsSearching(true);
      setError(null);
      forgetTwoFactor();

      const headers = getAuthHeaders();
      const baseUrl = getBaseUrl();

      const response = await fetch(
        `${baseUrl}/api/admin/GET/forgot-password/user-search?email=${encodeURIComponent(query)}`,
        {
          method: 'GET',
          headers,
        }
      );

      if (!response.ok) {
        // The route's own sentence: a 404 says no account has exactly this address.
        throw serverAnswerError(await readFailure(response, 'Failed to search user'), response.status);
      }

      // The server answers `user.id` (the web once read `_id`; the phone always used id).
      const data = await response.json();
      setSelectedUser(data.user || null);

      if (!data.user) {
        setError(new Error('User not found'));
      } else if (data.user.id) {
        fetchTwoFactor(data.user.id);
      }
    } catch (err) {
      const error = err as Error;
      setError(error);
      setSelectedUser(null);
      console.error('Error searching user:', error);
    } finally {
      setIsSearching(false);
    }
  }, [searchQuery, getAuthHeaders, forgetTwoFactor, fetchTwoFactor]);

  const loadTwoFactor = useCallback(async () => {
    if (selectedUser?.id) await fetchTwoFactor(selectedUser.id);
  }, [selectedUser, fetchTwoFactor]);

  const resetTwoFactor = useCallback(async (): Promise<boolean> => {
    const userId = selectedUser?.id;
    if (!userId || isResettingTwoFactor) return false;
    setIsResettingTwoFactor(true);
    setTwoFactorError(null);
    try {
      const result = await adminApi.resetTwoFactor(userId);
      if (!result || typeof result.code !== 'string' || !result.code) {
        setTwoFactorError("The server gave an answer the app doesn't understand.");
        return false;
      }
      setTwoFactorReset(result);
      // Shows the temporary code waiting and what is left (nothing).
      fetchTwoFactor(userId);
      return true;
    } catch (err) {
      setTwoFactorError(adminErrorText(err, "Couldn't reset two-factor sign-in."));
      return false;
    } finally {
      setIsResettingTwoFactor(false);
    }
  }, [selectedUser, isResettingTwoFactor, fetchTwoFactor]);

  const clearTwoFactorReset = useCallback(() => setTwoFactorReset(null), []);

  const loadResetRequests = useCallback(async () => {
    try {
      const list = await adminApi.getTwoFactorResetRequests();
      setResetRequests(
        list && list.policy === 'two_admins' && Array.isArray(list.requests) ? list.requests : [],
      );
    } catch {
      // Older server or no access: no list.
      setResetRequests([]);
    }
  }, []);

  useEffect(() => {
    loadResetRequests();
  }, [loadResetRequests]);

  /** Run one two-factor request step, then reload the summary and the list. */
  const runStep = useCallback(
    async (step: (userId: string) => Promise<void>, fallback: string): Promise<boolean> => {
      const userId = selectedUser?.id;
      if (!userId || isResettingTwoFactor) return false;
      setIsResettingTwoFactor(true);
      setTwoFactorError(null);
      try {
        await step(userId);
        fetchTwoFactor(userId);
        loadResetRequests();
        return true;
      } catch (err) {
        setTwoFactorError(adminErrorText(err, fallback));
        return false;
      } finally {
        setIsResettingTwoFactor(false);
      }
    },
    [selectedUser, isResettingTwoFactor, fetchTwoFactor, loadResetRequests],
  );

  const askTwoFactorReset = useCallback(
    () =>
      runStep(async (userId) => {
        await adminApi.askTwoFactorReset(userId);
      }, "Couldn't ask for the reset."),
    [runStep],
  );

  const decideTwoFactorReset = useCallback(
    (approve: boolean) =>
      runStep(async () => {
        const requestId = twoFactor?.request?.id;
        if (!requestId) throw new Error('No request');
        await adminApi.decideTwoFactorReset(requestId, approve ? 'approve' : 'decline');
      }, "Couldn't answer the request."),
    [runStep, twoFactor],
  );

  const makeTwoFactorCode = useCallback(
    () =>
      runStep(async () => {
        const requestId = twoFactor?.request?.id;
        if (!requestId) throw new Error('No request');
        const result = await adminApi.makeTwoFactorResetCode(requestId);
        if (!result || typeof result.code !== 'string' || !result.code) {
          throw new Error(JSON.stringify({ error: "The server gave an answer the app doesn't understand." }));
        }
        setTwoFactorReset(result);
      }, "Couldn't make the code."),
    [runStep, twoFactor],
  );

  // Clear the person's wrong sign-in tries (POST clear-sign-in-limit), as the web's card does.
  const [isClearingSignInLock, setIsClearingSignInLock] = useState(false);
  const clearSignInLock = useCallback(async (): Promise<boolean> => {
    const userId = selectedUser?.id;
    if (!userId || isClearingSignInLock) return false;
    setIsClearingSignInLock(true);
    setTwoFactorError(null);
    try {
      const result = await clearSignInLimit(userId);
      if (!result.ok) {
        setTwoFactorError(result.message);
        return false;
      }
      // The summary carries the tries line: read it again.
      fetchTwoFactor(userId);
      return true;
    } finally {
      setIsClearingSignInLock(false);
    }
  }, [selectedUser, isClearingSignInLock, fetchTwoFactor]);

  // Generate password reset link
  const generateResetLink = useCallback(async () => {
    if (!selectedUser) {
      setError(new Error('No user selected'));
      return;
    }

    try {
      setIsGeneratingLink(true);
      setError(null);

      const headers = getAuthHeaders();
      const baseUrl = getBaseUrl();

      const response = await fetch(`${baseUrl}/api/admin/POST/forgot-password-link`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ userId: selectedUser.id }),
      });

      if (!response.ok) {
        throw serverAnswerError(await readFailure(response, 'Failed to generate reset link'), response.status);
      }

      const data = await response.json();
      
      // Update selected user with new reset link
      setSelectedUser(prev => prev ? {
        ...prev,
        resetLink: data.resetLink,
        resetLinkExpiration: data.resetLinkExpiration,
      } : null);
    } catch (err) {
      const error = err as Error;
      setError(error);
      console.error('Error generating reset link:', error);
      throw error;
    } finally {
      setIsGeneratingLink(false);
    }
  }, [selectedUser, getAuthHeaders]);

  // Send password reset email
  const sendResetEmail = useCallback(async () => {
    if (!selectedUser) {
      setError(new Error('No user selected'));
      return;
    }

    try {
      setIsSendingEmail(true);
      setError(null);

      const headers = getAuthHeaders();
      const baseUrl = getBaseUrl();

      const response = await fetch(`${baseUrl}/api/admin/POST/send-password-reset-email`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ userId: selectedUser.id }),
      });

      if (!response.ok) {
        throw serverAnswerError(await readFailure(response, 'Failed to send reset email'), response.status);
      }

      // Increment password reset count
      setSelectedUser(prev => prev ? {
        ...prev,
        passwordResetCount: (prev.passwordResetCount || 0) + 1,
      } : null);
    } catch (err) {
      const error = err as Error;
      setError(error);
      console.error('Error sending reset email:', error);
      throw error;
    } finally {
      setIsSendingEmail(false);
    }
  }, [selectedUser, getAuthHeaders]);

  // Clear expired password reset links
  const clearExpiredLinks = useCallback(async () => {
    try {
      setIsClearingLinks(true);
      setError(null);

      const headers = getAuthHeaders();
      const baseUrl = getBaseUrl();

      const response = await fetch(`${baseUrl}/api/admin/POST/clear-expired-password-links`, {
        method: 'POST',
        headers,
      });

      if (!response.ok) {
        throw serverAnswerError(await readFailure(response, 'Failed to clear expired links'), response.status);
      }

      const data = await response.json();
      
      // If current user's link was expired, clear it
      if (selectedUser?.resetLinkExpiration) {
        const expiryDate = new Date(selectedUser.resetLinkExpiration);
        if (expiryDate < new Date()) {
          setSelectedUser(prev => prev ? {
            ...prev,
            resetLink: undefined,
            resetLinkExpiration: undefined,
          } : null);
        }
      }

      return data.modifiedCount || 0;
    } catch (err) {
      const error = err as Error;
      setError(error);
      console.error('Error clearing expired links:', error);
      throw error;
    } finally {
      setIsClearingLinks(false);
    }
  }, [selectedUser, getAuthHeaders]);

  // Clear selected user
  const clearSelectedUser = useCallback(() => {
    setSelectedUser(null);
    setSearchQuery('');
    setError(null);
    forgetTwoFactor();
  }, [forgetTwoFactor]);

  // Check if reset link is expired
  const isLinkExpired = useCallback(() => {
    if (!selectedUser?.resetLinkExpiration) return false;
    return new Date(selectedUser.resetLinkExpiration) < new Date();
  }, [selectedUser])();

  return {
    searchQuery,
    setSearchQuery,
    selectedUser,
    isSearching,
    isGeneratingLink,
    isSendingEmail,
    isClearingLinks,
    error,
    searchUser,
    generateResetLink,
    sendResetEmail,
    clearExpiredLinks,
    clearSelectedUser,
    isLinkExpired,
    twoFactor,
    isLoadingTwoFactor,
    twoFactorError,
    isResettingTwoFactor,
    twoFactorReset,
    loadTwoFactor,
    resetTwoFactor,
    clearTwoFactorReset,
    resetRequests,
    loadResetRequests,
    askTwoFactorReset,
    decideTwoFactorReset,
    makeTwoFactorCode,
    clearSignInLock,
    isClearingSignInLock,
  };
}
