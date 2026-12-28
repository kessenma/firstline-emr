// apps/mobile/src/hooks/useOfflineClaims.ts
// Mounted once in MainNavigator (like the photo queue's drain): sends the claims queued offline
// (services/offlineClaims.ts; "I can take it" on a case call) when the phone comes online,
// right after one is queued, and every minute while connected; and tells the person, once per
// claim, when a claim made offline was lost to someone faster or refused. The care team's lead
// raises the same notice from the upload connector.
import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { initialsOf } from '@firstline/shared/my-cases';
import { usePowerSync, useSyncConnection } from './powersync';
import { claimEvents, drainQueuedClaims } from '../services/offlineClaims';
import { lostClaimText } from '../utils/offlineClaims';

const RETRY_EVERY_MS = 60_000;

export function useOfflineClaims(enabled: boolean): void {
  const { service, isInitialized } = usePowerSync();
  const { isConnected } = useSyncConnection();
  const [tick, setTick] = useState(0);

  useEffect(() => claimEvents.onQueued(() => setTick((t) => t + 1)), []);

  useEffect(
    () =>
      claimEvents.onNotice((notice) => {
        if (notice.kind === 'lead' && notice.title === lostClaimText('lead', '', null).title) {
          // Name the patient by initials when this phone has them.
          void service
            ?.query<{ first_name: string | null; last_name: string | null }>('SELECT first_name, last_name FROM patient_list WHERE id = ? LIMIT 1', [notice.recordId])
            .then((rows) => {
              const r = rows?.[0];
              const words = r ? lostClaimText('lead', `patient ${initialsOf(r.first_name ?? '', r.last_name ?? '')}`, null) : notice;
              Alert.alert(words.title, words.text);
            })
            .catch(() => Alert.alert(notice.title, notice.text));
          return;
        }
        Alert.alert(notice.title, notice.text);
      }),
    [service],
  );

  useEffect(() => {
    if (!enabled || !isConnected) return;
    const timer = setInterval(() => setTick((t) => t + 1), RETRY_EVERY_MS);
    return () => clearInterval(timer);
  }, [enabled, isConnected]);

  useEffect(() => {
    if (!enabled || !isConnected || !isInitialized) return;
    drainQueuedClaims(service)
      .then((s) => {
        if (s.sent || s.refused) console.log(`[Claims] sent ${s.sent} (won ${s.won}, lost ${s.lost}), refused ${s.refused}`);
      })
      .catch((err) => console.warn('[Claims] drain failed:', err instanceof Error ? err.message : err));
  }, [enabled, isConnected, isInitialized, service, tick]);
}
