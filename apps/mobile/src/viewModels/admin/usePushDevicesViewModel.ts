// apps/mobile/src/viewModels/admin/usePushDevicesViewModel.ts
//
// Admin › Notifications › Devices: the phones registered for push, with the web's filters,
// counts and actions (send a test, turn off, turn back on, delete), through
// /api/admin/push-devices[/id][/test]. Delete asks first in the view (D10). Online only (D6).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  deletePushDevice,
  getPushDevices,
  sendTestPush,
  setPushDeviceActive,
  type AdminAnswer,
} from '../../utils/admin/notificationsAdminApi';
import {
  filterPushDevices,
  NO_DEVICE_FILTERS,
  type PushDevice,
  type PushDeviceFilters,
  type PushDeviceStats,
} from '../../utils/admin/notificationsAdmin';

export type DeviceAction = 'test' | 'deactivate' | 'reactivate' | 'delete';

/** What the last action answered, shown under the list until the next one. */
export interface DeviceActionResult {
  deviceId: string;
  action: DeviceAction;
  ok: boolean;
  text: string;
}

export interface PushDevicesViewModel {
  devices: PushDevice[];
  shown: PushDevice[];
  stats: PushDeviceStats | null;
  filters: PushDeviceFilters;
  setFilter: <K extends keyof PushDeviceFilters>(key: K, value: PushDeviceFilters[K]) => void;
  resetFilters: () => void;
  isLoading: boolean;
  error: string | null;
  offline: boolean;
  busyId: string | null;
  /** The action under way on `busyId`. */
  busyAction: DeviceAction | null;
  lastResult: DeviceActionResult | null;
  reload: () => Promise<void>;
  run: (deviceId: string, action: DeviceAction) => Promise<DeviceActionResult>;
}

const DONE_TEXT: Record<DeviceAction, string> = {
  test: 'Test notification sent to the push server.',
  deactivate: 'Device turned off. It gets no push notifications until it is turned back on.',
  reactivate: 'Device turned back on.',
  delete: 'Device deleted.',
};

const NOT_DONE_TEXT: Record<DeviceAction, string> = {
  test: 'Test not sent:',
  deactivate: 'Not turned off:',
  reactivate: 'Not turned back on:',
  delete: 'Not deleted:',
};

function request(deviceId: string, action: DeviceAction): Promise<AdminAnswer<{ message?: string }>> {
  switch (action) {
    case 'test':
      return sendTestPush(deviceId);
    case 'deactivate':
      return setPushDeviceActive(deviceId, false);
    case 'reactivate':
      return setPushDeviceActive(deviceId, true);
    case 'delete':
      return deletePushDevice(deviceId);
  }
}

export function usePushDevicesViewModel(enabled = true): PushDevicesViewModel {
  const [devices, setDevices] = useState<PushDevice[]>([]);
  const [stats, setStats] = useState<PushDeviceStats | null>(null);
  const [filters, setFilters] = useState<PushDeviceFilters>(NO_DEVICE_FILTERS);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<DeviceAction | null>(null);
  const [lastResult, setLastResult] = useState<DeviceActionResult | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    setIsLoading(true);
    const answer = await getPushDevices();
    if (!mounted.current) return;
    if (answer.ok) {
      setDevices(answer.data.devices);
      setStats(answer.data.stats);
      setError(null);
      setOffline(false);
    } else {
      setError(answer.error);
      setOffline(answer.offline);
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    if (enabled) void reload();
  }, [enabled, reload]);

  const run = useCallback(
    async (deviceId: string, action: DeviceAction): Promise<DeviceActionResult> => {
      setBusyId(deviceId);
      setBusyAction(action);
      const answer = await request(deviceId, action);
      const result: DeviceActionResult = answer.ok
        ? { deviceId, action, ok: true, text: DONE_TEXT[action] }
        : { deviceId, action, ok: false, text: `${NOT_DONE_TEXT[action]} ${answer.error}` };
      if (!mounted.current) return result;
      setLastResult(result);
      setBusyId(null);
      setBusyAction(null);
      // A test changes nothing in the list; the other actions do, so read it again.
      if (answer.ok && action !== 'test') await reload();
      return result;
    },
    [reload],
  );

  const setFilter = useCallback(<K extends keyof PushDeviceFilters>(key: K, value: PushDeviceFilters[K]) => {
    setFilters(prev => ({ ...prev, [key]: value }));
  }, []);
  const resetFilters = useCallback(() => setFilters(NO_DEVICE_FILTERS), []);

  const shown = useMemo(() => filterPushDevices(devices, filters), [devices, filters]);

  return {
    devices,
    shown,
    stats,
    filters,
    setFilter,
    resetFilters,
    isLoading,
    error,
    offline,
    busyId,
    busyAction,
    lastResult,
    reload,
    run,
  };
}
