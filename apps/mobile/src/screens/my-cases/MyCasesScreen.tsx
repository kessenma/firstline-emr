// apps/mobile/src/screens/my-cases/MyCasesScreen.tsx
// My cases (D14; plan: Screens; round 2: next.md §1-§2): the operations the signed-in person is
// on, has asked for, or was taken off, across missions. Month · Week · Day, with Today as a jump
// back and Mission as a quick jump (Q32); the Day view draws the rooms on an hour scale with
// "about" times from the mission's day start, in the person's time display (Q33). Faces on every
// case and "Today with" at the top (Q31). The (i) button explains the order of steps (Q26).
// Reads the synced case list only, so it works offline. Starting and confirming need a
// connection; "I can take it" is queued offline and sent with its time when back online (Q28).
import React, { useCallback, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { STEPS_INFO_TITLE, dayLabel, scopeKeyOf, type AssignmentRole, type CallRow } from '@firstline/shared/my-cases';
import type { PatientStackParamList } from '../../navigation/PatientStackNavigator';
import { useBackToNotifications, type BackNavigation } from '../../hooks/useBackToNotifications';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useAuth } from '../../contexts/AuthContext';
import { useMyCases } from '../../hooks/useMyCases';
import { usePowerSync, usePowerSyncQuery } from '../../hooks/powersync';
import { useSecureScreen } from '../../hooks/useSecureScreen';
import { useTimePrefs } from '../../hooks/useTimePrefs';
import { CaseFactsNote, caseFactsLine } from '../../components/anesthesia-list/CaseFactsLine';
import { RequestsLink } from '../../components/anesthesia-list/RequestsLink';
import { useAnesthesiaListFacts } from '../../hooks/useAnesthesiaListFacts';
import { spacing, typography } from '../../utils/theme';
import {
  applyFilters,
  filterCount,
  groupByDay,
  groupByRoom,
  isMine,
  NO_FILTERS,
  placeOf,
  splitDone,
  type CaseFilters,
  type CaseItem,
  type StatusFilter,
} from '../../utils/myCases/list';
import { ROLE_WORDS } from '../../utils/myCases/rows';
import { allowed, howToGetOn, type MissionContext } from '../../utils/myCases/actor';
import { dayWord, inRangeOf, monthCells, rangeFor, type CalendarView } from '../../utils/myCases/calendar';
import { aboutTimes } from '../../utils/myCases/dayTimes';
import { answeredFaces, caseStack, personKeyOf, roomFaces, teamFaces, todayWith } from '../../utils/myCases/faces';
import { isLive, viewMission } from '../../utils/myCases/list';
import { CALL_ANSWER_OPERATION } from '../../utils/offlineClaims';
import { answerCallOrQueue } from '../../services/offlineClaims';
import * as api from '../../services/myCasesApi';
import { Banner, CaseCard, Chips, EmptyLine, InfoButton, ScreenHeader, SectionTitle, SmallButton } from '../../components/my-cases/parts';
import { CalendarBar } from '../../components/my-cases/CalendarBar';
import { MonthGrid } from '../../components/my-cases/MonthGrid';
import { DayTimeline, type TimelineRoom } from '../../components/my-cases/DayTimeline';
import { FaceRow } from '../../components/my-cases/Faces';
import { StepsInfoSheet } from '../../components/my-cases/StepsInfoSheet';
import { TimeControl } from '../../components/my-cases/TimeControl';
import { bottomTabBarHeight } from '../../utils/tabBarLayout';
import { refusalTitle } from '../../utils/myCases/notOnMission';
import { t } from '@firstline/shared/i18n';
import { shown as shownWord } from '../../i18n/words';

const STATUS_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'planned', label: 'Planned' },
  { value: 'running', label: 'Running' },
  { value: 'done', label: 'Done' },
  { value: 'cancelled', label: 'Cancelled' },
] as const;

const GAP_WORD = { surgeon: 'surgeon', assistant: 'assistant', anesthesia: 'anesthesia' } as const;

/** "the anesthesia place on Hip repair (AB) on Tue 29 Dec": the words a queued answer keeps (a date,
 * not "today", as the notice can come a day later). */
