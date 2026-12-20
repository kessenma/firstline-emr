// apps/mobile/src/components/patient-chart/anesthesia/parts.tsx
// Small pieces every screen of the anesthesia record shares: the Beta line, large buttons,
// choice chips, the number pad, the time choice ("now" or Earlier…) and the panel frame.
//
// Built for a gloved hand or a phone in a sterile bag (plan F14): targets are at least 48 pt
// high, nothing needs a swipe or a long press, and text wraps instead of clipping at large
// text sizes. Colors come from the theme only; none of them says anything about a value.
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Delete, X } from 'lucide-react-native';
import { Button } from '../../ui/Button';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import type { ButtonVariant } from '../../../utils/buttonColors';
import { BETA_BADGE, BETA_LINE } from '../../../utils/anesthesia/feature';
import { backTimed, formatClock, isoAt } from '@firstline/shared/anesthesia';
import type { PadKey } from '@firstline/shared/anesthesia';

export type Colors = ReturnType<typeof useThemeColors>;

/** The slim line every screen of the record carries while the feature is a beta. */
export const BetaLine: React.FC = () => {
  const colors = useThemeColors();
  return (
    <View
      style={[styles.banner, { backgroundColor: colors.surfaceTertiary, borderBottomColor: colors.borderDark }]}
      accessibilityRole="text"
      testID="anesthesia-beta-line"
    >
      <Text style={[styles.bannerText, { color: colors.text }]}>{BETA_LINE}</Text>
    </View>
  );
};

/** The shared Button, sized for theatre: tall, wrapping, larger label. */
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
}> = ({ label, onPress, variant = 'default', disabled, style, testID, compact, labelStyle }) => (
  <Button
    variant={variant}
    onPress={onPress}
    disabled={disabled}
    style={[compact ? styles.bigButtonCompact : styles.bigButton, style]}
    textStyle={StyleSheet.flatten([compact ? styles.bigButtonCompactText : styles.bigButtonText, labelStyle])}
    // Button spreads the rest onto its TouchableOpacity.
    {...({ accessibilityRole: 'button', accessibilityLabel: label, testID } as object)}
  >
    {label}
  </Button>
);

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
        <View key={row.join('')} style={styles.padRow}>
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

/** A full-height form inside the case screen: title, close, scrolling body, fixed footer. */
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
}> = ({ title, onClose, children, footer, accessory, testID, scrollRef }) => {
  const colors = useThemeColors();
  return (
    <View style={[styles.panel, { backgroundColor: colors.background }]} testID={testID}>
      <View style={[styles.panelHeader, { borderBottomColor: colors.border }]}>
        <Text style={[styles.panelTitle, { color: colors.text }]} accessibilityRole="header">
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
      <ScrollView
        ref={scrollRef}
        style={styles.panelBody}
        contentContainerStyle={styles.panelBodyContent}
        keyboardShouldPersistTaps="handled"
        // Keeps a focused text field above the keyboard (drug name, strength, note), and lets a
        // drag put the keyboard away.
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
      >
        {children}
      </ScrollView>
      {footer ? <View style={[styles.panelFooter, { borderTopColor: colors.border }]}>{footer}</View> : null}
    </View>
  );
};

/** The small "Beta" badge beside the feature's name (chart entry point, admin section). */
export const BetaBadge: React.FC<{ testID?: string }> = ({ testID }) => {
  const colors = useThemeColors();
  return (
    <Text
      style={[styles.betaBadge, { color: colors.text, borderColor: colors.borderStrong, backgroundColor: colors.surfaceTertiary }]}
      accessibilityLabel={BETA_BADGE}
      testID={testID ?? 'anesthesia-beta-badge'}
    >
      {BETA_BADGE}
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
    height: undefined,
    minHeight: 56,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.base,
  },
  bigButtonText: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.semibold,
    textAlign: 'center',
    flexShrink: 1,
  },
  bigButtonCompact: {
    height: undefined,
    minHeight: 48,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  bigButtonCompactText: {
    fontSize: typography.fontSize.md,
    fontWeight: typography.fontWeight.medium,
    textAlign: 'center',
    flexShrink: 1,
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
  panelBody: {
    flex: 1,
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
