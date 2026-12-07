// apps/mobile/src/viewModels/admin/useStaffBotAdminViewModel.ts
// Data for the admin Staff Telegram Bot section (same API as the web one).
import { useCallback, useEffect, useState } from 'react';
import type {
  DeliveryLogRow,
  StaffBotAdminAction,
  StaffBotAdminOverview,
  StaffBotSettingsUpdate,
} from '@firstline/shared/staff-bot';
import { StaffBotApiError, staffBotAdminApi } from '../../services/StaffBotService';
import { actionDoneText } from '../../utils/staffBotAdmin';

const errorText = (e: unknown) =>
  e instanceof StaffBotApiError && e.message ? e.message : 'Something went wrong. Try again.';

export function useStaffBotAdminViewModel() {
  const [overview, setOverview] = useState<StaffBotAdminOverview | null>(null);
  const [log, setLog] = useState<DeliveryLogRow[]>([]);
  const [logStatus, setLogStatusState] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [acting, setActing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const loadLog = useCallback(async (status: string) => {
    try {
      setLog((await staffBotAdminApi.getDeliveries(status || undefined)).deliveries);
    } catch (e) {
      setNotice(errorText(e));
    }
  }, []);

  const load = useCallback(async () => {
    try {
      setLoadError(null);
      setOverview(await staffBotAdminApi.getOverview());
    } catch (e) {
      setLoadError(errorText(e));
    }
  }, []);

  useEffect(() => {
    void Promise.all([load(), loadLog('')]).finally(() => setIsLoading(false));
  }, [load, loadLog]);

  const refresh = useCallback(async () => {
    setIsRefreshing(true);
    await Promise.all([load(), loadLog(logStatus)]);
    setIsRefreshing(false);
  }, [load, loadLog, logStatus]);

  const setLogStatus = useCallback(
    (status: string) => {
      setLogStatusState(status);
      void loadLog(status);
    },
    [loadLog],
  );

  const save = useCallback(async (update: StaffBotSettingsUpdate) => {
    setSaving(true);
    try {
      setOverview(await staffBotAdminApi.updateSettings(update));
      setNotice('Saved.');
    } catch (e) {
      setNotice(errorText(e));
    } finally {
      setSaving(false);
    }
  }, []);

  const act = useCallback(
    async (action: StaffBotAdminAction) => {
      setActing(true);
      try {
        const { count } = await staffBotAdminApi.runAction(action, Array.from(selected));
        setNotice(actionDoneText(action, count));
        setSelected(new Set());
        await Promise.all([load(), loadLog(logStatus)]);
      } catch (e) {
        setNotice(errorText(e));
      } finally {
        setActing(false);
      }
    },
    [selected, load, loadLog, logStatus],
  );

  const toggle = useCallback((userId: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  }, []);

  return {
    overview,
    log,
    logStatus,
    setLogStatus,
    isLoading,
    isRefreshing,
    loadError,
    refresh,
    save,
    saving,
    act,
    acting,
    selected,
    setSelected,
    toggle,
    notice,
    clearNotice: () => setNotice(null),
  };
}
