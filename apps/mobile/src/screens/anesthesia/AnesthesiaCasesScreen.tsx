// apps/mobile/src/screens/anesthesia/AnesthesiaCasesScreen.tsx
// A patient's anesthesia cases, newest first: the ones charted on this phone and the ones sync
// brought from other phones. A case the server refused is listed too, marked "Not on the
// server": it is kept on this phone.
import React from 'react';
import { shown } from '../../i18n/words';
import { recordWord, screenReader } from '../../utils/anesthesia/reader';
import { Turned } from '../../i18n/Turned';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ChevronLeft } from 'lucide-react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import type { PatientStackParamList } from '../../navigation/PatientStackNavigator';
import { Badge } from '../../components/ui/Badge';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useAnesthesiaCases, useAnesthesiaLists, useChartFacts, type ListedCase } from '../../hooks/useAnesthesiaCase';
import { useLimitSettings } from '../../hooks/useAnesthesiaLimits';
import { BigButton } from '../../components/patient-chart/anesthesia/parts';
import { limitChoiceLine } from '../../utils/anesthesia/limitChoice';
import { templateFor, type AnesthesiaLists } from '../../utils/anesthesia/lists';
import { staffingAsStored } from '../../utils/anesthesia/rows';
import { shortCaseListLine } from '../../utils/anesthesia/shortCase';
import { unsentMark } from '../../utils/anesthesia/unsent';
import { borderRadius, spacing, typography } from '../../utils/theme';
import { formatClock, formatDay, staffingLineOfCase } from '@firstline/shared/anesthesia';
import { AnesthesiaScreen, useHideTabBar } from './anesthesiaScreen';
import { useSecureScreen } from '../../hooks/useSecureScreen';

const STATUS_LABELS: Record<string, string> = {
  planned: 'Planned',
  running: 'Running',
  recovery: 'After',
  signed: 'Signed',
};

const CaseRow: React.FC<{ listed: ListedCase; lists: AnesthesiaLists; onOpen: () => void }> = ({ listed, lists, onOpen }) => {
  const colors = useThemeColors();
  const { anesCase, unsent } = listed;
  const facts = useChartFacts(anesCase.patientId);
  const signed = anesCase.status === 'signed';
  const mark = unsent ? unsentMark(unsent.code) : anesCase.receivedAt === null ? shown('Waiting to sync') : null;
  // A short case is listed with its kind; it has no way of staffing, no technique and no template.
  const shortLine = shortCaseListLine(anesCase);
  return (
    <TouchableOpacity
      onPress={onOpen}
      style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}
      accessibilityRole="button"
      accessibilityLabel={`Open case: ${facts.initials}, ${anesCase.operation}`}
    >
      <View style={styles.rowTop}>
        <Text style={[styles.rowTitle, { color: colors.text }]}>{`${facts.initials} · ${anesCase.operation}`}</Text>
        <Badge variant={signed ? 'secondary' : 'outline'}>{recordWord(STATUS_LABELS[anesCase.status] ?? 'Running')}</Badge>
      </View>
      <Text style={[styles.rowText, { color: colors.textSecondary }]}>
        {shortLine
          ? `${formatDay(anesCase.createdAt)} ${formatClock(anesCase.createdAt)}`
          : `${formatDay(anesCase.createdAt)} ${formatClock(anesCase.createdAt)} · ${staffingLineOfCase(staffingAsStored(anesCase), screenReader())}`}
      </Text>
      <Text style={[styles.rowText, { color: colors.textSecondary }]} testID={shortLine ? 'anesthesia-case-short-kind' : undefined}>
        {shortLine ?? `${recordWord(anesCase.technique)} · ${recordWord(templateFor(lists, anesCase.templateKey).name)}`}
      </Text>
      {mark ? (
        <Text style={[styles.mark, { color: colors.text, borderColor: colors.borderStrong }]} testID="anesthesia-case-mark">{mark}</Text>
      ) : null}
    </TouchableOpacity>
  );
};

const CasesBody: React.FC<{ patientId: string | null }> = ({ patientId }) => {
  const navigation = useNavigation<StackNavigationProp<PatientStackParamList>>();
  const colors = useThemeColors();
  const { cases, loading } = useAnesthesiaCases(patientId);
  const lists = useAnesthesiaLists();
  const { table: limitTable } = useLimitSettings();

  return (
    <>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.back}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Turned><ChevronLeft size={28} color={colors.text} /></Turned>
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">Anesthesia cases</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content} testID="anesthesia-cases-list">
        <BigButton
          label={limitChoiceLine(limitTable)}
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
          <CaseRow
            key={c.anesCase.id}
            listed={c}
            lists={lists}
            onOpen={() => navigation.navigate('AnesthesiaCase', { caseId: c.anesCase.id })}
          />
        ))}
      </ScrollView>
    </>
  );
};

export default function AnesthesiaCasesScreen() {
  // The list shows each case's patient initials and operation: no screenshots while it is in
  // view, when the organisation blocks them (utils/patientNameScreens.ts).
  useSecureScreen();
  const navigation = useNavigation<StackNavigationProp<PatientStackParamList>>();
  const route = useRoute<RouteProp<PatientStackParamList, 'AnesthesiaCases'>>();
  const patientId = route.params?.patientId ?? null;
  useHideTabBar();
  return (
    <AnesthesiaScreen onBack={() => navigation.goBack()}>{() => <CasesBody patientId={patientId} />}</AnesthesiaScreen>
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
    lineHeight: Math.round(typography.fontSize.xl * 1.25),
    fontWeight: typography.fontWeight.bold,
  },
  content: {
    padding: spacing.md,
    gap: spacing.md,
    paddingBottom: spacing.huge,
  },
  empty: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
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
    lineHeight: Math.round(typography.fontSize.lg * 1.25),
    fontWeight: typography.fontWeight.semibold,
    flexShrink: 1,
  },
  rowText: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
  },
  mark: {
    alignSelf: 'flex-start',
    marginTop: spacing.xs,
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.semibold,
    borderWidth: 1,
    borderRadius: borderRadius.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: 1,
  },
});
