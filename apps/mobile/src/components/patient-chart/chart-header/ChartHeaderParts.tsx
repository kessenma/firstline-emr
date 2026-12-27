// apps/mobile/src/components/patient-chart/chart-header/ChartHeaderParts.tsx
// Pieces of the patient chart header (design-system Phase 4b): the compact row shown while the
// chart content is scrolled down, and the age/sex and allergy lines of the open header.
// Text is chrome (fixed above the scrolling content), so it is capped at CHROME_MAX_FONT_SCALE.

import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AlertTriangle, ChevronLeft } from 'lucide-react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { Button } from '../../ui/Button';
import { Text } from '../../ui/Text';
import { CHROME_MAX_FONT_SCALE } from '../../../utils/textScale';
import {
  allergyLine,
  allergyMarker,
  type AgeSex,
  type ChartAllergies,
} from '../../../utils/chartHeaderFacts';

interface CompactRowProps {
  name: string;
  ageSex: AgeSex | null;
  allergies: ChartAllergies;
  onBack: () => void;
  /** Opens the header again (the name and the allergy marker both do). */
  onExpand: () => void;
  /** Right-hand slot (the demo mark), as in the open header. */
  endSlot?: React.ReactNode;
}

/** One row: back, name (one line, may be cut), age/sex, allergy marker. */
export const ChartCompactRow: React.FC<CompactRowProps> = ({
  name,
  ageSex,
  allergies,
  onBack,
  onExpand,
  endSlot,
}) => {
  const colors = useThemeColors();
  const marker = allergyMarker(allergies);
  // Without a marker the allergy answer (none known, not recorded) is still read out.
  const spoken = [name, ageSex?.spoken, marker ? null : allergyLine(allergies)]
    .filter(Boolean)
    .join(', ');
  return (
    <View
      style={[styles.row, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}
      testID="chart-header-compact-row"
    >
      <Button
        variant="ghost"
        size="icon"
        icon={<ChevronLeft size={24} color={colors.text} />}
        onPress={onBack}
        accessibilityLabel="Back"
      />
      <Pressable
        style={styles.identity}
        onPress={onExpand}
        accessible
        accessibilityRole="header"
        accessibilityLabel={spoken}
        accessibilityHint="Shows the full patient header"
        accessibilityActions={[{ name: 'activate', label: 'Show the full patient header' }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'activate') onExpand();
        }}
        testID="chart-header-compact-name"
      >
        <Text
          role="bodyStrong"
          numberOfLines={1}
          style={styles.name}
          maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
        >
          {name}
        </Text>
        {ageSex ? (
          <Text
            role="caption"
            color="secondary"
            numberOfLines={1}
            style={styles.ageSex}
            maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
          >
            {ageSex.short}
          </Text>
        ) : null}
      </Pressable>
      {marker ? (
        <Pressable
          onPress={onExpand}
          style={[styles.marker, { borderColor: colors.errorText }]}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={marker.spoken}
          accessibilityHint="Shows the full patient header with the allergy list"
          testID="chart-header-allergy-marker"
        >
          <AlertTriangle size={14} color={colors.errorText} />
          <Text
            role="label"
            // errorText, not error: the plain red is under 4.5:1 on light grounds.
            style={{ color: colors.errorText }}
            numberOfLines={1}
            maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
          >
            {marker.text}
          </Text>
        </Pressable>
      ) : null}
      <View style={styles.endSlot}>{endSlot}</View>
    </View>
  );
};

/** Age and sex beside the record number in the open header. */
export const ChartAgeSexText: React.FC<{ ageSex: AgeSex | null; separated: boolean }> = ({
  ageSex,
  separated,
}) =>
  ageSex ? (
    <Text
      role="caption"
      color="secondary"
      maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
      accessibilityLabel={ageSex.spoken}
      testID="chart-age-sex"
    >
      {separated ? ` · ${ageSex.long}` : ageSex.long}
    </Text>
  ) : null;

/**
 * The open header's allergy line: every active allergy, never cut off (plan Q11); "No known
 * allergies" / "not recorded" in the quiet colour. Nothing while the list is still loading.
 */
export const ChartAllergyBand: React.FC<{ allergies: ChartAllergies }> = ({ allergies }) => {
  const colors = useThemeColors();
  const line = allergyLine(allergies);
  if (!line) return null;
  const alarming = allergies.kind === 'allergies' || allergies.kind === 'unreadable';
  return (
    <View style={styles.band} testID="chart-allergies">
      {alarming ? <AlertTriangle size={16} color={colors.errorText} style={styles.bandIcon} /> : null}
      <Text
        role={alarming ? 'bodyStrong' : 'body'}
        color="secondary"
        style={[styles.bandText, alarming && { color: colors.errorText }]}
        maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
      >
        {line}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 4,
    borderBottomWidth: 1,
    columnGap: 8,
  },
  identity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'baseline',
    columnGap: 6,
    minHeight: 44,
    paddingVertical: 12,
  },
  name: {
    flexShrink: 1,
  },
  ageSex: {
    flexShrink: 0,
  },
  marker: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 4,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 2,
    flexShrink: 0,
  },
  endSlot: {
    minWidth: 0,
    alignItems: 'flex-end',
  },
  band: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    columnGap: 6,
    paddingTop: 8,
    paddingHorizontal: 4,
  },
  bandIcon: {
    marginTop: 2,
  },
  bandText: {
    flex: 1,
  },
});
