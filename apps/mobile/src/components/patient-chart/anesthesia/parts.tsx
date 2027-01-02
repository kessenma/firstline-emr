// apps/mobile/src/components/patient-chart/anesthesia/parts.tsx
// Small pieces every screen of the anesthesia record shares: the Beta line, large buttons,
// choice chips, the number pad, the time choice ("now" or Earlier…) and the panel frame.
//
// Built for a gloved hand or a phone in a sterile bag (plan F14): targets are at least 48 pt
// high, nothing needs a swipe or a long press, and text wraps instead of clipping at large
// text sizes. Colors come from the theme only; none of them says anything about a value.
import React, { useContext, useEffect, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type ScrollView,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Delete, X } from 'lucide-react-native';
import { Button } from '../../ui/Button';
import { FooterTextScale, KeyboardForm } from './KeyboardForm';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { CHROME_MAX_FONT_SCALE } from '../../../utils/textScale';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import type { ButtonVariant } from '../../../utils/buttonColors';
import { BETA_BADGE, BETA_LINE } from '../../../utils/anesthesia/feature';
import { said } from '../../../utils/anesthesia/reader';
import { keepsLtr } from '../../../i18n/neverMirrors';
import { backTimed, formatClock, isoAt } from '@firstline/shared/anesthesia';
import type { PadKey } from '@firstline/shared/anesthesia';

export type Colors = ReturnType<typeof useThemeColors>;

/**
 * The slim line every screen of the record carries while the feature is a beta. It stays on
 * screen above everything, so its text stops growing at the largest standard size, as the
 * chart's header does: at the largest accessibility size it took 150 pt of a small phone's 667
 * on every screen of the record. The words are the same at every size.
 */
export const BetaLine: React.FC = () => {
  const colors = useThemeColors();
  return (
    <View
      style={[styles.banner, { backgroundColor: colors.surfaceTertiary, borderBottomColor: colors.borderDark }]}
      accessibilityRole="text"
      testID="anesthesia-beta-line"
    >
      <Text style={[styles.bannerText, { color: colors.text }]} maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}>
        {said(BETA_LINE)}
      </Text>
    </View>
  );
};

/**
 * The shared Button at `size="lg"` (52 pt, 17 pt label), kept at least 56 pt tall for theatre;
 * `compact` is `size="md"` held at 48 pt. Labels wrap at large text sizes. In a form's fixed
 * footer the label stops growing at the largest standard size (KeyboardForm, FooterTextScale).
 */
export const BigButton: React.FC<{
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** A smaller button for secondary actions. Still 48 pt high. */
  compact?: boolean;
  /** Extra text style, for the one or two buttons that are larger still. */
  labelStyle?: StyleProp<TextStyle>;
  /** Text-scale cap (fixed chrome such as the chart's anesthesia row). */
  maxFontSizeMultiplier?: number;
  /** What a screen reader says, where the label alone does not say which thing the button acts on. */
  spokenLabel?: string;
}> = ({ label, onPress, variant = 'primary', disabled, style, testID, compact, labelStyle, maxFontSizeMultiplier, spokenLabel }) => {
  const footerScale = useContext(FooterTextScale);
  return (
    <Button
      variant={variant}
      size={compact ? 'md' : 'lg'}
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? footerScale}
      onPress={onPress}
      disabled={disabled}
      style={[compact ? styles.bigButtonCompact : styles.bigButton, style]}
      textStyle={labelStyle}
      accessibilityLabel={spokenLabel ?? label}
      testID={testID}
    >
      {label}
    </Button>
  );
};

export const SectionLabel: React.FC<{ children: string; hint?: string }> = ({ children, hint }) => {
  const colors = useThemeColors();
  return (
    <View style={styles.sectionLabel}>
      <Text style={[styles.sectionLabelText, { color: colors.text }]}>{children}</Text>
      {hint ? <Text style={[styles.sectionHint, { color: colors.textSecondary }]}>{hint}</Text> : null}
    </View>
  );
};

