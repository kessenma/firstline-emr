// apps/mobile/src/components/form/keyboard.ts
// Where the system keyboard and a view are on the screen, for forms that keep their footer above
// the keyboard (FormLayout, the anesthesia record's KeyboardForm). The arithmetic on the answers
// is in utils/keyboard.ts.
import { useEffect, useState } from 'react';
import {
  Dimensions,
  Keyboard,
  LayoutAnimation,
  Platform,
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

/**
 * The top edge of the system keyboard in window coordinates, or null while it is hidden. iOS
 * says where the keyboard is going before it moves; Android says where it is once it is there.
 */
export function useKeyboardTop(): number | null {
  const [top, setTop] = useState<number | null>(null);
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
