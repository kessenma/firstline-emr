// Docs: https://docs.firstline.care/clinicians/mobile-app/
// apps/mobile/src/screens/my-cases/MyCasesScreen.tsx
// My cases (D14; plan: Screens): the operations the signed-in person is on, has asked for, or
// was taken off, across missions. Today by default with tomorrow one tap away, a week, the whole
// mission; filters for status, room and role; done cases folded under Done. Reads the synced
// case list only, so it works offline. Starting a case, confirming it and answering a call are
// live actions and need a connection.
import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { addDays, dayLabel, type AssignmentRole } from '@firstline/shared/my-cases';
import type { PatientStackParamList } from '../../navigation/PatientStackNavigator';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useAuth } from '../../contexts/AuthContext';
import { useMyCases } from '../../hooks/useMyCases';
import { useSecureScreen } from '../../hooks/useSecureScreen';
import { spacing, typography } from '../../utils/theme';
import {
  applyFilters,
  filterCount,
  groupByDay,
  groupByRoom,
  inRange,
  isMine,
  NO_FILTERS,
  placeOf,
  splitDone,
  viewRange,
  type CaseFilters,
  type CaseItem,
  type CaseView,
  type StatusFilter,
} from '../../utils/myCases/list';
import { ROLE_WORDS } from '../../utils/myCases/rows';
import { allowed, howToGetOn, type MissionContext } from '../../utils/myCases/actor';
import * as api from '../../services/myCasesApi';
import { Banner, CaseCard, Chips, EmptyLine, ScreenHeader, SectionTitle, SmallButton } from '../../components/my-cases/parts';
import { bottomTabBarHeight } from '../../utils/tabBarLayout';

const VIEWS = [
  { value: 'today', label: 'Today' },
  { value: 'tomorrow', label: 'Tomorrow' },
  { value: 'week', label: 'Week' },
  { value: 'mission', label: 'Mission' },
] as const;

const STATUS_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'planned', label: 'Planned' },
  { value: 'running', label: 'Running' },
  { value: 'done', label: 'Done' },
  { value: 'cancelled', label: 'Cancelled' },
] as const;

