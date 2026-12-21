// apps/mobile/src/hooks/useChartOpenRecord.ts
// The record of chart access, phone side (utils/chartOpenRecord.ts):
// - useRecordChartOpen(patientId): once per chart screen, tell the server this chart was
//   opened (queued while offline).
// - useChartOpenQueueDrain(enabled): send queued opens when the phone is online, and every
//   minute while some wait. Mounted once, in MainNavigator.

import { useEffect, useRef, useState } from 'react';
import { usePowerSync, useSyncConnection } from './powersync';
import { drainQueuedChartOpens, recordChartOpenNow } from '../services/chartOpenRecord';

const RETRY_EVERY_MS = 60_000;

export function useRecordChartOpen(patientId: string | null | undefined): void {
  const { service, isInitialized } = usePowerSync();
  const sentFor = useRef<string | null>(null);

  useEffect(() => {
    if (!patientId || !isInitialized || sentFor.current === patientId) return;
    sentFor.current = patientId;
    recordChartOpenNow(service, patientId)
      .then((outcome) => {
        if (outcome !== 'sent') console.log(`[ChartOpen] ${outcome}`);
      })
      .catch((err) => console.warn('[ChartOpen] could not record:', err instanceof Error ? err.message : err));
  }, [patientId, isInitialized, service]);
}

export function useChartOpenQueueDrain(enabled: boolean): void {
  const { service, isInitialized } = usePowerSync();
  const { isConnected } = useSyncConnection();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!enabled || !isConnected) return;
    const timer = setInterval(() => setTick((t) => t + 1), RETRY_EVERY_MS);
    return () => clearInterval(timer);
  }, [enabled, isConnected]);

  useEffect(() => {
    if (!enabled || !isConnected || !isInitialized) return;
    drainQueuedChartOpens(service)
      .then((summary) => {
        if (summary.sent || summary.refused) {
          console.log(`[ChartOpen] queued opens sent ${summary.sent}, dropped ${summary.refused}`);
        }
      })
      .catch((err) => console.warn('[ChartOpen] drain failed:', err instanceof Error ? err.message : err));
  }, [enabled, isConnected, isInitialized, service, tick]);
}
