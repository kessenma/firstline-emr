// apps/mobile/src/components/auth/TelegramApprovalPanel.tsx
//
// Second sign-in step through the staff Telegram bot (organization sign-in plan, D6). Shows the
// number to tap in Telegram and polls the server until it decides. Mirrors the web's
// components/auth/TelegramApproval.tsx; the wording lives in utils/telegramApproval.ts.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Send } from 'lucide-react-native';
import type { TelegramApprovalStarted } from '@firstline/shared/2fa';
import { readApprovalStatus, secondsUntil, TELEGRAM_POLL_MS, waitingLabel } from '../../utils/telegramApproval';
import { signInGround as ground } from '../../theme/signInGround';
import { typeStyles } from '../../theme/typography';

type Phase =
  | { kind: 'starting' }
  | { kind: 'waiting'; started: TelegramApprovalStarted }
  | { kind: 'approved' }
  | { kind: 'stopped'; message: string };

export function TelegramApprovalPanel({
  baseUrl,
  loginToken,
  onToken,
}: {
  baseUrl: string;
  loginToken: string;
  /** Called once with the token that finishes sign-in (sent to verify-2fa as passkeyToken). */
  onToken: (token: string) => void;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: 'starting' });
  const [secondsLeft, setSecondsLeft] = useState(0);
  const done = useRef(false);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;

  const start = useCallback(async () => {
    setPhase({ kind: 'starting' });
    try {
      const r = await fetch(`${baseUrl}/api/auth/2fa/telegram/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginToken, platform: Platform.OS === 'android' ? 'android' : 'ios' }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        setPhase({ kind: 'stopped', message: data?.error || "Couldn't send the request to Telegram." });
        return;
      }
      setPhase({ kind: 'waiting', started: data as TelegramApprovalStarted });
    } catch {
      setPhase({ kind: 'stopped', message: "Couldn't reach the server. Check your connection." });
    }
  }, [baseUrl, loginToken]);

  useEffect(() => {
    start().catch(() => {});
  }, [start]);

  useEffect(() => {
    if (phase.kind !== 'waiting') return;
    const { confirmationId, expiresAt } = phase.started;
    let stopped = false;
    let inFlight = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = () => setSecondsLeft(secondsUntil(expiresAt));
    tick();
    const countdown = setInterval(tick, 1000);

    const poll = async () => {
      if (stopped || done.current || inFlight) return;
      inFlight = true;
      if (timer) clearTimeout(timer);
      timer = null;
      try {
        const r = await fetch(`${baseUrl}/api/auth/2fa/telegram/status`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ loginToken, confirmationId }),
        });
        const data = await r.json().catch(() => null);
        if (stopped || done.current) return;
        const outcome = readApprovalStatus(r.ok, data);
        if (outcome.kind === 'approved') {
          done.current = true;
          setPhase({ kind: 'approved' });
          onTokenRef.current(outcome.token);
          return;
        }
        if (outcome.kind === 'stopped') {
          setPhase(outcome);
          return;
        }
      } catch {
        // Keep trying: the connection may come back before the request expires.
      } finally {
        inFlight = false;
      }
      if (!stopped && !done.current) timer = setTimeout(poll, TELEGRAM_POLL_MS);
    };
    timer = setTimeout(poll, TELEGRAM_POLL_MS);

    // Timers pause while the person is in Telegram; check at once when they come back.
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') poll().catch(() => {});
    });
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      clearInterval(countdown);
      sub.remove();
    };
  }, [phase, baseUrl, loginToken]);

  return (
    <View style={styles.box}>
      <View style={styles.titleRow}>
        <Send size={16} color={ground.accent} />
        <Text style={styles.title}>Approve in Telegram</Text>
      </View>
      {phase.kind === 'starting' && <ActivityIndicator color={ground.text} style={styles.spinner} />}
      {phase.kind === 'waiting' && (
        <>
          <Text style={styles.muted}>Open Telegram and tap this number:</Text>
          <Text style={styles.number} accessibilityLiveRegion="polite" testID="telegram-match-number">
            {phase.started.matchNumber}
          </Text>
          <Text style={styles.small}>{waitingLabel(secondsLeft)}</Text>
        </>
      )}
      {phase.kind === 'approved' && <Text style={styles.muted}>Approved. Signing in…</Text>}
      {phase.kind === 'stopped' && (
        <>
          <Text style={styles.muted}>{phase.message}</Text>
          <TouchableOpacity onPress={() => { start().catch(() => {}); }} style={styles.retry} accessibilityRole="button">
            <Text style={styles.retryText}>Send a new request</Text>
          </TouchableOpacity>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { ...typeStyles.cardTitle, color: ground.text },
  spinner: { marginVertical: 12 },
  muted: { ...typeStyles.body, color: 'rgba(255,255,255,0.75)', textAlign: 'center' },
  number: {
    ...typeStyles.display,
    color: ground.text,
    letterSpacing: 6,
    fontVariant: ['tabular-nums'],
  },
  small: { ...typeStyles.caption, color: 'rgba(255,255,255,0.55)' },
  retry: {
    marginTop: 4,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: ground.accent,
  },
  retryText: { ...typeStyles.label, color: ground.accent },
});

export default TelegramApprovalPanel;
