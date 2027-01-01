// apps/mobile/src/components/my-cases/parts.tsx
// Small pieces My cases and the Theatre list share: the screen header, choice chips, the case
// card, banners. Greyscale by default; status colours are the conventional ones (green go,
// amber caution, red stop) and always come with words.
import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft, Info, X } from 'lucide-react-native';
import { useThemeColors } from '../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../utils/theme';
import { ROLE_WORDS, STATUS_WORDS } from '../../utils/myCases/rows';
import { peopleLine, placeOf, type CaseItem } from '../../utils/myCases/list';
import { caseStack, type ImageOf } from '../../utils/myCases/faces';
import { FaceStack } from './Faces';
import { t } from '@firstline/shared/i18n';
import { shown } from '../../i18n/words';

const lh = (size: number) => Math.round(size * 1.25);

export const ScreenHeader: React.FC<{ title: string; onBack?: () => void; right?: React.ReactNode; subtitle?: string }> = ({
  title,
  onBack,
  right,
  subtitle,
}) => {
  const colors = useThemeColors();
  return (
    <View style={[styles.header, { borderBottomColor: colors.border, backgroundColor: colors.surface }]}>
      {onBack ? (
        <TouchableOpacity onPress={onBack} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
          <ChevronLeft size={28} color={colors.text} />
        </TouchableOpacity>
      ) : null}
      <View style={styles.headerText}>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header" numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: colors.textSecondary }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
};

export interface ChipOption<T extends string> {
  value: T;
  label: string;
}

/** A row of choices; the chosen one is filled. Scrolls sideways when it doesn't fit. */
export function Chips<T extends string>({
  options,
  value,
  onChange,
  label,
  style,
}: {
  options: readonly ChipOption<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useThemeColors();
  return (
    <View style={[styles.chips, style]} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <TouchableOpacity
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.label}
            style={[
              styles.chip,
              { borderColor: on ? colors.primary : colors.borderStrong, backgroundColor: on ? colors.primary : colors.surface },
            ]}
          >
            <Text style={[styles.chipText, { color: on ? colors.primaryForeground : colors.text }]}>{o.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export const Banner: React.FC<{ tone: 'info' | 'caution' | 'stop'; children: React.ReactNode; testID?: string }> = ({ tone, children, testID }) => {
  const colors = useThemeColors();
  const edge = tone === 'stop' ? colors.destructive : tone === 'caution' ? colors.warning : colors.borderStrong;
  return (
    <View testID={testID} style={[styles.banner, { borderColor: edge, borderLeftColor: edge, backgroundColor: colors.surfaceSecondary }]}>
      {typeof children === 'string' ? <Text style={[styles.bannerText, { color: colors.text }]}>{children}</Text> : children}
    </View>
  );
};

export const Mark: React.FC<{ tone: 'neutral' | 'go' | 'caution' | 'stop'; label: string }> = ({ tone, label }) => {
  const colors = useThemeColors();
  const color =
    tone === 'go' ? colors.successText : tone === 'caution' ? colors.warningText : tone === 'stop' ? colors.errorText : colors.text;
  return <Text style={[styles.mark, { color, borderColor: tone === 'neutral' ? colors.borderStrong : color }]}>{label}</Text>;
};

/** One case on a list. `userId` shows the person's own role, ask or "taken off by". */
export const CaseCard: React.FC<{
  item: CaseItem;
  userId: string;
  /** "about 09:30" (round 2: from the day's start, in the person's time display). */
  time?: string | null;
  onPress?: () => void;
  showDay?: boolean;
  dayWord?: string;
  children?: React.ReactNode;
  testID?: string;
  /** Round 2 (Q31): photos for the face stack; without it the stack shows initials. */
  imageOf?: ImageOf;
  /** Round 2 (Q42): why Suggest a plan put a new case here. */
  reasons?: readonly string[];
  /** Round 2 (Q37): who the room's team adds on Publish ("From the room team: …"). */
  fromTeam?: string | null;
  /** Planners picking a person in the people sheet: the card is the target. */
  highlight?: boolean;
}> = ({ item, userId, time, onPress, children, dayWord, testID, imageOf, reasons, fromTeam, highlight }) => {
  const colors = useThemeColors();
  const place = placeOf(item, userId);
  const cancelled = !!item.cancelledAt;
  const status = cancelled ? 'Cancelled' : STATUS_WORDS[item.status];
  const people = peopleLine(item, ROLE_WORDS);
  const order = item.standby ? 'Standby' : item.listPosition ? `#${item.listPosition}` : null;
  const body = (
    <>
      <View style={styles.cardTop}>
        <Text
          style={[styles.cardTitle, { color: colors.text }, cancelled && styles.struck]}
          numberOfLines={2}
        >{t('{initials} · {operation}', { initials: item.initials, operation: item.operation || t('Operation not named') })}</Text>
        <Mark
          tone={cancelled ? 'stop' : item.status === 'running' ? 'go' : 'neutral'}
          label={status}
        />
      </View>
      <View style={styles.cardMid}>
        <Text style={[styles.cardLine, styles.cardMidText, { color: colors.textSecondary }]}>
          {[dayWord, item.room ?? 'No room yet', order, time ? (time.startsWith('about') ? time : `about ${time}`) : null, item.plannedMinutes ? `${item.plannedMinutes} min` : null]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {cancelled ? null : <FaceStack slots={caseStack(item, imageOf)} testID={testID ? `${testID}-faces` : undefined} />}
      </View>
      {people ? <Text style={[styles.cardLine, { color: colors.textSecondary }]}>{people}</Text> : null}
      {fromTeam ? <Text style={[styles.cardLine, { color: colors.textSecondary }]}>{`From the room team: ${fromTeam}`}</Text> : null}
      {reasons && reasons.length ? (
        <Text style={[styles.cardLine, { color: colors.textSecondary }]} testID={testID ? `${testID}-reasons` : undefined}>{t('Why here: {reasons}', { reasons: reasons.join(' · ') })}</Text>
      ) : null}
      <View style={styles.marks}>
        {place.roles.length ? <Mark tone="neutral" label={t('You: {roles}', { roles: place.roles.map((r) => shown(ROLE_WORDS[r])).join(', ') })} /> : null}
        {place.asked ? <Mark tone="caution" label="You asked to be on it" /> : null}
        {place.takenOffBy ? <Mark tone="caution" label={`Taken off by ${place.takenOffBy}`} /> : null}
        {item.toConfirm ? <Mark tone="caution" label="To confirm" /> : null}
        {item.newInDraft ? <Mark tone="neutral" label="New in draft" /> : item.inDraft ? <Mark tone="neutral" label="Changed in draft" /> : null}
        {item.gaps.map((g) => (
          <Mark key={g} tone="caution" label={g === 'anesthesia' ? 'Needs anesthesia' : g === 'surgeon' ? 'Needs a surgeon' : 'Needs an assistant'} />
        ))}
        {item.openCalls.length ? <Mark tone="neutral" label="Asked who can take it" /> : null}
      </View>
      {cancelled && item.cancelReason ? (
        <Text style={[styles.cardLine, { color: colors.textSecondary }]}>{`Cancelled: ${item.cancelReason}`}</Text>
      ) : null}
      {children}
    </>
  );
  const style = [styles.card, { backgroundColor: colors.surface, borderColor: highlight ? colors.text : colors.border }, highlight && styles.cardHighlight];
  return onPress ? (
    <TouchableOpacity testID={testID} style={style} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${item.initials}, ${item.operation}`}>
      {body}
    </TouchableOpacity>
  ) : (
    <View testID={testID} style={style}>
      {body}
    </View>
  );
};

export const SmallButton: React.FC<{ label: string; onPress: () => void; tone?: 'plain' | 'filled' | 'stop'; disabled?: boolean; testID?: string }> = ({
  label,
  onPress,
  tone = 'plain',
  disabled,
  testID,
}) => {
  const colors = useThemeColors();
  const filled = tone === 'filled';
  const color = disabled ? colors.textTertiary : filled ? colors.primaryForeground : tone === 'stop' ? colors.errorText : colors.text;
  return (
    <TouchableOpacity
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={[
        styles.small,
        {
          borderColor: disabled ? colors.borderDark : filled ? colors.primary : colors.borderStrong,
          backgroundColor: disabled ? colors.surfaceTertiary : filled ? colors.primary : colors.surface,
        },
      ]}
    >
      <Text style={[styles.smallText, { color }]}>{label}</Text>
    </TouchableOpacity>
  );
};

export const SectionTitle: React.FC<{ children: string }> = ({ children }) => {
  const colors = useThemeColors();
  return <Text style={[styles.section, { color: colors.textSecondary }]} accessibilityRole="header">{children}</Text>;
};

export const EmptyLine: React.FC<{ children: string }> = ({ children }) => {
  const colors = useThemeColors();
  return <Text style={[styles.empty, { color: colors.textSecondary }]}>{children}</Text>;
};

/** The round (i) button by a screen's title (Q26): opens the order of steps. */
export const InfoButton: React.FC<{ onPress: () => void; label: string; testID?: string }> = ({ onPress, label, testID }) => {
  const colors = useThemeColors();
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      style={[styles.info, { borderColor: colors.borderStrong, backgroundColor: colors.surface }]}
    >
      <Info size={20} color={colors.text} />
    </TouchableOpacity>
  );
};

/** A full-height panel (React Native Modal: its own window, so its own SafeAreaProvider). */
export const PanelModal: React.FC<{ visible: boolean; title: string; subtitle?: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; testID?: string }> = ({
  visible,
  title,
  subtitle,
  onClose,
  children,
  footer,
  testID,
}) => {
  const colors = useThemeColors();
  const { height: windowHeight } = useWindowDimensions();
  // A page sheet starts below the top of the screen, and KeyboardAvoidingView measures from the
  // sheet: the gap is added back so the footer clears the keyboard.
  const [sheetHeight, setSheetHeight] = useState(0);
  if (!visible) return null;
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaProvider>
        <SafeAreaView
          style={[styles.panel, { backgroundColor: colors.background }]}
          edges={['top', 'bottom', 'left', 'right']}
          testID={testID}
          onLayout={(e) => setSheetHeight(e.nativeEvent.layout.height)}
        >
          <ScreenHeader
            title={title}
            subtitle={subtitle}
            right={
              <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={styles.back} testID={testID ? `${testID}-close` : undefined}>
                <X size={26} color={colors.text} />
              </TouchableOpacity>
            }
          />
          {/* iOS: the footer rides above the keyboard (the number pad has no return key, so Save
              sat behind it), and the focused field is brought into view (the assistant's day
              start and end sat behind the keyboard). Android resizes the window itself. */}
          <KeyboardAvoidingView
            style={styles.panel}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            keyboardVerticalOffset={sheetHeight > 0 ? Math.max(0, windowHeight - sheetHeight) : 0}
          >
            <ScrollView contentContainerStyle={styles.panelContent} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
              {children}
            </ScrollView>
            {footer ? <View style={[styles.panelFooter, { borderTopColor: colors.border, backgroundColor: colors.surface }]}>{footer}</View> : null}
          </KeyboardAvoidingView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
};

/** Body text for panels and banners (whole-point line height). */
export const BodyText: React.FC<{ children: React.ReactNode; muted?: boolean; bold?: boolean; testID?: string }> = ({ children, muted, bold, testID }) => {
  const colors = useThemeColors();
  return (
    <Text testID={testID} style={[styles.body, { color: muted ? colors.textSecondary : colors.text }, bold && styles.bodyBold]}>
      {children}
    </Text>
  );
};

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, borderBottomWidth: 1 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerText: { flex: 1, paddingLeft: spacing.xs },
  title: { fontSize: typography.fontSize.xl, lineHeight: lh(typography.fontSize.xl), fontWeight: typography.fontWeight.bold },
  subtitle: { fontSize: typography.fontSize.sm, lineHeight: lh(typography.fontSize.sm) },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { borderWidth: 1, borderRadius: borderRadius.full ?? 999, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, minHeight: 36, justifyContent: 'center' },
  chipText: { fontSize: typography.fontSize.base, lineHeight: lh(typography.fontSize.base), fontWeight: typography.fontWeight.semibold },
  banner: { borderWidth: 1, borderLeftWidth: 4, borderRadius: borderRadius.md, padding: spacing.md, gap: spacing.xs },
  bannerText: { fontSize: typography.fontSize.base, lineHeight: lh(typography.fontSize.base) },
  mark: {
    fontSize: typography.fontSize.sm,
    lineHeight: lh(typography.fontSize.sm),
    fontWeight: typography.fontWeight.semibold,
    borderWidth: 1,
    borderRadius: borderRadius.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: 1,
    overflow: 'hidden',
  },
  card: { borderWidth: 1, borderRadius: borderRadius.lg, padding: spacing.md, gap: 4 },
  cardHighlight: { borderWidth: 2, borderStyle: 'dashed' },
  cardMid: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  cardMidText: { flex: 1 },
  info: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  panel: { flex: 1 },
  panelContent: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xl * 2 },
  panelFooter: { borderTopWidth: 1, padding: spacing.md, gap: spacing.sm },
  body: { fontSize: typography.fontSize.base, lineHeight: lh(typography.fontSize.base) },
  bodyBold: { fontWeight: typography.fontWeight.semibold },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.sm },
  cardTitle: { flex: 1, fontSize: typography.fontSize.lg, lineHeight: lh(typography.fontSize.lg), fontWeight: typography.fontWeight.semibold },
  struck: { textDecorationLine: 'line-through' },
  cardLine: { fontSize: typography.fontSize.base, lineHeight: lh(typography.fontSize.base) },
  marks: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: 2 },
  small: { borderWidth: 1, borderRadius: borderRadius.md, paddingHorizontal: spacing.md, minHeight: 40, justifyContent: 'center', alignItems: 'center' },
  smallText: { fontSize: typography.fontSize.base, lineHeight: lh(typography.fontSize.base), fontWeight: typography.fontWeight.semibold },
  section: {
    fontSize: typography.fontSize.sm,
    lineHeight: lh(typography.fontSize.sm),
    fontWeight: typography.fontWeight.bold,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: spacing.sm,
  },
  empty: { fontSize: typography.fontSize.md, lineHeight: lh(typography.fontSize.md), textAlign: 'center', paddingVertical: spacing.xl },
});
