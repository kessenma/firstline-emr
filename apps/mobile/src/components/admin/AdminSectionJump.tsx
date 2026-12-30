// apps/mobile/src/components/admin/AdminSectionJump.tsx
//
// The admin dashboard's category headings, its "Jump to a section" row and the sheet that row
// opens (admin parity M7, Kyle's Q2 and Q9). The row is the list's first row and scrolls away
// with it: nothing new is fixed on the screen (D9). The sheet lists every section under its
// category; a tap closes the sheet and opens that section in the list.

import React from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronRight, ListTree, X, type LucideIcon } from 'lucide-react-native';
import { useThemeColors } from '../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../utils/theme';
import { typeStyles } from '../../theme/typography';
import type { AdminSectionGroup, GroupableSection } from '../../utils/adminSections';

/** A category's heading in the list: the web's words, small capitals and a rule. */
export function AdminCategoryHeading({ label, first }: { label: string; first?: boolean }) {
  const colors = useThemeColors();
  return (
    <View style={[styles.heading, first && styles.headingFirst]} testID={`admin-category-${label}`}>
      <Text style={[styles.headingText, { color: colors.textSecondary }]} accessibilityRole="header">
        {label.toUpperCase()}
      </Text>
      <View style={[styles.rule, { backgroundColor: colors.border }]} />
    </View>
  );
}

/** "Jump to a section": the first row of the list. */
export function AdminJumpRow({ onPress }: { onPress: () => void }) {
  const colors = useThemeColors();
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[styles.jumpRow, { backgroundColor: colors.surface, borderColor: colors.border }]}
      accessibilityRole="button"
      accessibilityLabel="Jump to a section"
      accessibilityHint="Lists every section by category"
      testID="admin-jump-row"
    >
      <ListTree size={20} color={colors.text} />
      <Text style={[styles.jumpText, { color: colors.text }]}>Jump to a section</Text>
      <ChevronRight size={20} color={colors.textSecondary} />
    </TouchableOpacity>
  );
}

export interface JumpSection extends GroupableSection {
  icon: LucideIcon;
}

interface SheetProps<S extends JumpSection> {
  visible: boolean;
  groups: AdminSectionGroup<S>[];
  /** The section open in the list now, marked in the sheet. */
  openSection: string | null;
  onPick: (id: string) => void;
  onClose: () => void;
}

export function AdminJumpSheet<S extends JumpSection>(props: SheetProps<S>) {
  return (
    <Modal visible={props.visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={props.onClose}>
      <SafeAreaProvider>
        <SheetBody {...props} />
      </SafeAreaProvider>
    </Modal>
  );
}

function SheetBody<S extends JumpSection>({ groups, openSection, onPick, onClose }: SheetProps<S>) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.sheet, { backgroundColor: colors.background }]} testID="admin-jump-sheet">
      <View style={[styles.sheetHeader, { borderBottomColor: colors.border }]}>
        <Text style={[styles.sheetTitle, { color: colors.text }]} accessibilityRole="header">
          Jump to a section
        </Text>
        <TouchableOpacity
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={8}
          testID="admin-jump-close"
        >
          <X size={24} color={colors.text} />
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={[styles.sheetBody, { paddingBottom: insets.bottom + spacing.xl }]}>
        {groups.map((group, i) => (
          <View key={group.category}>
            <AdminCategoryHeading label={group.label} first={i === 0} />
            {group.sections.map(section => {
              const Icon = section.icon;
              const current = section.id === openSection;
              return (
                <TouchableOpacity
                  key={section.id}
                  onPress={() => onPick(section.id)}
                  style={[
                    styles.pick,
                    { borderColor: current ? colors.borderStrong : colors.border, backgroundColor: colors.surface },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={section.title}
                  accessibilityState={{ selected: current }}
                  testID={`admin-jump-${section.id}`}
                >
                  <Icon size={18} color={colors.text} />
                  <Text style={[styles.pickText, { color: colors.text }]}>{section.title}</Text>
                  {current ? <Text style={[styles.openNote, { color: colors.textSecondary }]}>Open</Text> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  headingFirst: { marginTop: spacing.xs },
  headingText: { ...typeStyles.overline },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  jumpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing.base,
    minHeight: 48,
    marginBottom: spacing.base,
  },
  jumpText: { ...typeStyles.bodyStrong, flex: 1 },
  sheet: { flex: 1 },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.base,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sheetTitle: { ...typeStyles.sectionTitle, flex: 1 },
  sheetBody: { paddingHorizontal: spacing.base, paddingTop: spacing.sm },
  pick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    minHeight: 48,
    marginBottom: spacing.sm,
  },
  pickText: { ...typeStyles.body, flex: 1 },
  openNote: typeStyles.caption,
});
