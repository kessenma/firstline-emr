// apps/mobile/src/hooks/useKeepAwake.ts
//
// Keep the screen on while `active` (services/keepAwake.ts). With `releaseDelayMs` it stays on
// that long after `active` turns false, and a new `active` within that time simply carries on
// (Hands-Free speaks a prompt between fields, then listens again). Always let go on unmount.

import { useEffect, useRef } from 'react';
import { holdKeepAwake } from '../services/keepAwake';

export function useKeepAwake(active: boolean, releaseDelayMs: number = 0): void {
  const releaseRef = useRef<(() => void) | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (active) {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (!releaseRef.current) releaseRef.current = holdKeepAwake();
      return;
    }
    if (!releaseRef.current || timerRef.current) return;
    const letGo = () => {
      timerRef.current = null;
      releaseRef.current?.();
      releaseRef.current = null;
    };
    if (releaseDelayMs > 0) timerRef.current = setTimeout(letGo, releaseDelayMs);
    else letGo();
  }, [active, releaseDelayMs]);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    releaseRef.current?.();
    releaseRef.current = null;
  }, []);
}

export default useKeepAwake;
