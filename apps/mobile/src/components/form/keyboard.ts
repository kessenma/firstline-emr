// apps/mobile/src/components/form/keyboard.ts
// Where the system keyboard and a view are on the screen, for forms that keep their footer above
// the keyboard (FormLayout, the anesthesia record's KeyboardForm). The arithmetic on the answers
// is in utils/keyboard.ts.
import { createContext, useCallback, useContext, useEffect, useState, type RefObject } from 'react';
import { SafeAreaFrameContext } from 'react-native-safe-area-context';
import { keyboardOverlap, pageSheetTop, revealOffset } from '../../utils/keyboard';
import {
  Dimensions,
  Keyboard,
  LayoutAnimation,
  Platform,
  TextInput,
  type KeyboardEvent,
} from 'react-native';

/** Name of the button a form shows while the keyboard is up (a number pad has no key to hide it). */
export const HIDE_KEYBOARD_LABEL = 'Hide keyboard';

/** What a view answers when asked where it is in the window. */
interface Measurable {
  measureInWindow: (
    callback: (x: number, y: number, width: number, height: number) => void,
  ) => void;
}

/** A view's top edge and height in window coordinates; false when `target` can't be measured. */
export function measureInWindow(
  target: unknown,
  done: (frame: { y: number; height: number }) => void,
): boolean {
  const view = target as Partial<Measurable> | null | undefined;
  if (!view || typeof view.measureInWindow !== 'function') return false;
  view.measureInWindow((_x, y, _w, height) => done({ y, height }));
  return true;
}

/** What a view answers when asked where it is from the top of the app's own root view. */
interface MeasurableFromRoot {
  measure: (
    callback: (
      x: number,
      y: number,
      width: number,
      height: number,
      pageX: number,
      pageY: number,
    ) => void,
  ) => void;
}

/**
 * Where a view is on the screen, in the coordinates the keyboard reports its top edge in.
 *
 * On iPhone that is what `measureInWindow` answers. On Android it is not: there `measureInWindow`
 * counts from the top of the visible area, which starts under the status bar, while the keyboard
 * reports its place from the top of the screen. The two differ by the height of the status bar,
 * and a form placed with that answer leaves its Save button that far under the keyboard. The app
 * draws edge to edge on Android, so its root view starts at the top of the screen and `measure`
 * (which counts from the root view) gives the screen position.
 */
export function measureOnScreen(
  target: unknown,
  done: (frame: { y: number; height: number }) => void,
  os: string = Platform.OS,
): boolean {
  if (os !== 'android') return measureInWindow(target, done);
  const view = target as Partial<MeasurableFromRoot> | null | undefined;
  if (!view || typeof view.measure !== 'function') return false;
  view.measure((_x, _y, _w, height, _pageX, pageY) =>
    done({ y: pageY, height }),
  );
  return true;
}

/** Where the keyboard's top edge is right now, or null while it is hidden. */
export function currentKeyboardTop(): number | null {
  const visible = typeof Keyboard.isVisible === 'function' ? Keyboard.isVisible() : false;
  if (!visible) return null;
  const y = typeof Keyboard.metrics === 'function' ? Keyboard.metrics()?.screenY : undefined;
  return typeof y === 'number' && Number.isFinite(y) ? y : null;
}

/**
 * The top edge of the system keyboard in window coordinates, or null while it is hidden. iOS
 * says where the keyboard is going before it moves; Android says where it is once it is there.
 */
export function useKeyboardTop(): number | null {
  // A view mounted while the keyboard is already up (a sheet's content that the sheet re-creates
  // as it settles, seen on the Pixel) hears no event until the keyboard moves again: start from
  // where the keyboard is now.
  const [top, setTop] = useState<number | null>(currentKeyboardTop);
  useEffect(() => {
    const moved = (e: KeyboardEvent) => {
      const y = e?.endCoordinates?.screenY;
      const shown =
        typeof y === 'number' && y < Dimensions.get('window').height;
      if (Platform.OS === 'ios' && e?.duration) {
        // Move with the keyboard instead of jumping ahead of it.
        LayoutAnimation.configureNext({
          duration: Math.max(e.duration, 10),
          update: {
            duration: Math.max(e.duration, 10),
            type: LayoutAnimation.Types[e.easing] ?? 'keyboard',
          },
        });
      }
      setTop(shown ? y : null);
    };
    const hidden = () => setTop(null);
    const subscriptions =
      Platform.OS === 'ios'
        ? [
            Keyboard.addListener('keyboardWillChangeFrame', moved),
            Keyboard.addListener('keyboardDidHide', hidden),
          ]
        : [
            Keyboard.addListener('keyboardDidShow', moved),
            Keyboard.addListener('keyboardDidHide', hidden),
          ];
    return () => subscriptions.forEach(s => s?.remove?.());
  }, []);
  return top;
}

