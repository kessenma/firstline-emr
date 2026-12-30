// apps/mobile/src/components/admin/sections/userFeedback/useCloseSheetThen.ts
//
// Close the review sheet, then do one thing (open a viewer, go to Messages).
//
// The sheet calls its onClose once it has finished closing. The screen's onClose used to clear
// the viewer, and a viewer opened on a short timer just before was cleared by it, so tapping a
// picture closed the sheet and showed nothing. Here the action runs from that onClose instead,
// or after `fallbackMs` if the sheet never reports back, and only once.
import { useCallback, useRef } from 'react';

export function useCloseSheetThen(closeSheet: () => void, fallbackMs = 700) {
  const pending = useRef<(() => void) | null>(null);
  const closingOnPurpose = useRef(false);

  const runPending = useCallback(() => {
    const action = pending.current;
    pending.current = null;
    action?.();
  }, []);

  /** Close the sheet, then run `action`. */
  const closeSheetThen = useCallback(
    (action: () => void) => {
      pending.current = action;
      closingOnPurpose.current = true;
      closeSheet();
      setTimeout(runPending, fallbackMs);
    },
    [closeSheet, fallbackMs, runPending],
  );

  /**
   * Call first in the sheet's onClose. True when the close was ours: the action has run (now,
   * if the fallback had not run it yet) and the caller should leave the viewer alone.
   */
  const handledSheetClosed = useCallback((): boolean => {
    if (!closingOnPurpose.current) return false;
    closingOnPurpose.current = false;
    runPending();
    return true;
  }, [runPending]);

  /** True between closeSheetThen and the sheet's onClose. */
  const isClosingOnPurpose = () => closingOnPurpose.current;

  return { closeSheetThen, handledSheetClosed, isClosingOnPurpose };
}
