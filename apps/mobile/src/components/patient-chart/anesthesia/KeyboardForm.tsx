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
// Only the anesthesia record's screens use this (for its pad and reveal rules); every other form
// of the app uses components/form/FormLayout.tsx, built from the same parts. It measures where
// the keyboard is against the form (utils/keyboard.ts) instead of assuming it starts at the top of the
// screen, so it works under the Beta line and the safe areas, and it adds nothing where the
// system has already resized the window around the keyboard. The Android app draws edge to
// edge, so the system resizes nothing there and the form makes the room itself; the form is
// measured in the keyboard's own coordinates on each platform (measureOnScreen).
//
// Very large text (from the first accessibility size on): the footer does not scroll with the
// body, so everything in it takes room from the field being filled in. On a small phone at the
// largest size the pad and a full-grown Save left the body no room at all (seen on an iPhone
// SE: the fields of the round, dose and fluid forms could not be brought into sight). Two
// rules, both here so every form gets them:
//   - The labels of the footer's own buttons, and Hide keyboard, stop growing at the largest
//     standard size (FooterTextScale), as the chart's header and tabs do.
//   - The body keeps a share of the form's height. A footer that needs more than the rest (an
//     error line at full size above Save, with the keyboard up) gives way and scrolls by itself.
//     Never a footer that holds a number pad (`pad`, or `footerStays`): a pad must not come to
//     rest half out of sight, and such a footer holds nothing else that grows.
// Below that text size the footer is the plain view it always was.
import React, { createContext, useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import { fieldWithButton, keyboardOverlap, revealOffset } from '../../../utils/keyboard';
import { CHROME_MAX_FONT_SCALE, stacksAtFontScale } from '../../../utils/textScale';
import { HIDE_KEYBOARD_LABEL, measureInWindow, measureOnScreen, useKeyboardTop } from '../../form/keyboard';
import { shown as inLanguage } from '../../../i18n/words';
import { scrollsUpright } from '../../../i18n/neverMirrors';

// Shared with every form of the app (components/form/FormLayout.tsx); re-exported for the
// anesthesia record's own imports and tests.
export { HIDE_KEYBOARD_LABEL, measureOnScreen, useKeyboardTop };
const measure = measureInWindow;

/**
 * The largest text scale for a button's label inside a form's fixed footer; undefined anywhere
 * else. The record's BigButton reads it (parts.tsx), so a form's Save follows the rule without
 * saying so itself. What scrolls in the body keeps the person's text size.
 */
export const FooterTextScale = createContext<number | undefined>(undefined);

/** The share of the form's height its scrolling body keeps at very large text. */
export const BODY_MIN_SHARE = '25%';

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
  /** The footer holds a number pad of its own (the round's): it never scrolls, at any text size. */
  footerStays?: boolean;
  /** testID of the scrolling body. */
  testID?: string;
}> = ({ children, footer, scrollRef, contentContainerStyle, footerStyle, revealRef, pad, typingRef, typingError, footerStays = false, testID }) => {
  const colors = useThemeColors();
  const keyboardTop = useKeyboardTop();
  const shown = keyboardTop !== null;
  // Very large text: the body keeps its share and the footer gives way (see the top of the file).
  const givesWay = stacksAtFontScale(useWindowDimensions().fontScale) && !pad && !footerStays;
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
  // Right to left, this scroll view lost its content after a redraw (i18n/neverMirrors.ts).
  const upright = scrollsUpright();
  const footerLook = footer || shownPad ? footerStyle : [styles.bareFooter, { borderTopColor: colors.border }];
  const footerParts = (
    <>
      {shown ? (
        <TouchableOpacity
          onPress={() => Keyboard.dismiss()}
          style={[styles.hide, { borderColor: colors.borderStrong }]}
          accessibilityRole="button"
          accessibilityLabel={inLanguage(HIDE_KEYBOARD_LABEL)}
          testID="anesthesia-hide-keyboard"
        >
          <Text style={[styles.hideText, { color: colors.text }]} maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}>
            {inLanguage(HIDE_KEYBOARD_LABEL)}
          </Text>
        </TouchableOpacity>
      ) : null}
      {shownPad ? (
        <View style={styles.pad} onTouchEnd={showTyped} testID="anesthesia-form-pad">
          {shownPad}
        </View>
      ) : null}
      {footer}
    </>
  );
  // The line above the footer stays where it is while the footer scrolls under it.
  const { borderTopWidth, borderTopColor, ...footerInside }: ViewStyle = StyleSheet.flatten(footerLook) ?? {};

  return (
    <View ref={frameRef} style={[styles.frame, { paddingBottom: overlap }]} onLayout={place}>
      <View ref={bodyRef} style={[styles.body, givesWay && styles.bodyKept]} testID="anesthesia-form-body">
        <ScrollView
          ref={scroll}
          style={upright ? [styles.body, upright.outer] : styles.body}
          contentContainerStyle={upright ? [contentContainerStyle, upright.inner] : contentContainerStyle}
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
        <FooterTextScale.Provider value={CHROME_MAX_FONT_SCALE}>
          {givesWay ? (
            <ScrollView
              style={[styles.footerGivesWay, { borderTopWidth, borderTopColor }]}
              contentContainerStyle={footerInside}
              keyboardShouldPersistTaps="handled"
              bounces={false}
              testID="anesthesia-form-footer"
            >
              {footerParts}
            </ScrollView>
          ) : (
            <View style={footerLook} testID="anesthesia-form-footer">
              {footerParts}
            </View>
          )}
        </FooterTextScale.Provider>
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
  // Very large text: the body's share of the form, whatever the footer holds.
  bodyKept: {
    minHeight: BODY_MIN_SHARE,
  },
  // As tall as what it holds; shorter, and scrolling by itself, when the body needs its share.
  footerGivesWay: {
    flexGrow: 0,
    flexShrink: 1,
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
