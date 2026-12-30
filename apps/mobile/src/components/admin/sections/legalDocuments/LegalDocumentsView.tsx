// apps/mobile/src/components/admin/sections/legalDocuments/LegalDocumentsView.tsx
//
// Admin "Legal Documents" on the phone (admin parity M6d), the web section's list: the
// disclaimer, then each document (staff terms, staff privacy, patient agreement, patient
// privacy) with where it shows and each language's state; Start or Edit opens the draft in a
// full-screen sheet (LegalDocumentEditor). Same routes and rules as the web. On a demo the
// documents can be read, not changed.

import React, { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { LEGAL_DOCUMENT_LABELS, type LegalDocumentKind } from '@firstline/shared/org';
import { DEMO_BLOCKED_MESSAGE } from '@firstline/shared/demo';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { Button } from '../../../ui/Button';
import { EmptyState } from '../../shared/EmptyState';
import { documentGroups, statusBadges, WHERE_SHOWN, type BadgeTone, type LegalDocumentSummary } from '../../../../utils/admin/legalDocuments';
import { useLegalDocumentsViewModel } from '../../../../viewModels/admin/useLegalDocumentsViewModel';
import { LegalDisclaimer, LegalDocumentEditor, type OpenDocument } from './LegalDocumentEditor';

interface Props {
  /** True on a demo server: read, not changed. */
  demo?: boolean;
}

type Group = ReturnType<typeof documentGroups>[number];

export default function LegalDocumentsView({ demo = false }: Props) {
  const colors = useThemeColors();
  const vm = useLegalDocumentsViewModel();
  const [open, setOpen] = useState<OpenDocument | null>(null);
  const reloadList = vm.reload;
  const onChanged = useCallback(() => void reloadList(), [reloadList]);

  const badgeColors = (tone: BadgeTone) =>
    tone === 'success'
      ? { borderColor: colors.success, color: colors.successText }
      : tone === 'warning'
        ? { borderColor: colors.warning, color: colors.warningText }
        : { borderColor: colors.border, color: colors.textSecondary };

  const renderRow = (row: LegalDocumentSummary, kind: LegalDocumentKind, englishPublished: boolean) => (
    <View key={row.language} style={[styles.row, { borderTopColor: colors.border }]} testID={`legal-row-${kind}-${row.language}`}>
      <View style={styles.flex}>
        <Text style={[styles.bodyStrong, { color: colors.text }]}>{row.language}</Text>
        <View style={styles.badges}>
          {statusBadges(row, englishPublished).map(b => {
            const c = badgeColors(b.tone);
            return (
              <Text key={b.label} style={[styles.badge, { borderColor: c.borderColor, color: c.color }]}>
                {b.label}
              </Text>
            );
          })}
        </View>
      </View>
      <Button
        variant="outline"
        size="sm"
        onPress={() => setOpen({ kind, language: row.language })}
        accessibilityLabel={`${row.status === 'not_started' ? 'Start' : 'Edit'} ${LEGAL_DOCUMENT_LABELS[kind]}, ${row.language}`}
        testID={`legal-open-${kind}-${row.language}`}
      >
        {row.status === 'not_started' ? 'Start' : 'Edit'}
      </Button>
    </View>
  );

  const renderGroup = ({ item }: { item: Group }) => (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID={`legal-kind-${item.kind}`}>
      <Text style={[styles.cardTitle, { color: colors.text }]}>{LEGAL_DOCUMENT_LABELS[item.kind]}</Text>
      <Text style={[styles.caption, { color: colors.textSecondary }]}>{WHERE_SHOWN[item.kind]}</Text>
      {item.rows.map(row => renderRow(row, item.kind, item.englishPublished))}
    </View>
  );

  if (vm.loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }
  if (vm.error) {
    return (
      <View style={styles.content}>
        <Text style={[styles.body, { color: colors.text }]} accessibilityRole="alert">
          {vm.error}
        </Text>
        <Button variant="outline" onPress={() => void vm.reload()}>
          Try again
        </Button>
      </View>
    );
  }

  const groups = documentGroups(vm.documents).filter(g => g.rows.length > 0);

  return (
    <View style={styles.content} testID="admin-legal-documents">
      {demo ? (
        <Text style={[styles.caption, { color: colors.textSecondary }]}>
          {`${DEMO_BLOCKED_MESSAGE}: the documents can be read, not changed.`}
        </Text>
      ) : null}
      <LegalDisclaimer />
      <FlashList
        data={groups}
        renderItem={renderGroup}
        keyExtractor={g => g.kind}
        scrollEnabled={false}
        ItemSeparatorComponent={Separator}
        ListEmptyComponent={<EmptyState title="No documents to show." />}
      />
      <LegalDocumentEditor open={open} onClose={() => setOpen(null)} onChanged={onChanged} demo={demo} />
    </View>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  center: { padding: spacing.lg, alignItems: 'center' },
  content: { paddingHorizontal: spacing.base, paddingBottom: spacing.base, gap: spacing.md },
  card: { borderWidth: 1, borderRadius: borderRadius.lg, padding: spacing.md, gap: spacing.xs },
  cardTitle: { ...typeStyles.cardTitle },
  body: { ...typeStyles.body },
  bodyStrong: { ...typeStyles.bodyStrong },
  caption: { ...typeStyles.caption },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: 1, paddingTop: spacing.sm, marginTop: spacing.xs },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 },
  badge: {
    ...typeStyles.caption,
    borderWidth: 1,
    borderRadius: borderRadius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  separator: { height: spacing.md },
});
