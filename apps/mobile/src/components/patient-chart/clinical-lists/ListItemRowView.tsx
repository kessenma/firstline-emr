// apps/mobile/src/components/patient-chart/clinical-lists/ListItemRowView.tsx
// One row of a clinical list: text, code (read-only), "From old record" and other source
// labels, the detail line, the note, and the row's actions.
import React from 'react';
import { CHART_LIST, shown } from '../../../i18n/words';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ban, Pencil, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react-native';
import {
  KIND_COPY,
  detailLine,
  displayCode,
  isNoKnownAllergies,
  sourceLabel,
  type ListItemRow,
} from '@firstline/shared/clinical';
import { useIsDarkMode, useThemeColors } from '../../../contexts/ThemeContext';
import { spacing, borderRadius, typography } from '../../../utils/theme';
import { canEdit } from './clinicalListsLogic';
import { fontForWeight } from '../../../theme/typography';
import { t } from '@firstline/shared/i18n';

interface Props {
  item: ListItemRow;
  busy: boolean;
  canToggle: boolean;
  onEdit: (item: ListItemRow) => void;
  onToggleActive: (item: ListItemRow) => void;
  onRemove: (item: ListItemRow) => void;
}

export const ListItemRowView: React.FC<Props> = ({
  item,
  busy,
  canToggle,
  onEdit,
  onToggleActive,
  onRemove,
}) => {
  const colors = useThemeColors();
  const isDark = useIsDarkMode();
  // The light theme's error red is 4.1:1 on the cream background; its darker shade passes 4.5:1.
  const removeColor = isDark ? colors.error : colors.errorDark;
  const copy = KIND_COPY[item.kind];
  const nka = isNoKnownAllergies(item);
  const code = displayCode(item);
  const details = detailLine(item);
  const label = sourceLabel(item.source);
  const inactive = item.status === 'inactive';
  // The code's own words, when they add something to what was typed.
  const codeWords =
    code && item.codeDisplay && item.codeDisplay.trim() !== item.text.trim() ? item.codeDisplay : null;

  return (
    <View
      style={[styles.row, { backgroundColor: colors.background, borderColor: colors.border }]}
      testID={`list-item-${item.id}`}
    >
      <View style={styles.titleLine}>
        {nka && <ShieldCheck size={16} color={colors.primary} />}
        <Text
          style={[styles.text, { color: inactive ? colors.textSecondary : colors.text }]}
          accessibilityLabel={inactive ? `${item.text}, ${copy.inactiveTitle.toLowerCase()}` : item.text}
        >
          {item.text}
        </Text>
        {code && (
          <View
            style={[styles.chip, { borderColor: colors.border }]}
            accessible
            accessibilityLabel={item.codeDisplay ? t('Code {code}, {display}', { code, display: item.codeDisplay }) : t('Code {code}', { code })}
          >
            <Text style={[styles.codeText, { color: colors.text }]}>{code}</Text>
          </View>
        )}
        {label && (
          <View style={[styles.chip, styles.sourceChip, { backgroundColor: colors.surfaceTertiary }]}>
            <Text style={[styles.chipText, { color: colors.textSecondary }]}>{label}</Text>
          </View>
        )}
      </View>
      {codeWords && (
        <Text style={[styles.secondary, { color: colors.textSecondary }]}>{codeWords}</Text>
      )}
      {details !== '' && (
        <Text style={[styles.secondary, { color: colors.textSecondary }]}>{details}</Text>
      )}
      {item.note && (
        <Text style={[styles.secondary, { color: colors.textSecondary }]}>{item.note}</Text>
      )}

      <View style={styles.actions}>
        {busy && <ActivityIndicator size="small" color={colors.primary} style={styles.spinner} />}
        {canEdit(item) && (
          <ActionButton
            icon={<Pencil size={14} color={colors.primary} />}
            label="Edit"
            color={colors.primary}
            disabled={busy}
            onPress={() => onEdit(item)}
            accessibilityLabel={`Edit ${item.text}`}
          />
        )}
        {canToggle && (
          <ActionButton
            icon={
              inactive ? (
                <RotateCcw size={14} color={colors.primary} />
              ) : (
                <Ban size={14} color={colors.primary} />
              )
            }
            label={shown(inactive ? copy.markActive : copy.markInactive, CHART_LIST)}
            color={colors.primary}
            disabled={busy}
            onPress={() => onToggleActive(item)}
            accessibilityLabel={t('{action}: {item}', { action: shown(inactive ? copy.markActive : copy.markInactive, CHART_LIST), item: item.text })}
          />
        )}
        <ActionButton
          icon={<Trash2 size={14} color={removeColor} />}
          label="Remove"
          color={removeColor}
          disabled={busy}
          onPress={() => onRemove(item)}
          accessibilityLabel={`Remove ${item.text}`}
        />
      </View>
    </View>
  );
};

const ActionButton: React.FC<{
  icon: React.ReactNode;
  label: string;
  color: string;
  disabled: boolean;
  onPress: () => void;
  accessibilityLabel: string;
}> = ({ icon, label, color, disabled, onPress, accessibilityLabel }) => (
  <TouchableOpacity
    style={[styles.action, disabled && styles.disabled]}
    onPress={onPress}
    disabled={disabled}
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel}
    accessibilityState={{ disabled }}
  >
    {icon}
    <Text style={[styles.actionText, { color }]}>{label}</Text>
  </TouchableOpacity>
);

const styles = StyleSheet.create({
  row: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    gap: 2,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  text: {
    fontSize: typography.fontSize.md,
    fontWeight: typography.fontWeight.semibold,
    flexShrink: 1,
  },
  chip: {
    borderWidth: 1,
    borderRadius: borderRadius.sm,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  sourceChip: {
    borderWidth: 0,
  },
  codeText: {
    fontSize: typography.fontSize.sm,
    ...fontForWeight('mono', 400),
  },
  chipText: {
    fontSize: typography.fontSize.sm,
  },
  secondary: {
    fontSize: typography.fontSize.base,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    marginStart: -spacing.sm,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
    paddingHorizontal: spacing.sm,
  },
  actionText: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.medium,
  },
  disabled: {
    opacity: 0.5,
  },
  spinner: {
    marginHorizontal: spacing.sm,
  },
});