/** One of several: wrapping chips, each a full-size target. */
export function ChoiceChips<T extends string>({
  options,
  value,
  onChange,
  labelPrefix,
}: {
  options: readonly { value: T; label: string }[];
  value: T | null | '';
  onChange: (value: T) => void;
  /** Read before each chip's label by screen readers, to tell groups apart. */
  labelPrefix?: string;
}): React.ReactElement {
  const colors = useThemeColors();
  return (
    <View style={styles.chips}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <TouchableOpacity
            key={o.value}
            onPress={() => onChange(o.value)}
            style={[
              styles.chip,
              {
                borderColor: selected ? colors.text : colors.borderStrong,
                backgroundColor: selected ? colors.text : 'transparent',
              },
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={labelPrefix ? `${labelPrefix}: ${o.label}` : o.label}
          >
            <Text style={[styles.chipText, { color: selected ? colors.background : colors.text }]}>{o.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

/** A quiet note: a reminder, or a fact about the case. Never a warning colour. */
export const QuietChip: React.FC<{ text: string; testID?: string }> = ({ text, testID }) => {
  const colors = useThemeColors();
  return (
    <View
      style={[styles.quietChip, { borderColor: colors.borderStrong, backgroundColor: colors.surfaceSecondary }]}
      testID={testID}
    >
      <Text style={[styles.quietChipText, { color: colors.text }]}>{text}</Text>
    </View>
  );
};

const PAD_MAX_FONT_SCALE = 1.3;

const PAD_ROWS: readonly (readonly PadKey[])[] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['.', '0', 'back'],
];

/** The number pad: large keys, no system keyboard, so nothing jumps and gloves work. */
export const Keypad: React.FC<{
  onKey: (key: PadKey) => void;
  decimals: boolean;
  /** Slightly lower keys, for a pad fixed at the bottom of a form. Still 48 pt or more. */
  compact?: boolean;
}> = ({ onKey, decimals, compact }) => {
  const colors = useThemeColors();
  return (
    <View style={[styles.pad, compact && styles.padCompact]} testID="anesthesia-keypad">
      {PAD_ROWS.map((row) => (
        // 1 2 3 from the left in every language, like the phone's own number pad.
        <View key={row.join('')} style={[styles.padRow, keepsLtr()]}>
          {row.map((key) => {
            const off = key === '.' && !decimals;
            return (
              <TouchableOpacity
                key={key}
                onPress={() => onKey(key)}
                disabled={off}
                style={[
                  styles.padKey,
                  compact && styles.padKeyCompact,
                  { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderDark },
                  off && { backgroundColor: 'transparent' },
                ]}
                accessibilityRole="button"
                accessibilityLabel={key === 'back' ? 'Delete' : key === '.' ? 'Point' : `Key ${key}`}
              >
                {key === 'back' ? (
                  <Delete size={26} color={colors.text} />
                ) : (
                  // Digits are large already; capping their growth keeps the pad on screen.
                  <Text
                    style={[styles.padKeyText, { color: off ? colors.textTertiary : colors.text }]}
                    maxFontSizeMultiplier={PAD_MAX_FONT_SCALE}
                  >
                    {key}
                  </Text>
                )}
              </TouchableOpacity>
            );
          })}
        </View>
      ))}
    </View>
  );
};

/**
 * When it happened: now, or back-timed with "Earlier…". Holds minutes ago, so "now" still means
 * the moment of saving. Never in the future.
 */
export const TimeChoice: React.FC<{
  minutesAgo: number;
  onChange: (minutesAgo: number) => void;
  nowMs: number;
  /** Show the earlier/later buttons straight away (the caller already offered "Earlier…"). */
  startOpen?: boolean;
}> = ({ minutesAgo, onChange, nowMs, startOpen = false }) => {
  const colors = useThemeColors();
  const [open, setOpen] = useState(startOpen || minutesAgo > 0);
  const at = formatClock(isoAt(backTimed(nowMs, minutesAgo)));
  const step = (delta: number) => onChange(Math.max(0, minutesAgo + delta));
  return (
    <View style={[styles.timeBox, { borderColor: colors.borderDark }]}>
      <View style={styles.timeRow}>
        <Text style={[styles.timeText, { color: colors.text }]} testID="anesthesia-time-text">
          {minutesAgo === 0 ? `Time: now (${at})` : `Time: ${at} (${minutesAgo} min ago)`}
        </Text>
        {!open ? (
          <BigButton label="Earlier…" variant="outline" compact onPress={() => setOpen(true)} testID="anesthesia-earlier" />
        ) : null}
      </View>
      {open ? (
        <View style={styles.timeSteps}>
          <BigButton label="1 min earlier" variant="outline" compact onPress={() => step(1)} />
          <BigButton label="5 min earlier" variant="outline" compact onPress={() => step(5)} />
          <BigButton label="1 min later" variant="outline" compact onPress={() => step(-1)} disabled={minutesAgo === 0} />
          <BigButton
            label="Now"
            variant="outline"
            compact
            onPress={() => {
              onChange(0);
              setOpen(startOpen);
            }}
          />
        </View>
      ) : null}
    </View>
  );
};

/** What the Back question says (Android's Back button or gesture on a form with something in it). */
export const LEAVE_FORM_TITLE = 'Close this form?';
export const LEAVE_NOTE_TITLE = 'Leave without saving the note?';
export const LEAVE_FORM_MESSAGE = 'What you entered here is not saved yet.';
export const LEAVE_FORM_STAY = 'Keep editing';
export const LEAVE_FORM_LEAVE = 'Close without saving';

/**
 * Asks before something entered is dropped; `leave` runs only on "Close without saving".
 * `stay`, when given, runs when the question is closed any other way ("Keep editing", or
 * Android's Back on the question), for a caller that must know the question is gone.
 */
export function askBeforeLeaving(title: string, leave: () => void, stay?: () => void): void {
  // The constants stay English (tests compare them); the box is drawn in the screen's language.
  const go = { text: said(LEAVE_FORM_LEAVE), style: 'destructive' as const, onPress: leave };
  if (!stay) {
    Alert.alert(said(title), said(LEAVE_FORM_MESSAGE), [{ text: said(LEAVE_FORM_STAY), style: 'cancel' }, go]);
    return;
  }
  Alert.alert(said(title), said(LEAVE_FORM_MESSAGE), [{ text: said(LEAVE_FORM_STAY), style: 'cancel', onPress: stay }, go], { onDismiss: stay });
}

/**
 * Android's Back button or gesture while a form is open: it closes the form, never the screen
 * under it, and when the form was touched it asks first, so a typed entry is not lost by a
 * stray swipe from the edge. `touched` is read when Back is pressed. Does nothing on iPhone,
 * which has no such button.
 */
export function useFormBack(onClose: () => void, touched: React.RefObject<boolean>): void {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onBack = () => {
      if (!touched.current) {
        close.current();
        return true;
      }
      askBeforeLeaving(LEAVE_FORM_TITLE, () => close.current());
      return true;
    };
    const subscription = BackHandler.addEventListener('hardwareBackPress', onBack);
    openForms.push(onBack);
    return () => {
      subscription.remove();
      const at = openForms.lastIndexOf(onBack);
      if (at !== -1) openForms.splice(at, 1);
    };
  }, [touched]);
}

/** What Back does on each form that is open now, oldest first. */
const openForms: (() => boolean)[] = [];

/**
 * Android's Back for a form shown inside a `Modal` (the admin's limit table). A Modal is its
 * own window: while it is open the system hands Back to the Modal's `onRequestClose`, and the
 * listeners of `useFormBack` never hear it. The Modal calls this from there, and Back then does
 * what it does on every other form of the record: an untouched form closes, a touched one asks
 * first. False when no form is open, so the caller closes the Modal itself.
 */
export function formBackPressed(): boolean {
  const newest = openForms[openForms.length - 1];
  return newest ? newest() : false;
}

/**
 * Android's Back on a screen that holds something typed but not saved (the note on the After
 * tab): it asks first, and leaves only on "Close without saving". With nothing unsaved it
 * stays out of the way and Back does what it always does.
 */
export function useUnsavedBack(unsaved: boolean, onLeave: (() => void) | undefined, title: string = LEAVE_NOTE_TITLE): void {
  const leave = useRef(onLeave);
  leave.current = onLeave;
  useEffect(() => {
    if (!unsaved) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      askBeforeLeaving(title, () => leave.current?.());
      return true;
    });
    return () => subscription.remove();
  }, [unsaved, title]);
}

