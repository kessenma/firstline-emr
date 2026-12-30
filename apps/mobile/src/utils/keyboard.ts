// apps/mobile/src/utils/keyboard.ts
// Where the system keyboard sits against a form, as plain arithmetic: how much of the form it
// covers, and how far the form must scroll so the field being typed in (and the button under it)
// stays in sight. Pure; components/form/FormLayout.tsx and the anesthesia record's KeyboardForm
// do the measuring.

/** A view's top edge and height, in window coordinates. */
export interface Frame {
  y: number;
  height: number;
}

/** Space kept between a revealed field and the edge of the scrolling area. */
export const REVEAL_MARGIN = 12;

/**
 * How many points of a view the keyboard covers: the view's bottom edge minus the keyboard's top
 * edge, never negative. Zero while the keyboard is hidden (`keyboardTop` null) or sits below the
 * view, as it does when the system has already resized the window around it.
 */
export function keyboardOverlap(view: Frame, keyboardTop: number | null): number {
  if (keyboardTop === null || !Number.isFinite(keyboardTop)) return 0;
  const covered = view.y + view.height - keyboardTop;
  return Number.isFinite(covered) && covered > 0 ? Math.round(covered) : 0;
}

/**
 * The scroll offset that brings `field` into the visible part of a scrolling `view`, or null when
 * it is in sight already. `offset` is where the view is scrolled to now.
 *
 * A field below the visible part is brought up until its bottom edge shows, but never so far
 * that its top edge leaves: for something taller than the visible part, the top wins, since that
 * is where the typing is. A field above the visible part is brought down to the top.
 */
export function revealOffset(input: { view: Frame; field: Frame; offset: number; margin?: number }): number | null {
  const { view, field, offset } = input;
  const margin = input.margin ?? REVEAL_MARGIN;
  const numbers = [view.y, view.height, field.y, field.height, offset];
  if (numbers.some((n) => !Number.isFinite(n)) || view.height <= 0) return null;

  const viewTop = view.y + margin;
  const viewBottom = view.y + view.height - margin;
  const fieldBottom = field.y + field.height;

  let delta = 0;
  if (field.y < viewTop) {
    delta = field.y - viewTop;
  } else if (fieldBottom > viewBottom) {
    delta = Math.min(fieldBottom - viewBottom, field.y - viewTop);
  }
  const next = Math.max(0, Math.round(offset + delta));
  return next === Math.round(offset) ? null : next;
}

/** From the field's own top down to the bottom of the view that holds its button. */
export function fieldWithButton(field: Frame, holder: Frame | null): Frame {
  if (!holder || !Number.isFinite(holder.y) || !Number.isFinite(holder.height)) return field;
  const bottom = Math.max(field.y + field.height, holder.y + holder.height);
  return { y: field.y, height: bottom - field.y };
}

/**
 * How far below the top of the screen a page sheet starts, or 0 outside one.
 *
 * Inside a React Native `Modal presentationStyle="pageSheet"` on iPhone, a view's place is
 * measured from the top of the sheet, not of the screen, while the keyboard says where it is on
 * the screen: a form there thought the keyboard covered that much less and left its Save button
 * under it (End early, Organization details; admin parity M7). The sheet reaches the bottom of
 * the screen, so its top is the screen's height minus the sheet's. `frame` is the frame of the
 * nearest SafeAreaProvider, which the library measures from the top of its view controller:
 * inside a Modal that is the sheet (y 0, the sheet's height). The app's root provider fills the
 * screen (0 here), and a provider placed lower on the screen, as under the demo banner
 * (DemoFrame), has a y of its own: not a sheet, 0 too. iPad sheets float in the middle (not
 * handled), and Android has no page sheet.
 */
export function pageSheetTop(input: {
  frame: { y: number; height: number } | null | undefined;
  screenHeight: number;
  os: string;
  isPad: boolean;
}): number {
  const { frame, screenHeight, os, isPad } = input;
  if (os !== 'ios' || isPad || !frame) return 0;
  const frameHeight = frame.height;
  if (!Number.isFinite(frame.y) || Math.abs(frame.y) > 1) return 0;
  if (typeof frameHeight !== 'number' || !Number.isFinite(frameHeight) || frameHeight <= 0) return 0;
  const gap = screenHeight - frameHeight;
  // A sheet starts under the status bar, well above the middle of the screen.
  return Number.isFinite(gap) && gap > 1 && gap < screenHeight / 2 ? Math.round(gap) : 0;
}
