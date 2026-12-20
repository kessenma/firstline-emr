// apps/mobile/src/screens/anesthesia/AnesthesiaCasesScreen.tsx
// This phone's cases (anesthesia prototype, Phase 0): a simple list, newest first. The cases
// live in local-only tables, so the list is what was charted on this phone and nowhere else.
import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ChevronLeft } from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import type { PatientStackParamList } from '../../navigation/PatientStackNavigator';
import { Badge } from '../../components/ui/Badge';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useAnesthesiaCases, useChartFacts } from '../../hooks/useAnesthesiaCase';
import { useLimitSettings } from '../../hooks/useAnesthesiaLimits';
import { BigButton } from '../../components/patient-chart/anesthesia/parts';
import { borderRadius, spacing, typography } from '../../utils/theme';
import { staffingLabel, templateByKey } from '../../utils/anesthesia/catalog';
import { formatClock, formatDay } from '../../utils/anesthesia/clock';
import type { AnesCase } from '../../utils/anesthesia/types';
import { PrototypeScreen, useHideTabBar } from './prototypeScreen';

const CaseRow: React.FC<{ anesCase: AnesCase; onOpen: () => void }> = ({ anesCase, onOpen }) => {
  const colors = useThemeColors();
  const facts = useChartFacts(anesCase.patientId);
  const signed = anesCase.status === 'signed';
  return (
    <TouchableOpacity
      onPress={onOpen}
      style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}
      accessibilityRole="button"
      accessibilityLabel={`Open case: ${facts.initials}, ${anesCase.operation}`}
    >
      <View style={styles.rowTop}>
        <Text style={[styles.rowTitle, { color: colors.text }]}>{`${facts.initials} · ${anesCase.operation}`}</Text>
        <Badge variant={signed ? 'secondary' : 'outline'}>{signed ? 'Signed' : 'Running'}</Badge>
      </View>
      <Text style={[styles.rowText, { color: colors.textSecondary }]}>
        {`${formatDay(anesCase.createdAt)} ${formatClock(anesCase.createdAt)} · ${staffingLabel(anesCase.staffingMode)}`}
      </Text>
      <Text style={[styles.rowText, { color: colors.textSecondary }]}>
        {`${anesCase.technique} · ${templateByKey(anesCase.templateKey)?.name ?? 'No template'}`}
      </Text>
    </TouchableOpacity>
  );
};

export default function AnesthesiaCasesScreen() {
  const navigation = useNavigation<StackNavigationProp<PatientStackParamList>>();
  const colors = useThemeColors();
  useHideTabBar();
  const { cases, loading } = useAnesthesiaCases();
  const { table: limitTable } = useLimitSettings();

  return (
    <PrototypeScreen onBack={() => navigation.goBack()}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.back}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <ChevronLeft size={28} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">Cases on this phone</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content} testID="anesthesia-cases-list">
        <BigButton
          label={`Local anesthetic limits: ${limitTable ? limitTable.name : 'off'}`}
          variant="outline"
          compact
          onPress={() => navigation.navigate('AnesthesiaLimits')}
          testID="anesthesia-open-limits"
        />
        {!loading && cases.length === 0 ? (
          <Text style={[styles.empty, { color: colors.textSecondary }]}>
            No cases yet. Open a patient chart and tap Start a case.
          </Text>
        ) : null}
        {cases.map((c) => (
          <CaseRow key={c.id} anesCase={c} onOpen={() => navigation.navigate('AnesthesiaCase', { caseId: c.id })} />
        ))}
      </ScrollView>
    </PrototypeScreen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
  },
  back: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    fontSize: typography.fontSize.xl,
    fontWeight: typography.fontWeight.bold,
  },
  content: {
    padding: spacing.md,
    gap: spacing.md,
    paddingBottom: spacing.huge,
  },
  empty: {
    fontSize: typography.fontSize.md,
    textAlign: 'center',
    paddingVertical: spacing.xxl,
  },
  row: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: 2,
    minHeight: 64,
  },
  rowTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  rowTitle: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.semibold,
    flexShrink: 1,
  },
  rowText: {
    fontSize: typography.fontSize.base,
  },
});
