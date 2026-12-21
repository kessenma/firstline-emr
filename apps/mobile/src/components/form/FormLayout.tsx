// apps/mobile/src/components/form/FormLayout.tsx
// The one layout every edit form of the phone app uses (Kyle's rule, edge-case audit Phase 3):
// a scrolling body and a fixed footer holding the form's buttons, so Save / Cancel are always in
// reach and never at the end of a long scroll.
//
// - Keyboard down: the footer rests above the bottom chrome: the tab bar while it shows, the home
//   indicator / Android navigation bar otherwise, and a minimized sheet's pill
//   (hooks/useBottomChrome.ts). A screen that already ends above its own bar (the patient chart)
//   passes `bottomInset`.
// - Keyboard up: the footer rides just above the keyboard, with a "Hide keyboard" button (a number
//   pad has no key to put itself away), and the field being typed in is scrolled into sight.
//   The keyboard's place is measured against the form (components/form/keyboard.ts,
//   utils/keyboard.ts) instead of assumed, so it works under a header, the demo banner and in
//   a Modal, and it adds nothing where the system has already made the room.
// - Taps reach a button with the keyboard up (`keyboardShouldPersistTaps="handled"`); a drag on
//   the body puts the keyboard away.
// - Inside a BottomSheet the body is the sheet's own scroll view (so dragging works with the
//   sheet's gestures) and the footer follows the sheet as it moves between its snap points: the
//   sheet library lays its content out for full height and slides it down, which would otherwise
//   leave the footer below the screen at 90 %.
//
// `error` shows above the buttons, in sight of the button that was just tapped, instead of at the
// top of a long form.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { BottomSheetScrollView, useBottomSheet } from '@gorhom/bottom-sheet';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardOff } from 'lucide-react-native';
import { useIsDarkMode, useThemeColors } from '../../contexts/ThemeContext';
import { useInsideBottomSheet } from '../BottomSheet';
import { Button, buttonContentColor } from '../ui/Button';
import { useBottomChromeInset } from '../../hooks/useBottomChrome';
import { borderRadius, spacing, typography } from '../../utils/theme';
import { keyboardOverlap, revealOffset } from '../../utils/keyboard';
import { formBottomPad, sheetHiddenBelow } from '../../utils/formLayout';
import {
  HIDE_KEYBOARD_LABEL,
  measureInWindow,
  measureOnScreen,
  useKeyboardTop,
} from './keyboard';

export { HIDE_KEYBOARD_LABEL };

/** How long a sheet takes to settle after the keyboard moves it (it extends to full height). */
const SETTLE_MS = 350;

export interface FormLayoutProps {
  children: React.ReactNode;
  /** The form's buttons (usually a FormFooter). Always in sight under the body. */
  footer?: React.ReactNode;
  /** What went wrong with the last Save, shown right above the buttons. */
  error?: string | null;
  /** Fixed above the scrolling body (tabs, a summary line). */
  header?: React.ReactNode;
  /** The body's scroll view, for a form that scrolls to a field itself. */
  scrollRef?: React.RefObject<any>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  footerStyle?: StyleProp<ViewStyle>;
  /**
   * Room under the footer while the keyboard is down. Defaults to the bottom chrome (tab bar,
   * safe area, a minimized sheet's pill); inside a sheet, to the safe area.
   */
  bottomInset?: number;
  /** Passed on to the scrolling body (refreshControl, stickyHeaderIndices, onScroll, ...). */
  scrollProps?: Omit<
    ScrollViewProps,
    'children' | 'contentContainerStyle' | 'style' | 'ref'
  >;
  /** testID of the scrolling body; the footer is `${testID}-footer`. */
  testID?: string;
}

