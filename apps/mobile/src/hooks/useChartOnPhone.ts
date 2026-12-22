// apps/mobile/src/hooks/useChartOnPhone.ts
// Whether this phone holds a patient's chart right now, and whether it held it before while
// the screen was open (utils/chartOnPhone.ts).
import { useEffect, useRef, useState } from 'react';
import { usePowerSyncQuery } from './powersync';
import { TABLES } from '../db/powerSyncSchema';
import { CHART_ARRIVAL_WAIT_MS, chartOnPhoneState, type ChartOnPhone } from '../utils/chartOnPhone';

export function useChartOnPhone(patientId: string): ChartOnPhone {
  const query = usePowerSyncQuery<{ id: string }>(
    `SELECT id FROM ${TABLES.PATIENTS} WHERE id = ? LIMIT 1`,
    [patientId],
    { enabled: !!patientId },
  );
  const held = (query.data?.length ?? 0) > 0;
  const wasHeld = useRef(false);
  if (held) wasHeld.current = true;

  const [openedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const waiting = !held && !wasHeld.current && !query.isLoading;
  useEffect(() => {
    if (!waiting) return;
    const left = CHART_ARRIVAL_WAIT_MS - (Date.now() - openedAt);
    if (left <= 0) return;
    const timer = setTimeout(() => setNow(Date.now()), left + 50);
    return () => clearTimeout(timer);
  }, [waiting, openedAt]);

  return chartOnPhoneState({
    loading: query.isLoading,
    held,
    wasHeld: wasHeld.current,
    waitedMs: Math.max(now, Date.now()) - openedAt,
  });
}
