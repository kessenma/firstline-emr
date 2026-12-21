// apps/mobile/src/hooks/useChartOpenRecord.ts
// The record of chart access, phone side (utils/chartOpenRecord.ts):
// - useRecordChartOpen(patientId): once per chart screen, tell the server this chart was
//   opened (queued while offline).
// - useChartOpenQueueDrain(enabled): send queued opens when the phone is online, and every
//   minute while some wait. Mounted once, in MainNavigator.
// - useChartLookRefresh(userId, isDoctor): the person's running 24-hour looks. Same place.

import { useEffect, useRef, useState } from 'react';
import { usePowerSync, useSyncConnection } from './powersync';
import { drainQueuedChartOpens, recordChartOpenNow } from '../services/chartOpenRecord';
import { refreshChartLooks, useChartLookStore } from '../stores/useChartLookStore';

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

/**
 * Keep the person's running 24-hour looks known (stores/useChartLookStore.ts): fetched when
 * the phone is online and again every ten minutes. Only doctors are ever refused a chart.
 */
export function useChartLookRefresh(userId: string | null | undefined, isDoctor: boolean): void {
  const { isConnected } = useSyncConnection();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!userId || !isDoctor || !isConnected) return;
    const timer = setInterval(() => setTick((t) => t + 1), 10 * 60_000);
    return () => clearInterval(timer);
  }, [userId, isDoctor, isConnected]);

  useEffect(() => {
    if (!userId) return;
    if (useChartLookStore.getState().owner !== userId) {
      useChartLookStore.getState().setLooks(userId, []);
    }
    if (!isDoctor || !isConnected) return;
    refreshChartLooks(userId).catch((err) =>
      console.warn('[ChartLook] refresh failed:', err instanceof Error ? err.message : err),
    );
  }, [userId, isDoctor, isConnected, tick]);
}
