// apps/mobile/src/viewModels/admin/usePushMonitorViewModel.ts
//
// Admin › Notifications › Push status, read-only: whether the notifications server and the
// push gateway answer, and the push counts, from the same three routes the web's monitor reads.
// A check every 30 seconds while "Check every 30 seconds" is on, as on the web. Online only.

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getPushGatewayHealth,
  getPushServerHealth,
  getPushStats,
} from '../../utils/admin/notificationsAdminApi';
import type { PushGatewayHealth, PushServerHealth, PushStats } from '../../utils/admin/notificationsAdmin';

export const PUSH_MONITOR_REFRESH_MS = 30_000;

export interface PushMonitorViewModel {
  server: PushServerHealth | null;
  gateway: PushGatewayHealth | null;
  stats: PushStats | null;
  isChecking: boolean;
  error: string | null;
  offline: boolean;
  lastChecked: Date | null;
  autoRefresh: boolean;
  setAutoRefresh: (on: boolean) => void;
  check: () => Promise<void>;
}

export function usePushMonitorViewModel(enabled = true): PushMonitorViewModel {
  const [server, setServer] = useState<PushServerHealth | null>(null);
  const [gateway, setGateway] = useState<PushGatewayHealth | null>(null);
  const [stats, setStats] = useState<PushStats | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const check = useCallback(async () => {
    setIsChecking(true);
    const [s, g, c] = await Promise.all([getPushServerHealth(), getPushGatewayHealth(), getPushStats()]);
    if (!mounted.current) return;
    // The last known answer stays on screen when a check fails, as on the web.
    if (s.ok) setServer(s.data);
    if (g.ok) setGateway(g.data);
    if (c.ok) setStats(c.data);
    const failed = [s, g, c].find(a => !a.ok);
    if (failed && !failed.ok) {
      setError(failed.error);
      setOffline(failed.offline);
    } else {
      setError(null);
      setOffline(false);
      setLastChecked(new Date());
    }
    setIsChecking(false);
  }, []);

  useEffect(() => {
    if (enabled) void check();
  }, [enabled, check]);

  useEffect(() => {
    if (!enabled || !autoRefresh) return;
    const timer = setInterval(() => {
      void check();
    }, PUSH_MONITOR_REFRESH_MS);
    return () => clearInterval(timer);
  }, [enabled, autoRefresh, check]);

  return { server, gateway, stats, isChecking, error, offline, lastChecked, autoRefresh, setAutoRefresh, check };
}
