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
