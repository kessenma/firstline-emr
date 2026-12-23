// apps/mobile/src/hooks/useServerInfo.ts
// What the active server can do (Apple push, Telegram notices), cached by StaffBotService
// for five minutes and asked again when the app comes to the foreground after that (ST-18:
// it used to be cached until relaunch). `applePush` stays true until the server says
// otherwise, so a failed fetch keeps today's push behaviour.
import { useEffect } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { getApiUrl } from '../config';
import {
  getCachedServerInfo,
  getServerInfo,
  SERVER_INFO_MAX_AGE_MS,
} from '../services/StaffBotService';
import { useIsDemo } from './useOrgProfile';

export function useServerInfo() {
  const apiUrl = getApiUrl();
  // A demo server sends no push: nothing about Apple push is offered there.
  const isDemo = useIsDemo();
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['serverInfo', apiUrl],
    queryFn: () => getServerInfo(),
    initialData: getCachedServerInfo() ?? undefined,
    staleTime: SERVER_INFO_MAX_AGE_MS,
    retry: 1,
  });

  // React Query's refetch-on-focus doesn't fire in React Native: ask on foreground instead
  // (getServerInfo answers from its cache while the answer is younger than five minutes).
  useEffect(() => {
    let previous: AppStateStatus = AppState.currentState;
    const sub = AppState.addEventListener('change', next => {
      if (next === 'active' && previous !== 'active') void refetch();
      previous = next;
    });
    return () => sub.remove();
  }, [refetch]);

  return {
    serverInfo: data ?? null,
    isLoading,
    applePush: !isDemo && data?.push?.apns !== false,
  };
}