/**
 * A full-height form inside the case screen: title, close, scrolling body, fixed footer. The
 * body and footer stay clear of the system keyboard (KeyboardForm): Save is never under it.
 * The title is fixed above the body like the Beta line, and stops growing where that does.
 * Android's Back closes the form, and asks first once the form was touched (useFormBack).
 */
export const Panel: React.FC<{
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Shown right of the title (the checklist's info button). */
  accessory?: React.ReactNode;
  testID?: string;
  /** The body's scroll view, for a form that brings its active field into view. */
  scrollRef?: React.RefObject<ScrollView | null>;
  /** The form's own number pad: kept in the footer, above its buttons (see KeyboardForm). */
  pad?: React.ReactNode;
  /** The view the pad types into: a press on the pad scrolls the body until it is in sight. */
  typingRef?: React.RefObject<View | null>;
  /** Why the form did not save, shown inside `typingRef`: the body scrolls there when it appears. */
  typingError?: string | null;
  /** The footer holds a number pad of its own, not handed over as `pad`: it never scrolls. */
  footerHoldsPad?: boolean;
  /**
   * Android's Back only steps back to the form this one came from, where everything entered is
   * kept (the read-back of a dose): it never asks.
   */
  backOnlyStepsBack?: boolean;
  /** The form was already worked in before it was shown again (back from the read-back). */
  startsTouched?: boolean;
}> = ({ title, onClose, children, footer, accessory, testID, scrollRef, pad, typingRef, typingError, footerHoldsPad = false, backOnlyStepsBack = false, startsTouched = false }) => {
  const colors = useThemeColors();
  // A touch anywhere on the form counts: a chip chosen, a key of the number pad, a field tapped
  // to type in. (The header's Cancel closes the form at once, so counting it changes nothing.)
  const touched = useRef(startsTouched);
  // Also when this is the same Panel that showed the read-back a moment ago.
  if (startsTouched) touched.current = true;
  const nothingToLose = useRef(false);
  useFormBack(onClose, backOnlyStepsBack ? nothingToLose : touched);
  return (
    <View
      style={[styles.panel, { backgroundColor: colors.background }]}
      testID={testID}
      onTouchStart={() => {
        touched.current = true;
      }}
    >
      <View style={[styles.panelHeader, { borderBottomColor: colors.border }]}>
        <Text
          style={[styles.panelTitle, { color: colors.text }]}
          accessibilityRole="header"
          maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
          testID="anesthesia-panel-title"
        >
          {title}
        </Text>
        {accessory}
        <TouchableOpacity
          onPress={onClose}
          style={[styles.panelClose, { borderColor: colors.borderStrong }]}
          accessibilityRole="button"
          accessibilityLabel="Cancel"
        >
          <X size={24} color={colors.text} />
        </TouchableOpacity>
      </View>
      <KeyboardForm
        scrollRef={scrollRef}
        contentContainerStyle={styles.panelBodyContent}
        pad={pad}
        typingRef={typingRef}
        typingError={typingError}
        footerStays={footerHoldsPad}
        footer={footer}
        footerStyle={[styles.panelFooter, { borderTopColor: colors.border }]}
      >
        {children}
      </KeyboardForm>
    </View>
  );
};

/**
 * The small badge beside the feature's name (chart entry point, admin section). Its word is the
 * anesthesia record's ("In review") unless `label` gives another (the plain "Beta" of a feature
 * that has no word of its own).
 */
export const BetaBadge: React.FC<{ testID?: string; maxFontSizeMultiplier?: number; label?: string }> = ({
  testID,
  maxFontSizeMultiplier,
  label = BETA_BADGE,
}) => {
  const colors = useThemeColors();
  return (
    <Text
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={[styles.betaBadge, { color: colors.text, borderColor: colors.borderStrong, backgroundColor: colors.surfaceTertiary }]}
      accessibilityLabel={said(label)}
      testID={testID ?? 'anesthesia-beta-badge'}
    >
      {said(label)}
    </Text>
  );
};

/**
 * One line of a list: the bullet in its own column, so a long line wraps under its own text
 * and never under the bullet.
 */
export const BulletLine: React.FC<{ children: string; style?: StyleProp<TextStyle> }> = ({ children, style }) => (
  <View style={styles.bulletRow}>
    <Text style={style} accessibilityElementsHidden importantForAccessibility="no">
      {'•'}
    </Text>
    <Text style={[style, styles.bulletText]}>{children}</Text>
  </View>
);

/** A form's own errors and "check this value" notes, as plain text lines. */
export const Notes: React.FC<{ lines: readonly string[]; tone?: 'note' | 'error'; testID?: string }> = ({
  lines,
  tone = 'note',
  testID,
}) => {
  const colors = useThemeColors();
  if (lines.length === 0) return null;
  return (
    <View
      style={[styles.notes, { borderColor: colors.borderStrong, backgroundColor: colors.surfaceSecondary }]}
      accessibilityRole={tone === 'error' ? 'alert' : 'text'}
      testID={testID}
    >
      {lines.map((line) => (
        <Text key={line} style={[styles.noteText, { color: colors.text }]}>
          {line}
        </Text>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  betaBadge: {
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.semibold,
    borderWidth: 1,
    borderRadius: borderRadius.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: 1,
    overflow: 'hidden',
    alignSelf: 'center',
  },
  bulletRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  bulletText: {
    flex: 1,
  },
  banner: {
    paddingHorizontal: spacing.md,
    paddingVertical: 3,
    borderBottomWidth: 1,
  },
  bannerText: {
    fontSize: typography.fontSize.xs,
    lineHeight: Math.round(typography.fontSize.xs * 1.25),
    fontWeight: typography.fontWeight.medium,
    textAlign: 'center',
  },
  bigButton: {
    minHeight: 56,
    paddingVertical: spacing.sm,
  },
  bigButtonCompact: {
    minHeight: 48,
    paddingVertical: spacing.sm,
  },
  sectionLabel: {
    marginTop: spacing.base,
    marginBottom: spacing.sm,
    gap: 2,
  },
  sectionLabelText: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
  sectionHint: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    minHeight: 48,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.md,
    borderWidth: 1.5,
    justifyContent: 'center',
    maxWidth: '100%',
  },
  chipText: {
    fontSize: typography.fontSize.md,
    fontWeight: typography.fontWeight.medium,
  },
  quietChip: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    maxWidth: '100%',
  },
  quietChipText: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.medium,
  },
  pad: {
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  padCompact: {
    marginTop: 0,
    gap: 6,
  },
  padKeyCompact: {
    minHeight: 50,
  },
  padRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  padKey: {
    flex: 1,
    minHeight: 58,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  padKeyText: {
    fontSize: typography.fontSize.xxl,
    fontWeight: typography.fontWeight.semibold,
  },
  timeBox: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: spacing.sm,
    marginTop: spacing.base,
  },
  timeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  timeText: {
    fontSize: typography.fontSize.md,
    fontWeight: typography.fontWeight.medium,
    flexShrink: 1,
  },
  timeSteps: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  panel: {
    flex: 1,
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
  },
  panelTitle: {
    flex: 1,
    fontSize: typography.fontSize.xl,
    fontWeight: typography.fontWeight.bold,
  },
  panelClose: {
    width: 48,
    height: 48,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  panelBodyContent: {
    paddingHorizontal: spacing.base,
    paddingBottom: spacing.xxl,
  },
  panelFooter: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    borderTopWidth: 1,
    gap: spacing.sm,
  },
  notes: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: spacing.xs,
    marginTop: spacing.md,
  },
  noteText: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
  },
});