// Suites that stub the safe-area module without it get no frame (and so no sheet).
const NO_FRAME = createContext<{ y: number; height: number } | null>(null);
const FrameContext = SafeAreaFrameContext ?? NO_FRAME;

/**
 * How far below the top of the screen the page sheet this view is in starts (0 outside one):
 * measurements there count from the sheet's top, the keyboard's from the screen's
 * (utils/keyboard.ts pageSheetTop). Needs the SafeAreaProvider the sheet's Modal holds.
 */
export function usePageSheetTop(): number {
  const frame = useContext(FrameContext);
  return pageSheetTop({
    frame,
    screenHeight: Dimensions.get('screen').height,
    os: Platform.OS,
    isPad: Platform.OS === 'ios' && (Platform as { isPad?: boolean }).isPad === true,
  });
}

/** How long a sheet takes to settle after the keyboard moves it (it extends to full height). */
export const SETTLE_MS = 350;

/** When to measure again after the keyboard moves (ms). */
const SETTLE_TIMES = [SETTLE_MS, 2 * SETTLE_MS, 4 * SETTLE_MS];

/**
 * How much of the view in `frameRef` the keyboard covers, measured in the keyboard's own
 * coordinates, again after layouts and once a sheet has settled. Give the measured view a fixed
 * size (flex: 1) and put the room below it inside: then measuring again gives the same answer.
 * `place` measures now (pass it as the view's onLayout). `offsetY` is added to the measured top
 * (a page sheet's top: usePageSheetTop).
 */
export function useKeyboardOverlap(
  frameRef: RefObject<unknown>,
  { offsetY = 0 }: { offsetY?: number } = {},
): {
  keyboardTop: number | null;
  shown: boolean;
  overlap: number;
  place: () => void;
} {
  const keyboardTop = useKeyboardTop();
  const [overlap, setOverlap] = useState(0);
  const place = useCallback(() => {
    if (keyboardTop === null) {
      setOverlap(0);
      return;
    }
    measureOnScreen(frameRef.current, frame =>
      setOverlap(keyboardOverlap({ y: frame.y + offsetY, height: frame.height }, keyboardTop)),
    );
  }, [keyboardTop, frameRef, offsetY]);
  useEffect(() => {
    place();
    if (keyboardTop === null) return undefined;
    // Again while a sheet settles: one that opens with a field already focused is still being
    // laid out and moved (on the UI thread, which fires no layout event) when the keyboard
    // arrives, and the first answers are too small (seen on the Pixel: footer under the keyboard).
    const timers = SETTLE_TIMES.map(ms => setTimeout(place, ms));
    return () => timers.forEach(clearTimeout);
  }, [place, keyboardTop]);
  return { keyboardTop, shown: keyboardTop !== null, overlap, place };
}

/**
 * Scrolls a scrolling view so the field that has the keyboard is in sight, when the keyboard
 * comes up or covers more (`shown`, `overlap` from useKeyboardOverlap) and again once a
 * moving sheet or list has settled. Also when the keyboard says it is shown again without
 * moving, as iOS does when the typing moves to another field. `viewRef` is the scrolling
 * view's visible frame, `offset` where it is scrolled to now (kept by its onScroll), `scrollTo`
 * scrolls it. Answers `reveal`, for a caller that knows the view changed size (FormLayout's
 * footer growing). Used by FormLayout and the admin dashboard's list (M7).
 */
export function useRevealFocusedInput({
  shown,
  overlap,
  viewRef,
  offset,
  scrollTo,
}: {
  shown: boolean;
  overlap: number;
  viewRef: RefObject<unknown>;
  offset: RefObject<number>;
  scrollTo: (y: number) => void;
}): () => void {
  const reveal = useCallback(() => {
    const input = TextInput.State.currentlyFocusedInput?.();
    if (!input) return;
    measureInWindow(viewRef.current, view => {
      measureInWindow(input, field => {
        const next = revealOffset({ view, field, offset: offset.current ?? 0 });
        if (next !== null) scrollTo(next);
      });
    });
  }, [viewRef, offset, scrollTo]);
  useEffect(() => {
    if (!shown) return undefined;
    const timer = setTimeout(reveal, 50);
    const settled = setTimeout(reveal, SETTLE_MS + 50);
    return () => {
      clearTimeout(timer);
      clearTimeout(settled);
    };
  }, [shown, overlap, reveal]);
  useEffect(() => {
    if (!shown) return undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const again = Keyboard.addListener('keyboardDidShow', () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(reveal, 50);
    });
    return () => {
      if (timer) clearTimeout(timer);
      again?.remove?.();
    };
  }, [shown, reveal]);
  return reveal;
}