export const FormLayout: React.FC<FormLayoutProps> = ({
  children,
  footer,
  error,
  header,
  scrollRef,
  contentContainerStyle,
  style,
  footerStyle,
  bottomInset,
  scrollProps,
  testID,
}) => {
  const colors = useThemeColors();
  const isDark = useIsDarkMode();
  const inSheet = useInsideBottomSheet();
  const insets = useSafeAreaInsets();
  const chromeInset = useBottomChromeInset();
  const restingInset = bottomInset ?? (inSheet ? insets.bottom : chromeInset);

  const keyboardTop = useKeyboardTop();
  const shown = keyboardTop !== null;
  const [overlap, setOverlap] = useState(0);
  const frameRef = useRef<View>(null);
  const bodyRef = useRef<View>(null);
  const ownScrollRef = useRef<any>(null);
  const scroll = scrollRef ?? ownScrollRef;
  const offset = useRef(0);

  // How much of this form the keyboard covers. The frame's own size does not change with the
  // padding below, so measuring again after a layout gives the same answer.
  const place = useCallback(() => {
    if (keyboardTop === null) {
      setOverlap(0);
      return;
    }
    measureOnScreen(frameRef.current, frame =>
      setOverlap(keyboardOverlap(frame, keyboardTop)),
    );
  }, [keyboardTop]);
  useEffect(() => {
    place();
    if (keyboardTop === null) return undefined;
    // Again once a sheet has finished moving up with the keyboard.
    const timer = setTimeout(place, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [place, keyboardTop]);

  /** Scrolls the body so the field that has the keyboard is in sight. */
  const reveal = useCallback(() => {
    const input = TextInput.State.currentlyFocusedInput?.();
    if (!input) return;
    measureInWindow(bodyRef.current, view => {
      measureInWindow(input, field => {
        const next = revealOffset({ view, field, offset: offset.current });
        if (next !== null)
          scroll.current?.scrollTo?.({ y: next, animated: true });
      });
    });
  }, [scroll]);
  useEffect(() => {
    if (!shown) return undefined;
    const timer = setTimeout(reveal, 50);
    const settled = setTimeout(reveal, SETTLE_MS + 50);
    return () => {
      clearTimeout(timer);
      clearTimeout(settled);
    };
  }, [shown, overlap, reveal]);

  const ownOnScroll = scrollProps?.onScroll;
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = e.nativeEvent.contentOffset.y;
    ownOnScroll?.(e);
  };

  const pad = formBottomPad({
    keyboardShown: shown,
    keyboardOverlap: overlap,
    restingInset,
    inSheet,
    os: Platform.OS,
  });
  const Body: React.ComponentType<any> = inSheet
    ? BottomSheetScrollView
    : ScrollView;
  const background = inSheet ? colors.surface : colors.background;

  return (
    <View
      ref={frameRef}
      style={[styles.frame, style]}
      onLayout={place}
      collapsable={false}
    >
      {header}
      <View ref={bodyRef} style={styles.body} collapsable={false}>
        <Body
          {...scrollProps}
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
        </Body>
      </View>
      {footer || error || shown ? (
        <View
          style={[
            styles.footer,
            { borderTopColor: colors.border, backgroundColor: background },
            footerStyle,
          ]}
          testID={testID ? `${testID}-footer` : 'form-footer'}
        >
          {error ? (
            <Text
              // The darker red on light grounds: plain error red is under 4.5:1 there.
              style={[
                styles.error,
                { color: isDark ? colors.error : colors.errorDark },
              ]}
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              testID="form-error"
            >
              {error}
            </Text>
          ) : null}
          <View style={styles.footerRow}>
            {shown ? (
              <TouchableOpacity
                onPress={() => Keyboard.dismiss()}
                style={[styles.hide, { borderColor: colors.borderStrong }]}
                accessibilityRole="button"
                accessibilityLabel={HIDE_KEYBOARD_LABEL}
                testID="form-hide-keyboard"
              >
                <KeyboardOff size={22} color={colors.text} />
              </TouchableOpacity>
            ) : null}
            <View style={styles.footerContent}>{footer}</View>
          </View>
        </View>
      ) : null}
      <View
        style={{ height: pad, backgroundColor: background }}
        testID="form-bottom-pad"
      />
      {inSheet && !shown ? <SheetFollower color={background} /> : null}
    </View>
  );
};

/**
 * Inside a sheet: room under the footer equal to how far the sheet's content reaches below the
 * screen at the sheet's current position, on the UI thread, so the footer rides with the sheet.
 */
const SheetFollower: React.FC<{ color: string }> = ({ color }) => {
  const sheet = useSheetPosition();
  const style = useAnimatedStyle(() => ({
    height: sheet ? sheetHiddenBelow(sheet.animatedPosition.value) : 0,
  }));
  return <Animated.View style={[{ backgroundColor: color }, style]} />;
};

/** The sheet's position, or null outside a gorhom sheet (the hook throws there). */
function useSheetPosition(): { animatedPosition: { value: number } } | null {
  try {
    return useBottomSheet();
  } catch {
    return null;
  }
}

export interface FormFooterProps {
  /** Cancel; left out when the form closes another way (a sheet's X). */
  onCancel?: () => void;
  cancelLabel?: string;
  onSubmit: () => void;
  submitLabel?: string;
  submitting?: boolean;
  submitDisabled?: boolean;
  /** Icon before the submit label, drawn in the label's colour. */
  submitIcon?: (color: string) => React.ReactNode;
  /** A short line above the buttons ("Draft saved", why Save is grey). */
  status?: React.ReactNode;
  submitTestID?: string;
  cancelTestID?: string;
}

/** Cancel and Save, 48 pt tall, the same in every form. */
export const FormFooter: React.FC<FormFooterProps> = ({
  onCancel,
  cancelLabel = 'Cancel',
  onSubmit,
  submitLabel = 'Save',
  submitting = false,
  submitDisabled = false,
  submitIcon,
  status,
  submitTestID,
  cancelTestID,
}) => {
  const colors = useThemeColors();
  const disabled = submitDisabled || submitting;
  const labelColor = buttonLabelColor(colors, disabled);
  // The status line sits above the buttons, so the buttons keep their width when the keyboard's
  // Hide button joins the row.
  return (
    <View style={styles.footerColumn}>
      {status ? <View style={styles.status}>{status}</View> : null}
      <View style={styles.buttons}>
        {onCancel ? (
          <Button
            variant="outline"
            size="lg"
            onPress={onCancel}
            disabled={submitting}
            style={styles.flexButton}
            testID={cancelTestID}
            textStyle={styles.cancelText}
          >
            {cancelLabel}
          </Button>
        ) : null}
        <Button
          variant="default"
          size="lg"
          onPress={onSubmit}
          disabled={disabled}
          style={styles.flexButton}
          testID={submitTestID}
          accessibilityLabel={submitLabel}
        >
          {submitting ? (
            <ActivityIndicator size="small" color={labelColor} />
          ) : (
            <View style={styles.submitContent}>
              {submitIcon?.(labelColor)}
              <Text
                style={[styles.submitText, { color: labelColor }]}
                numberOfLines={1}
              >
                {submitLabel}
              </Text>
            </View>
          )}
        </Button>
      </View>
    </View>
  );
};

function buttonLabelColor(
  colors: ReturnType<typeof useThemeColors>,
  disabled: boolean,
): string {
  return buttonContentColor('default', colors, disabled);
}

const styles = StyleSheet.create({
  frame: {
    flex: 1,
  },
  body: {
    flex: 1,
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    gap: spacing.xs,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  footerContent: {
    flex: 1,
  },
  error: {
    fontSize: typography.fontSize.sm,
    lineHeight: Math.round(typography.fontSize.sm * 1.25),
  },
  hide: {
    width: 48,
    height: 48,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  footerColumn: {
    gap: spacing.xs,
  },
  status: {
    minHeight: 0,
  },
  flexButton: {
    flex: 1,
  },
  submitContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  submitText: {
    fontSize: typography.fontSize.md,
    fontWeight: typography.fontWeight.semibold,
  },
  cancelText: {
    fontSize: typography.fontSize.md,
    fontWeight: typography.fontWeight.semibold,
  },
});