export default function MyCasesScreen() {
  // Lists show patient initials and operations: no screenshots where the org blocks them.
  useSecureScreen();
  const colors = useThemeColors();
  const navigation = useNavigation<StackNavigationProp<PatientStackParamList>>();
  const route = useRoute<RouteProp<PatientStackParamList, 'MyCases'>>();
  const { user } = useAuth();
  const userId = user?.id ? String(user.id) : '';
  const data = useMyCases(!!userId);
  const person = { id: userId, accountType: user?.accountType ?? null, isAdmin: !!user?.isAdmin };

  const [view, setView] = useState<CaseView>(() => {
    const d = route.params?.day;
    if (!d) return 'today';
    const today = data.todayOf(null);
    return d === addDays(today, 1) ? 'tomorrow' : d === today ? 'today' : 'week';
  });
  const [filters, setFilters] = useState<CaseFilters>(NO_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [doneOpen, setDoneOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const mine = useMemo(() => data.items.filter((i) => isMine(i, userId)), [data.items, userId]);
  const shown = useMemo(() => {
    const inView = mine.filter((i) => inRange(i.plannedOn, viewRange(view, data.todayOf(i.missionId))));
    return applyFilters(inView, filters, userId);
  }, [mine, view, filters, userId, data]);
  const { open, done } = splitDone(shown);

  const rooms = useMemo(() => [...new Set(mine.map((i) => i.room).filter((r): r is string => !!r))].sort(), [mine]);
  const roles = useMemo(() => [...new Set(mine.flatMap((i) => placeOf(i, userId).roles))], [mine, userId]);

  // Open calls the person might fill: on cases of their missions where they aren't on it.
  const calls = useMemo(() => {
    const myMissions = new Set(data.people.find((p) => p.id === userId)?.missions ?? []);
    return data.items.filter(
      (i) =>
        i.openCalls.length > 0 &&
        !placeOf(i, userId).roles.length &&
        !i.cancelledAt &&
        (i.missionId === null || myMissions.has(i.missionId) || !!user?.isAdmin),
    );
  }, [data.items, data.people, userId, user?.isAdmin]);

  const missionCtx = (missionId: string | null): MissionContext => ({
    scopeKey: missionId ?? 'org',
    settings: data.settingsOf(missionId),
    roles: data.roles,
  });

  const theatreMission = mine.find((i) => i.plannedOn === data.todayOf(i.missionId))?.missionId
    ?? mine[0]?.missionId
    ?? data.missions.find((m) => m.status === 'active')?.id
    ?? data.missions[0]?.id
    ?? null;

  const run = async (key: string, action: () => Promise<api.MyCasesAnswer<unknown>>, done: string) => {
    setBusy(key);
    try {
      const res = await action();
      Alert.alert(res.ok ? done : 'Not done', res.ok ? 'The list updates when the phone syncs.' : res.error ?? 'Try again.');
    } finally {
      setBusy(null);
    }
  };

  const actionsFor = (item: CaseItem) => {
    const ctx = missionCtx(item.missionId);
    const out: React.ReactNode[] = [];
    if (item.status === 'planned' && !item.cancelledAt && item.plannedOn && item.plannedOn <= data.todayOf(item.missionId) && allowed('start', person, ctx, item).allowed) {
      out.push(
        <SmallButton
          key="start"
          tone="filled"
          label="Start case"
          disabled={busy !== null}
          testID={`my-cases-start-${item.id}`}
          onPress={() => void run(`start:${item.id}`, () => api.startCase(item.id), 'Case started')}
        />,
      );
    }
    if (item.toConfirm && allowed('confirm', person, ctx, item).allowed) {
      out.push(
        <SmallButton key="confirm" label="Confirm" disabled={busy !== null} onPress={() => void run(`confirm:${item.id}`, () => api.confirmCase(item.id), 'Case confirmed')} />,
      );
    }
    return out.length ? <View style={styles.actions}>{out}</View> : null;
  };

  const renderItems = (items: CaseItem[]) => {
    const multiDay = view === 'week' || view === 'mission';
    if (multiDay) {
      return groupByDay(items).map((g) => (
        <View key={g.day ?? 'none'} style={styles.group}>
          <SectionTitle>{g.day ? dayLabel(g.day) : 'No day yet'}</SectionTitle>
          {g.items.map((i) => (
            <CaseCard key={i.id} item={i} userId={userId} onPress={() => navigation.navigate('PatientChart', { patientId: i.patientId })}>
              {actionsFor(i)}
            </CaseCard>
          ))}
        </View>
      ));
    }
    return groupByRoom(items).map((g) => (
      <View key={g.room ?? 'none'} style={styles.group}>
        <SectionTitle>{g.room ?? 'No room yet'}</SectionTitle>
        {g.items.map((i) => (
          <CaseCard key={i.id} item={i} userId={userId} testID={`my-cases-card-${i.id}`} onPress={() => navigation.navigate('PatientChart', { patientId: i.patientId })}>
            {actionsFor(i)}
          </CaseCard>
        ))}
      </View>
    ));
  };

  const firstCtx = missionCtx(theatreMission);
  const isPlanner = data.roles.some((r) => r.userId === userId && r.role === 'planner');

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'left', 'right']}>
      <ScreenHeader
        title="My cases"
        onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
        right={
          <SmallButton
            label="Theatre list"
            testID="my-cases-open-theatre"
            onPress={() => navigation.navigate('TheatreList', { missionId: theatreMission })}
          />
        }
      />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottomTabBarHeight(0) + 120 }]} testID="my-cases-list">
        <Chips label="Which days" options={VIEWS} value={view} onChange={setView} />
        <View style={styles.filterRow}>
          <TouchableOpacity onPress={() => setShowFilters((s) => !s)} accessibilityRole="button" accessibilityLabel="Filters">
            <Text style={[styles.link, { color: colors.text }]}>
              {`Filters${filterCount(filters) ? ` (${filterCount(filters)})` : ''} ${showFilters ? '▲' : '▼'}`}
            </Text>
          </TouchableOpacity>
          {filterCount(filters) ? (
            <TouchableOpacity onPress={() => setFilters(NO_FILTERS)} accessibilityRole="button">
              <Text style={[styles.link, { color: colors.textSecondary }]}>Clear</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        {showFilters ? (
          <View style={styles.filters}>
            <Chips<StatusFilter> label="Status" options={STATUS_OPTIONS} value={filters.status} onChange={(status) => setFilters({ ...filters, status })} />
            {rooms.length ? (
              <Chips<string>
                label="Room"
                options={[{ value: '', label: 'Every room' }, ...rooms.map((r) => ({ value: r, label: r }))]}
                value={filters.room ?? ''}
                onChange={(r) => setFilters({ ...filters, room: r || null })}
              />
            ) : null}
            {roles.length > 1 ? (
              <Chips<string>
                label="My role"
                options={[{ value: '', label: 'Any role' }, ...roles.map((r) => ({ value: r, label: ROLE_WORDS[r] }))]}
                value={filters.myRole ?? ''}
                onChange={(r) => setFilters({ ...filters, myRole: (r || null) as AssignmentRole | null })}
              />
            ) : null}
          </View>
        ) : null}

        {calls.length ? (
          <View style={styles.group}>
            <SectionTitle>Can you take this?</SectionTitle>
            {calls.map((i) => (
              <CaseCard key={`call-${i.id}`} item={i} userId={userId} dayWord={i.plannedOn ? dayLabel(i.plannedOn) : undefined}>
                <View style={styles.actions}>
                  {i.openCalls.map((c) => (
                    <SmallButton
                      key={c.id}
                      tone="filled"
                      disabled={busy !== null}
                      label={`I can take it (${c.gap === 'anesthesia' ? 'anesthesia' : c.gap})`}
                      onPress={() => void run(`call:${c.id}`, () => api.answerCall(c.id), 'Answer sent')}
                    />
                  ))}
                </View>
              </CaseCard>
            ))}
          </View>
        ) : null}

        {data.loading ? null : open.length === 0 && done.length === 0 ? (
          <View style={styles.group}>
            <EmptyLine>
              {view === 'today' ? 'No cases for you today.' : view === 'tomorrow' ? 'No cases for you tomorrow.' : 'No cases for you in this view.'}
            </EmptyLine>
            <Banner tone="info">{howToGetOn(firstCtx, isPlanner)}</Banner>
          </View>
        ) : (
          renderItems(open)
        )}

        {done.length ? (
          <View style={styles.group}>
            <TouchableOpacity onPress={() => setDoneOpen((o) => !o)} accessibilityRole="button" accessibilityLabel={`Done, ${done.length}`}>
              <SectionTitle>{`Done (${done.length}) ${doneOpen ? '▲' : '▼'}`}</SectionTitle>
            </TouchableOpacity>
            {doneOpen ? renderItems(done) : null}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.md, gap: spacing.md },
  group: { gap: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  filterRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  filters: { gap: spacing.sm },
  link: { fontSize: typography.fontSize.base, lineHeight: Math.round(typography.fontSize.base * 1.25), fontWeight: typography.fontWeight.semibold, paddingVertical: spacing.xs },
});
