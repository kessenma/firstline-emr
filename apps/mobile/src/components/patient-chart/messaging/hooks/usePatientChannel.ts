// apps/mobile/src/components/patient-chart/messaging/hooks/usePatientChannel.ts
//
// Reads where this patient's messages go (GET /api/patient/{id}/channel, the chart rule) when the
// chat opens, when the app comes back to the foreground and whenever `refreshKey` changes (the
// chat passes its message count and whether it is offline, so a message that just came in gets
// its "sent on Telegram" mark and a reconnect reads again). The rules for what an answer shows
// live in utils/patientChannel.ts.

import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { PORTAL_STAFF_ROUTES } from '@firstline/shared/patient-portal';
import { apiClient } from '../../../../services/api';
import {
  channelViewFromResponse,
  type PatientChannelView,
} from '../../../../utils/patientChannel';

/**
 * The patient's channel; null until an answer came in, and null again after a read that got
 * none (offline, an older server without the route, a refusal): those show nothing new.
 */
export function usePatientChannel(
  patientId: string | null | undefined,
  refreshKey?: unknown,
): PatientChannelView | null {
  const [view, setView] = useState<PatientChannelView | null>(null);
  // Only the newest read may set the state: an older answer (another patient, a slow network)
  // arriving late is dropped.
  const readCount = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    const read = ++readCount.current;
    if (!patientId) {
      setView(null);
      return;
    }
    const response = await apiClient.get(PORTAL_STAFF_ROUTES.patientChannel(patientId));
    if (!mounted.current || read !== readCount.current) return;
    setView(channelViewFromResponse(response));
  }, [patientId]);

  useEffect(() => {
    setView(null);
    void load();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') void load();
    });
    return () => sub.remove();
  }, [load]);

  const firstKey = useRef(true);
  useEffect(() => {
    if (firstKey.current) {
      firstKey.current = false;
      return;
    }
    void load();
    // `load` is left out on purpose: a new patient already reads in the effect above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  return view;
}
