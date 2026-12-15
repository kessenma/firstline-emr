// apps/mobile/src/hooks/useServerInfo.ts
// What the active server can do (Apple push, Telegram notices), cached for the
// session by StaffBotService. `applePush` stays true until the server says
// otherwise, so a failed fetch keeps today's push behaviour.
import { useQuery } from '@tanstack/react-query';
import { getApiUrl } from '../config';
import { getCachedServerInfo, getServerInfo } from '../services/StaffBotService';
import { useIsDemo } from './useOrgProfile';

export function useServerInfo() {
  const apiUrl = getApiUrl();
  // A demo server sends no push: nothing about Apple push is offered there.
  const isDemo = useIsDemo();
  const { data, isLoading } = useQuery({
    queryKey: ['serverInfo', apiUrl],
    queryFn: getServerInfo,
    initialData: getCachedServerInfo() ?? undefined,
    staleTime: Infinity,
    retry: 1,
  });

  return {
    serverInfo: data ?? null,
    isLoading,
    applePush: !isDemo && data?.push?.apns !== false,
  };
}
