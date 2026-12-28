// Docs: https://docs.firstline.care/clinicians/mobile-app/
// apps/mobile/src/hooks/useStartScreen.ts
// The Start screen setting (My cases D14): `user_settings.start_screen` is 'dashboard' (the app
// opens as before) or 'my_cases' (the app opens on My cases). Read from the synced settings row,
// so it works offline; honoured once per launch, after the navigator is ready.
import { useEffect } from 'react';
import { startScreenOf, type StartScreen } from '@firstline/shared/my-cases';
import { usePowerSyncQuery } from './powersync';

let openedThisLaunch = false;

/** For tests: forget that the start screen was opened. */
export function resetStartScreenForTests(): void {
  openedThisLaunch = false;
}

export function useStartScreenSetting(userId: string | null): { value: StartScreen; loaded: boolean } {
  const q = usePowerSyncQuery<{ start_screen: string | null }>(
    'SELECT start_screen FROM user_settings WHERE user_id = ? LIMIT 1',
    userId ? [userId] : [],
    { enabled: !!userId },
  );
  return { value: startScreenOf(q.data?.[0]?.start_screen), loaded: q.data !== undefined };
}

/** Opens My cases once at launch when the person chose it as their start screen. */
export function useOpenStartScreen(
  userId: string | null,
  ready: boolean,
  open: () => void,
): void {
  const { value, loaded } = useStartScreenSetting(userId);
  useEffect(() => {
    if (!ready || !loaded || openedThisLaunch) return;
    openedThisLaunch = true;
    if (value === 'my_cases') open();
  }, [ready, loaded, value, open]);
}
