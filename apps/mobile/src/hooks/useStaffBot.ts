// apps/mobile/src/hooks/useStaffBot.ts
// State and actions for the "Telegram notices" card. Mirrors the web card
// (apps/web/components/user-profile/StaffBotCard.tsx): polls /me every 3 s
// while waiting for Start in Telegram, and refetches when the app comes back
// to the foreground (the user usually returns from Telegram).
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { StaffBotLinkTokenResponse, StaffBotMe } from '@firstline/shared/staff-bot';
import { staffBotApi, StaffBotApiError } from '../services/StaffBotService';
import { TokenStorage } from '../services/TokenStorage';
import { openServerLink } from '../utils/serverLinks';

export const STAFF_BOT_ME_KEY = ['staffBotMe'] as const;

const errorText = (e: unknown) =>
  e instanceof StaffBotApiError ? e.message : 'Something went wrong. Try again.';

/** "Ana @ana_k", or a fallback when Telegram gave neither. */
export const telegramName = (p: {
  telegramUsername: string | null;
  telegramFirstName: string | null;
}) =>
  [p.telegramFirstName, p.telegramUsername ? `@${p.telegramUsername}` : null]
    .filter(Boolean)
    .join(' ') || 'a Telegram account';

export function useStaffBot(enabled: boolean = true) {
  const queryClient = useQueryClient();
  const [started, setStarted] = useState<StaffBotLinkTokenResponse | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Keyed by user so a sign-in as someone else never shows the last link.
  const userId: string = TokenStorage.getUser()?.id ?? 'current';
  const meQuery = useQuery<StaffBotMe>({
    queryKey: [...STAFF_BOT_ME_KEY, userId],
    queryFn: staffBotApi.getMe,
    enabled,
    staleTime: 0,
    retry: 1,
    // Watch for the Start press in Telegram while a link is open.
    refetchInterval: q =>
      q.state.data?.pending && !q.state.data.pending.claimedBy ? 3000 : false,
  });

  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey: STAFF_BOT_ME_KEY }),
    [queryClient],
  );

  // Back from Telegram: show the confirm step without waiting for the poll.
  useEffect(() => {
    if (!enabled) return;
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh();
    });
    return () => sub.remove();
  }, [enabled, refresh]);

  // Stop showing a started link once it's finished (e.g. on the web) or has
  // expired. Only data fetched after the start counts, so an older response
  // arriving late doesn't clear it.
  const me = meQuery.data;
  const startedAtRef = useRef(0);
  useEffect(() => {
    if (!started || !me || meQuery.dataUpdatedAt <= startedAtRef.current) return;
    const linked = me.link?.status === 'active' || me.link?.status === 'paused';
    if (linked) {
      setStarted(null);
    } else if (!me.pending) {
      setStarted(null);
      setMessage('That link expired. Start again.');
    }
  }, [me, started, meQuery.dataUpdatedAt]);

  const onError = (e: unknown) => setMessage(errorText(e));

  const openTelegram = useCallback(async (deepLink: string) => {
    // The link comes from the server: only a scheme on the list is opened (utils/serverLinks.ts).
    if (!(await openServerLink(deepLink))) {
      setMessage("Couldn't open Telegram. Send the code below to the bot instead.");
    }
  }, []);

  const start = useMutation({
    mutationFn: staffBotApi.createLinkToken,
    onSuccess: data => {
      setMessage(null);
      startedAtRef.current = Date.now();
      setStarted(data);
      void refresh();
      void openTelegram(data.deepLink);
    },
    onError,
  });

  const confirm = useMutation({
    mutationFn: (vars: { tokenId: string; accept: boolean }) =>
      staffBotApi.confirm(vars.tokenId, vars.accept),
    onSuccess: (_d, vars) => {
      setStarted(null);
      setMessage(vars.accept ? null : 'Not connected.');
      void refresh();
    },
    onError,
  });

  const pause = useMutation({
    mutationFn: (paused: boolean) => staffBotApi.setPaused(paused),
    onSuccess: () => void refresh(),
    onError,
  });

  const disconnect = useMutation({
    mutationFn: staffBotApi.disconnect,
    onSuccess: () => {
      setStarted(null);
      setMessage('Disconnected.');
      void refresh();
    },
    onError,
  });

  const test = useMutation({
    mutationFn: staffBotApi.sendTest,
    onSuccess: () =>
      setMessage('Test sent. It should arrive in Telegram in a few seconds.'),
    onError,
  });

  return {
    me: me ?? null,
    isLoading: meQuery.isLoading,
    started,
    message,
    openTelegram,
    start,
    confirm,
    pause,
    disconnect,
    test,
  };
}
