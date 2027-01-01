// apps/mobile/src/viewModels/admin/useAnalyticsViewModel.ts
// ViewModel for Admin › Analytics on the phone: the analytics console's address comes from
// the server (GET /api/admin/GET/server-links, NEXT_PUBLIC_ANALYTICS_URL) instead of a fixed
// one, so it follows each organization's server. The console's passphrase never comes to the
// phone (admin-parity D8): the screen says it is on the web admin.

import { useState, useCallback, useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { getServerLinks } from '../../utils/admin/serviceAdminApi';
import { errorForLog } from '../../utils/logSafe';
import { openServerLinkOrSay } from '../../utils/serverLinks';

interface UseAnalyticsViewModelReturn {
  /** The console's address as the server sets it, or null when none is set (or not loaded). */
  analyticsUrl: string | null;
  /** False when the server's console is only on plain HTTP. */
  isHttps: boolean;

  // Loading the address
  isLoading: boolean;
  /** Why the address couldn't be read, or null. */
  loadError: string | null;
  offline: boolean;
  reload: () => Promise<void>;

  // Opening it
  isOpening: boolean;
  error: Error | null;

  // Actions
  openAnalytics: () => Promise<void>;
  copyUrlToClipboard: () => void;
}

export function useAnalyticsViewModel(): UseAnalyticsViewModelReturn {
  const [analyticsUrl, setAnalyticsUrl] = useState<string | null>(null);
  const [isHttps, setIsHttps] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [isOpening, setIsOpening] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    setIsLoading(true);
    const answer = await getServerLinks();
    if (!mounted.current) return;
    if (answer.ok) {
      setAnalyticsUrl(answer.data.analytics?.url ?? null);
      setIsHttps(answer.data.analytics?.https ?? true);
      setLoadError(null);
      setOffline(false);
    } else {
      setLoadError(answer.error);
      setOffline(answer.offline);
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Open the console in the system browser. The address came from the server, so it goes
  // through the one check for server links (utils/serverLinks.ts).
  const openAnalytics = useCallback(async () => {
    if (!analyticsUrl) return;
    try {
      setIsOpening(true);
      setError(null);
      await openServerLinkOrSay(analyticsUrl);
    } catch (err) {
      const e = err as Error;
      setError(e);
      console.error('Error opening analytics:', errorForLog(e));
      Alert.alert('Error', 'Failed to open analytics dashboard. Please try again.');
    } finally {
      setIsOpening(false);
    }
  }, [analyticsUrl]);

  // Copy URL to clipboard
  const copyUrlToClipboard = useCallback(() => {
    if (!analyticsUrl) return;
    try {
      Clipboard.setString(analyticsUrl);
      Alert.alert('Copied', 'Analytics URL copied to clipboard');
    } catch (err) {
      console.error('Error copying to clipboard:', errorForLog(err));
      Alert.alert('Error', 'Failed to copy URL to clipboard');
    }
  }, [analyticsUrl]);

  return {
    analyticsUrl,
    isHttps,
    isLoading,
    loadError,
    offline,
    reload,
    isOpening,
    error,
    openAnalytics,
    copyUrlToClipboard,
  };
}