const callWhat = (c: CallRow, item: CaseItem) =>
  `the ${GAP_WORD[c.gap]} place on ${item.operation || 'a case'} (${item.initials})${item.plannedOn ? ` on ${dayLabel(item.plannedOn)}` : ''}`;

const NO_CARDS: CaseItem[] = [];

export default function MyCasesScreen() {
  // Lists show patient initials and operations: no screenshots where the org blocks them.
  useSecureScreen();
  const colors = useThemeColors();
  const navigation = useNavigation<StackNavigationProp<PatientStackParamList>>();
  const route = useRoute<RouteProp<PatientStackParamList, 'MyCases'>>();
  // Opened by a notice: Back pops My cases and returns to Notifications (notification taps D7).
  const fromNotification = !!route.params?.fromNotification;
  const backToNotifications = useBackToNotifications(
    navigation as unknown as BackNavigation,
    fromNotification,
    'PatientDashboard',
  );
  const { user } = useAuth();
  const userId = user?.id ? String(user.id) : '';
  const data = useMyCases(!!userId);
  const { service } = usePowerSync();
  const time = useTimePrefs(userId || null);
  const person = { id: userId, accountType: user?.accountType ?? null, isAdmin: !!user?.isAdmin };

  const [view, setView] = useState<CalendarView>('day');
  // The day picked, or null for the mission's today (it follows once the cases have synced).
  const [pickedDay, setDay] = useState<string | null>(() => route.params?.day ?? null);
  const [filters, setFilters] = useState<CaseFilters>(NO_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [doneOpen, setDoneOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [info, setInfo] = useState(false);

  // Answers waiting in the shared claim queue (sent when back online).
  const queuedQ = usePowerSyncQuery<{ record_id: string }>('SELECT record_id FROM offline_queue WHERE operation = ?', [CALL_ANSWER_OPERATION], { enabled: !!userId });
  const queuedCalls = useMemo(() => new Set((queuedQ.data ?? []).map((r) => r.record_id)), [queuedQ.data]);

  const mine = useMemo(() => data.items.filter((i) => isMine(i, userId)), [data.items, userId]);
  const missionOfView = viewMission(mine, data.missions, data.todayOf);
  const mission = data.missions.find((m) => m.id === missionOfView) ?? null;
  const today = data.todayOf(missionOfView);
  const day = pickedDay ?? today;
  const range = rangeFor(view, day, today, mission);
  const shown = useMemo(() => applyFilters(mine.filter((i) => inRangeOf(i.plannedOn, range)), filters, userId), [mine, range.from, range.to, filters, userId]);
  const { open, done } = splitDone(shown);
  // Anesthesia round 2: what the record says of a running or recovering case, as one read-only
  // line in its card. The cards in view are handed over; the month view has no cards.
  const anesthesiaShown = view === 'month' ? NO_CARDS : shown;
  const anesthesiaFacts = useAnesthesiaListFacts({ shown: anesthesiaShown, mine: true, missionId: null, missionZone: data.settingsOf(missionOfView).timeZone, prefs: time.prefs });

  const rooms = useMemo(() => [...new Set(mine.map((i) => i.room).filter((r): r is string => !!r))].sort(), [mine]);
  const roles = useMemo(() => [...new Set(mine.flatMap((i) => placeOf(i, userId).roles))], [mine, userId]);
  const withToday = useMemo(() => todayWith(data.items, userId, data.todayOf, data.imageOf), [data.items, userId, data.todayOf, data.imageOf]);

  // Open calls the person might fill: on cases of their missions where they aren't on it, and
  // whose place is still empty (a room team can fill it at publish while the call stays open).
  const stillOpen = useCallback((i: CaseItem) => i.openCalls.filter((c) => i.gaps.includes(c.gap) || queuedCalls.has(c.id)), [queuedCalls]);
  const calls = useMemo(() => {
    const myMissions = new Set(data.people.find((p) => p.id === userId)?.missions ?? []);
    return data.items.filter(
      (i) => stillOpen(i).length > 0 && !placeOf(i, userId).roles.length && !i.cancelledAt && (i.missionId === null || myMissions.has(i.missionId) || !!user?.isAdmin),
    );
  }, [data.items, data.people, userId, user?.isAdmin, stillOpen]);

  const missionCtx = (missionId: string | null): MissionContext => ({ scopeKey: scopeKeyOf(missionId), settings: data.settingsOf(missionId), roles: data.roles });

  const run = async (key: string, action: () => Promise<api.MyCasesAnswer<unknown>>, doneWord: string) => {
    setBusy(key);
    try {
      const res = await action();
      Alert.alert(res.ok ? doneWord : refusalTitle(res.error, 'Not done'), res.ok ? 'The list updates when the phone syncs.' : res.error ?? 'Try again.');
    } finally {
      setBusy(null);
    }
  };

  const takeIt = async (c: CallRow, item: CaseItem) => {
    setBusy(`call:${c.id}`);
    try {
      const out = await answerCallOrQueue(service, c.id, callWhat(c, item));
      if (out.kind === 'won') Alert.alert('Answer sent', 'The list updates when the phone syncs.');
      else if (out.kind === 'queued') Alert.alert('Answer queued', "No connection now. It goes out with the time you tapped as soon as you're back online, and you're told if someone else took it first.");
      else if (out.kind === 'lost') Alert.alert('Someone else took it first', out.takenByName ? t('{name} took this place before your answer.', { name: out.takenByName }) : t('Someone took this place before your answer.'));
      else Alert.alert(refusalTitle(out.message, 'Not done'), out.message);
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
      out.push(<SmallButton key="confirm" label="Confirm" disabled={busy !== null} onPress={() => void run(`confirm:${item.id}`, () => api.confirmCase(item.id), 'Case confirmed')} />);
    }
    return out.length ? <View style={styles.actions}>{out}</View> : null;
  };

  // "about" times per day: from every case of that day in each room (not only the person's).
  const timesOf = (d: string, missionId: string | null) => {
    const settings = data.settingsOf(missionId);
    const dayItems = data.items.filter((i) => i.plannedOn === d && (i.missionId ?? null) === (missionId ?? null));
    return aboutTimes(groupByRoom(dayItems).map((g) => g.items), d, { dayStart: settings.dayStart, missionZone: settings.timeZone, prefs: time.prefs });
  };

  const card = (i: CaseItem, times?: Map<string, string>) => (
    <CaseCard
      key={i.id}
      item={i}
      userId={userId}
      imageOf={data.imageOf}
      time={times?.get(i.id)}
      testID={`my-cases-card-${i.id}`}
      onPress={() => navigation.navigate('PatientChart', { patientId: i.patientId })}
    >
      {caseFactsLine(anesthesiaFacts, i.id)}
      {actionsFor(i)}
    </CaseCard>
  );

  const teamOfRoom = (d: string, missionId: string | null, room: string | null, items: CaseItem[]) => {
    const team = room ? teamFaces(data.teamSlotsOf(missionId, d), room, data.imageOf) : [];
    return team.length ? team : roomFaces(items, data.imageOf);
  };

  const renderDays = (items: CaseItem[]) =>
    groupByDay(items).map((g) => {
      const d = g.day;
      const times = d ? timesOf(d, g.items[0]?.missionId ?? null) : undefined;
      return (
        <View key={d ?? 'none'} style={styles.group}>
          <TouchableOpacity
            disabled={!d}
            onPress={() => {
              if (!d) return;
              setView('day');
              setDay(d);
            }}
            accessibilityRole="button"
            accessibilityLabel={d ? t('{day}, open the day', { day: dayWord(d, today) }) : 'No day yet'}
          >
            <Text style={[styles.dayHead, { color: colors.text }]}>{d ? dayWord(d, today) : 'No day yet'}</Text>
          </TouchableOpacity>
          {groupByRoom(g.items).map((r) => (
            <View key={r.room ?? 'none'} style={styles.group}>
              <View style={styles.roomHead}>
                <SectionTitle>{r.room ?? 'No room yet'}</SectionTitle>
                {d ? (
                  <FaceRow
                    people={teamOfRoom(
                      d,
                      r.items[0]?.missionId ?? null,
                      r.room,
                      data.items.filter((x) => x.plannedOn === d && x.room === r.room),
                    )}
                    max={3}
                    size={22}
                    label={r.room ? t('{room} team', { room: r.room }) : t('No room team')}
                  />
                ) : null}
              </View>
              {r.items.map((i) => card(i, times))}
            </View>
          ))}
        </View>
      );
    });

  const renderDay = (items: CaseItem[]) => {
    const missionId = items[0]?.missionId ?? missionOfView;
    const settings = data.settingsOf(missionId);
    const myRooms = new Set(items.map((i) => i.room));
    const dayAll = data.items.filter((i) => i.plannedOn === day && (i.missionId ?? null) === (missionId ?? null) && myRooms.has(i.room));
    const timeline: TimelineRoom[] = groupByRoom(dayAll).map((g) => ({ room: g.room, items: g.items, team: teamOfRoom(day, missionId, g.room, g.items) }));
    const times = timesOf(day, missionId);
    return (
      <View style={styles.group}>
        <TimeControl prefs={time.prefs} onChange={time.change} missionZone={settings.timeZone} fromView={time.fromView} />
        {timeline.length ? (
          <DayTimeline
            day={day}
            rooms={timeline}
            dayStart={settings.dayStart}
            dayEnd={settings.dayEnd}
            missionZone={settings.timeZone}
            prefs={time.prefs}
            imageOf={data.imageOf}
            highlight={(i) => isMine(i, userId)}
            onPressCase={(i) => navigation.navigate('PatientChart', { patientId: i.patientId })}
          />
        ) : null}
        {groupByRoom(items).map((g) => (
          <View key={g.room ?? 'none'} style={styles.group}>
            <SectionTitle>{g.room ?? 'No room yet'}</SectionTitle>
            {g.items.map((i) => card(i, times))}
          </View>
        ))}
      </View>
    );
  };

  const firstCtx = missionCtx(missionOfView);
  const isPlanner = data.roles.some((r) => r.userId === userId && r.role === 'planner');
  const cells = useMemo(
    () =>
      view === 'month'
        ? monthCells(
            day,
            mine.map((i) => ({
              plannedOn: i.plannedOn,
              cancelledAt: i.cancelledAt,
              status: i.status,
              gaps: i.gaps,
              surgeons: i.assignments.filter((a) => isLive(a) && a.role === 'surgeon').map((a) => ({ key: personKeyOf(a), name: a.name, image: data.imageOf(a.userId) })),
            })),
            { mission },
          )
        : [],
    [view, day, mine, mission, data.imageOf],
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'left', 'right']}>
      <ScreenHeader
        title="My cases"
        onBack={
          fromNotification
            ? backToNotifications
            : navigation.canGoBack()
              ? () => navigation.goBack()
              : undefined
        }
        right={
          <View style={styles.headerRight}>
            <InfoButton label={STEPS_INFO_TITLE} onPress={() => setInfo(true)} testID="my-cases-info" />
            <SmallButton label="Theatre list" testID="my-cases-open-theatre" onPress={() => navigation.navigate('TheatreList', { missionId: missionOfView })} />
          </View>
        }
      />
      {/* "handled": the panels (Modal) are React children of this list, so with the default a tap
          in a panel while its keyboard is up only closed the keyboard (iOS). */}
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottomTabBarHeight(0) + 120 }]} keyboardShouldPersistTaps="handled" testID="my-cases-list">
        <RequestsLink missions={data.missions} onOpen={(m) => navigation.navigate('TheatreList', { missionId: m })} />
        {withToday.length ? (
          <View style={styles.todayWith} testID="my-cases-today-with">
            <Text style={[styles.todayWithText, { color: colors.textSecondary }]}>Today with</Text>
            <FaceRow people={withToday} max={5} size={28} label={t('Today with {names}', { names: withToday.map((p) => p.name).join(', ') })} />
          </View>
        ) : null}
        <CalendarBar
          view={view}
          day={day}
          today={today}
          mission={mission}
          testID="my-cases-calendar"
          onChange={(v, d) => {
            setView(v);
            setDay(d);
          }}
        />
        <CaseFactsNote facts={anesthesiaFacts} shown={anesthesiaShown} />
        <View style={styles.filterRow}>
          <TouchableOpacity onPress={() => setShowFilters((s) => !s)} accessibilityRole="button" accessibilityLabel="Filters">
            <Text style={[styles.link, { color: colors.text }]}>{filterCount(filters) ? t('Filters ({count}) {arrow}', { count: filterCount(filters), arrow: showFilters ? '▲' : '▼' }) : t('Filters {arrow}', { arrow: showFilters ? '▲' : '▼' })}</Text>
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
            {calls.map((i) => {
              const answered = answeredFaces(i, data.imageOf);
              return (
                <CaseCard key={`call-${i.id}`} item={i} userId={userId} imageOf={data.imageOf} dayWord={i.plannedOn ? dayWord(i.plannedOn, today) : undefined} testID={`my-cases-call-${i.id}`}>
                  {answered.length ? (
                    <View style={styles.answered}>
                      <Text style={[styles.small, { color: colors.textSecondary }]}>Answered</Text>
                      <FaceRow people={answered} max={4} size={22} label={t('Answered: {names}', { names: answered.map((a) => a.name).join(', ') })} />
                    </View>
                  ) : null}
                  <View style={styles.actions}>
                    {stillOpen(i).map((c) =>
                      queuedCalls.has(c.id) ? (
                        <Text key={c.id} style={[styles.small, { color: colors.text }]} testID={`my-cases-call-queued-${c.id}`}>
                          {t("Your answer ({gap}) is queued: sent when you're back online.", { gap: shownWord(GAP_WORD[c.gap]) })}
                        </Text>
                      ) : (
                        <SmallButton
                          key={c.id}
                          tone="filled"
                          disabled={busy !== null}
                          label={t('I can take it ({gap})', { gap: shownWord(GAP_WORD[c.gap]) })}
                          testID={`my-cases-take-${c.id}`}
                          onPress={() => void takeIt(c, i)}
                        />
                      ),
                    )}
                  </View>
                </CaseCard>
              );
            })}
          </View>
        ) : null}

        {view === 'month' ? (
          <MonthGrid
            cells={cells}
            today={today}
            selected={null}
            testID="my-cases-month"
            onPick={(d) => {
              setView('day');
              setDay(d);
            }}
          />
        ) : data.loading ? null : open.length === 0 && done.length === 0 ? (
          <View style={styles.group}>
            <EmptyLine>{view === 'day' ? (day === today ? t('No cases for you today.') : t('No cases for you on {day}.', { day: dayWord(day, today) })) : 'No cases for you in this view.'}</EmptyLine>
            <Banner tone="info">{howToGetOn(firstCtx, isPlanner)}</Banner>
          </View>
        ) : view === 'day' ? (
          renderDay(open)
        ) : (
          renderDays(open)
        )}

        {view !== 'month' && done.length ? (
          <View style={styles.group}>
            <TouchableOpacity onPress={() => setDoneOpen((o) => !o)} accessibilityRole="button" accessibilityLabel={`Done, ${done.length}`}>
              <SectionTitle>{t('Done ({count}) {arrow}', { count: done.length, arrow: doneOpen ? '▲' : '▼' })}</SectionTitle>
            </TouchableOpacity>
            {doneOpen ? renderDays(done) : null}
          </View>
        ) : null}
      </ScrollView>
      <StepsInfoSheet visible={info} onClose={() => setInfo(false)} />
    </SafeAreaView>
  );
}

const lh = (n: number) => Math.round(n * 1.25);
const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.md, gap: spacing.md },
  group: { gap: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  filterRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  filters: { gap: spacing.sm },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  todayWith: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  todayWithText: { fontSize: typography.fontSize.base, lineHeight: lh(typography.fontSize.base), fontWeight: typography.fontWeight.semibold },
  dayHead: { fontSize: typography.fontSize.lg, lineHeight: lh(typography.fontSize.lg), fontWeight: typography.fontWeight.bold, marginTop: spacing.sm },
  roomHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  answered: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  small: { fontSize: typography.fontSize.sm, lineHeight: lh(typography.fontSize.sm) },
  link: { fontSize: typography.fontSize.base, lineHeight: lh(typography.fontSize.base), fontWeight: typography.fontWeight.semibold, paddingVertical: spacing.xs },
});
