// apps/web/components/adminDashboard/sections/confirmAction.ts
// Actions that change accounts or remove things ask first (admin parity plan, D10). A request
// holds the dialog's words and what to run. Nothing runs when it is asked; Cancel (or closing
// the dialog) runs nothing; the dialog's action button runs it once.
// Pure on purpose: the hook (useConfirmAction.ts) and the tests use the same controls.

export interface ConfirmWords {
  title: string;
  description: string;
  actionLabel: string;
}

export interface ConfirmRequest extends ConfirmWords {
  run: () => void;
}

export interface ConfirmControls {
  /** The request waiting for an answer, or null when no dialog is open. */
  request: ConfirmRequest | null;
  ask: (request: ConfirmRequest) => void;
  cancel: () => void;
  confirm: () => void;
}

/**
 * Controls over one holder. `holder` is the source of truth (a ref in the hook), so a second
 * press of the action button before React draws again still runs the action only once.
 * `show` tells the view which request to draw (null closes the dialog).
 */
export function confirmControls(
  holder: { current: ConfirmRequest | null },
  show: (request: ConfirmRequest | null) => void,
): Omit<ConfirmControls, "request"> {
  return {
    ask: (request) => {
      holder.current = request;
      show(request);
    },
    cancel: () => {
      holder.current = null;
      show(null);
    },
    confirm: () => {
      const request = holder.current;
      holder.current = null;
      show(null);
      request?.run();
    },
  };
}
