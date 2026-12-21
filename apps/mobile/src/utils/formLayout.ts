// apps/mobile/src/utils/formLayout.ts
// Where the fixed footer of a form (components/form/FormLayout.tsx) comes to rest, as plain
// arithmetic. The footer holds Save / Cancel and must always be in reach: above the tab bar or
// the home indicator while the keyboard is down, right above the keyboard while it is up.

/**
 * Room to leave under a form's footer.
 *
 * - Keyboard down: the bottom chrome the form sits behind (`restingInset`: the tab bar, the safe
 *   area, a sheet's pill).
 * - Keyboard up: how much of the form the keyboard covers, as measured (`keyboardOverlap`). The
 *   chrome is under the keyboard then, so it adds nothing. Zero where the system has already made
 *   the room (an iPhone window, a sheet the sheet library lifts), so it never counts twice.
 * - In a bottom sheet on iPhone the sheet library shrinks the sheet's content above the keyboard
 *   itself, while it is still moving: a measurement taken then would count the keyboard a second
 *   time, so the form leaves the room to the sheet. On Android the library leaves it to the
 *   window, which an edge-to-edge app never resizes, so the form makes the room itself there.
 */
export function formBottomPad(input: {
  keyboardShown: boolean;
  keyboardOverlap: number;
  restingInset: number;
  inSheet?: boolean;
  os?: string;
}): number {
  const {
    keyboardShown,
    keyboardOverlap,
    restingInset,
    inSheet = false,
    os,
  } = input;
  if (!keyboardShown) return clean(restingInset);
  if (inSheet && os === 'ios') return 0;
  return clean(keyboardOverlap);
}

/**
 * How far below the screen's bottom edge a sheet's content reaches. The sheet library sizes the
 * content for the sheet's highest position (the whole screen) and slides it down for the lower
 * ones, so at 90 % the last tenth of the content, footer included, is off the screen.
 * `position` is the sheet's top edge from the top of its container, `highestPosition` that edge
 * at the highest snap point.
 */
export function sheetHiddenBelow(
  position: number,
  highestPosition = 0,
): number {
  'worklet';
  const hidden = position - highestPosition;
  return Number.isFinite(hidden) && hidden > 0 ? hidden : 0;
}

function clean(n: number): number {
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}
