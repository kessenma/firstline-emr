// apps/mobile/src/hooks/useSecureScreen.ts
//
// Hold Android's screen protection while the calling screen is mounted (and `active`):
// chart, message thread and media viewer screens. See services/secureScreen.ts.

import { useEffect } from 'react';
import { holdSecureScreen } from '../services/secureScreen';

export function useSecureScreen(active: boolean = true): void {
  useEffect(() => {
    if (!active) return undefined;
    return holdSecureScreen();
  }, [active]);
}

export default useSecureScreen;
