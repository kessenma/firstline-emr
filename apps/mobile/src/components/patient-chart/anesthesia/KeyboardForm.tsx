// apps/mobile/src/components/patient-chart/anesthesia/KeyboardForm.tsx
// The scrolling body and fixed footer of a form of the anesthesia record, kept clear of the
// system keyboard: while the keyboard is up the footer (Save) sits just above it, the field
// being typed in stays in sight, and a "Hide keyboard" button is always there, because a number
// pad has no key of its own to put it away.
//
// A form with the app's own number pad hands it over as `pad`: it then sits in the footer, whole
// and still, above the button that saves. In the scrolling body a pad can come to rest with its
// lower rows cut off by the footer's edge, and a tap meant for a half-hidden key lands on Save.
//
// Only the anesthesia record's screens use this. It measures where the keyboard is against the
// form (utils/anesthesia/keyboard.ts) instead of assuming the form starts at the top of the
// screen, so it works under the Beta line and the safe areas, and it adds nothing where the
// system has already resized the window around the keyboard. The Android app draws edge to
// edge, so the system resizes nothing there and the form makes the room itself; the form is
// measured in the keyboard's own coordinates on each platform (measureOnScreen).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Dimensions,
  Keyboard,
  LayoutAnimation,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type KeyboardEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import { fieldWithButton, keyboardOverlap, revealOffset } from '../../../utils/anesthesia/keyboard';

export const HIDE_KEYBOARD_LABEL = 'Hide keyboard';

/** What a view answers when asked where it is in the window. */
interface Measurable {
  measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) => void;
}

function measure(target: unknown, done: (frame: { y: number; height: number }) => void): boolean {
  const view = target as Partial<Measurable> | null | undefined;
  if (!view || typeof view.measureInWindow !== 'function') return false;
  view.measureInWindow((_x, y, _w, height) => done({ y, height }));
  return true;
}

/** What a view answers when asked where it is from the top of the app's own root view. */
interface MeasurableFromRoot {
  measure: (callback: (x: number, y: number, width: number, height: number, pageX: number, pageY: number) => void) => void;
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
  if (os !== 'android') return measure(target, done);
  const view = target as Partial<MeasurableFromRoot> | null | undefined;
  if (!view || typeof view.measure !== 'function') return false;
  view.measure((_x, _y, _w, height, _pageX, pageY) => done({ y: pageY, height }));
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
      const shown = typeof y === 'number' && y < Dimensions.get('window').height;
      if (Platform.OS === 'ios' && e?.duration) {
        // Move with the keyboard instead of jumping ahead of it.
        LayoutAnimation.configureNext({
          duration: Math.max(e.duration, 10),
          update: { duration: Math.max(e.duration, 10), type: LayoutAnimation.Types[e.easing] ?? 'keyboard' },
        });
      }
      setTop(shown ? y : null);
    };
    const hidden = () => setTop(null);
    const subscriptions =
      Platform.OS === 'ios'
        ? [Keyboard.addListener('keyboardWillChangeFrame', moved), Keyboard.addListener('keyboardDidHide', hidden)]
        : [Keyboard.addListener('keyboardDidShow', moved), Keyboard.addListener('keyboardDidHide', hidden)];
    return () => subscriptions.forEach((s) => s?.remove?.());
  }, []);
  return top;
}

