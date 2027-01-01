// apps/mobile/src/hooks/useCallScreenOpen.ts
// Marks a call screen open while `open` is true and the component is mounted, so a tapped
// notification waits until the call screen closes (utils/notifications/callScreen.ts).
import { useEffect, useRef } from 'react';
import { setCallScreenOpen } from '../utils/notifications/callScreen';

let nextKey = 0;

export function useCallScreenOpen(open: boolean): void {
  const key = useRef<string | null>(null);
  if (key.current === null) {
    nextKey += 1;
    key.current = `call-screen-${nextKey}`;
  }
  useEffect(() => {
    const k = key.current as string;
    setCallScreenOpen(k, open);
    return () => setCallScreenOpen(k, false);
  }, [open]);
}