export const KeyboardForm: React.FC<{
  children: React.ReactNode;
  /** Stays in sight under the body: above the keyboard while it is up. */
  footer?: React.ReactNode;
  /** The body's scroll view, for a form that brings its own active field into view. */
  scrollRef?: React.RefObject<ScrollView | null>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  footerStyle?: StyleProp<ViewStyle>;
  /**
   * A view that holds the field's own button (a Save under a note). While a field in the body
   * has the keyboard, the body scrolls so this view's bottom edge shows too.
   */
  revealRef?: React.RefObject<View | null>;
  /**
   * The form's own number pad. It is part of the footer, above the footer's buttons: it does
   * not scroll, so no key can come to rest half out of sight above Save, and nothing typed can
   * push it. Left out while the system keyboard is up (a text field of the form is being typed
   * in), so that field keeps its room on a small screen.
   */
  pad?: React.ReactNode;
  /**
   * The view the pad types into. A press on the pad scrolls the body until this view is in
   * sight; the pad itself stays where it is.
   */
  typingRef?: React.RefObject<View | null>;
  /**
   * What the form says is wrong with what was typed, shown inside `typingRef`. When it appears
   * the body scrolls there too: a refusal to save must not happen out of sight.
   */
  typingError?: string | null;
  /** testID of the scrolling body. */
  testID?: string;
}> = ({ children, footer, scrollRef, contentContainerStyle, footerStyle, revealRef, pad, typingRef, typingError, testID }) => {
  const colors = useThemeColors();
  const keyboardTop = useKeyboardTop();
  const shown = keyboardTop !== null;
  const [overlap, setOverlap] = useState(0);
  const frameRef = useRef<View>(null);
  const bodyRef = useRef<View>(null);
  const ownScrollRef = useRef<ScrollView>(null);
  const scroll = scrollRef ?? ownScrollRef;
  const offset = useRef(0);

  // How much of this form the keyboard covers. The frame's own size does not change with the
  // padding below, so measuring it again after a layout gives the same answer.
  const place = useCallback(() => {
    if (keyboardTop === null) {
      setOverlap(0);
      return;
    }
    measureOnScreen(frameRef.current, (frame) => setOverlap(keyboardOverlap(frame, keyboardTop)));
  }, [keyboardTop]);
  useEffect(place, [place]);

  /** Scrolls the body so the field that has the keyboard (and its button) is in sight. */
  const reveal = useCallback(() => {
    const input = TextInput.State.currentlyFocusedInput?.();
    if (!input) return;
    measure(bodyRef.current, (view) => {
      measure(input, (field) => {
        const scrollTo = (target: { y: number; height: number }) => {
          const next = revealOffset({ view, field: target, offset: offset.current });
          if (next !== null) scroll.current?.scrollTo({ y: next, animated: true });
        };
        if (!measure(revealRef?.current, (holder) => scrollTo(fieldWithButton(field, holder)))) scrollTo(field);
      });
    });
  }, [revealRef, scroll]);

  // Once the body has its new height above the keyboard, and again when the keyboard has
  // settled (a second field of another keyboard type changes its height).
  useEffect(() => {
    if (!shown) return undefined;
    const timer = setTimeout(reveal, 50);
    const settled = Keyboard.addListener('keyboardDidShow', reveal);
    return () => {
      clearTimeout(timer);
      settled?.remove?.();
    };
  }, [shown, overlap, reveal]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = e.nativeEvent.contentOffset.y;
  };

  /** After a press on the pad: scrolls the body so what the pad types into is in sight. */
  const padTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showTyped = useCallback(() => {
    if (!typingRef) return;
    if (padTimer.current) clearTimeout(padTimer.current);
    // Once the key's own change is laid out (a line under the number may have appeared). Both
    // views are measured the same way and only their distance is used, so Android's count from
    // under the status bar (see measureOnScreen) makes no difference here.
    padTimer.current = setTimeout(() => {
      measure(bodyRef.current, (view) => {
        measure(typingRef.current, (typed) => {
          const next = revealOffset({ view, field: typed, offset: offset.current });
          if (next !== null) scroll.current?.scrollTo({ y: next, animated: true });
        });
      });
    }, 50);
  }, [typingRef, scroll]);
  useEffect(
    () => () => {
      if (padTimer.current) clearTimeout(padTimer.current);
    },
    [],
  );
  useEffect(() => {
    if (typingError) showTyped();
  }, [typingError, showTyped]);
  const shownPad = shown ? null : pad;

  return (
    <View ref={frameRef} style={[styles.frame, { paddingBottom: overlap }]} onLayout={place}>
      <View ref={bodyRef} style={styles.body}>
        <ScrollView
          ref={scroll}
          style={styles.body}
          contentContainerStyle={contentContainerStyle}
          keyboardShouldPersistTaps="handled"
          // A drag on the form puts the keyboard away.
          keyboardDismissMode="on-drag"
          onScroll={onScroll}
          scrollEventThrottle={16}
          testID={testID}
        >
          {children}
        </ScrollView>
      </View>
      {footer || shownPad || shown ? (
        <View style={footer || shownPad ? footerStyle : [styles.bareFooter, { borderTopColor: colors.border }]}>
          {shown ? (
            <TouchableOpacity
              onPress={() => Keyboard.dismiss()}
              style={[styles.hide, { borderColor: colors.borderStrong }]}
              accessibilityRole="button"
              accessibilityLabel={HIDE_KEYBOARD_LABEL}
              testID="anesthesia-hide-keyboard"
            >
              <Text style={[styles.hideText, { color: colors.text }]}>{HIDE_KEYBOARD_LABEL}</Text>
            </TouchableOpacity>
          ) : null}
          {shownPad ? (
            <View style={styles.pad} onTouchEnd={showTyped} testID="anesthesia-form-pad">
              {shownPad}
            </View>
          ) : null}
          {footer}
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  frame: {
    flex: 1,
  },
  body: {
    flex: 1,
  },
  // A little more than the footer's own gap between the pad's last row and the button that saves.
  pad: {
    marginBottom: spacing.sm,
  },
  bareFooter: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
  },
  hide: {
    alignSelf: 'flex-end',
    minHeight: 48,
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
  },
  hideText: {
    fontSize: typography.fontSize.md,
    fontWeight: typography.fontWeight.medium,
  },
});
