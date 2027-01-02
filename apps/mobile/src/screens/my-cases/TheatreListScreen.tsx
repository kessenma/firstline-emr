// apps/mobile/src/screens/my-cases/TheatreListScreen.tsx
// The Theatre list (plan: Screens; D4, D10, D16, D17; round 2: next.md §1-§4): a mission's days,
// every room, in order, as Month · Week · Day with Mission as a quick jump (Q32). Everyone on the
// mission reads it. Planners (and the anesthesia lead for anesthesia, and admins) change days in
// drafts that stay on the phone, offline included, and publish them from the bar at the bottom.
// Round 2 for planners: faces on cases and room headers, a people sheet (tap a face, then a
// case), room teams with "Same team as yesterday", Suggest a plan and Order this day into the
// draft with reasons and Undo, Select several from the Waiting pool, Move what didn't happen to
// tomorrow, and the scheduling assistant (admins save). The Day view draws rooms on an hour
// scale with "about" times (Q33). On a Pick your own mission without a planner, people on a case
// arrange it live (start, confirm, put me on, ask who can take this).
import React, { useCallback, useId, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import {
  STEPS_INFO_TITLE,
  addDays,
  dayLabel,
  draftChangeCount,
  emptyDraft,
  initialsOf,
  minutesOfClock,
  minutesOfDayIn,
  normaliseOperation,
  planningMode,
  scopeKeyOf,
  type DraftData,
  type PlanTeamSlot,
  type PublishConflict,
  type RoomTeamRole,
} from '@firstline/shared/my-cases';
import type { PatientStackParamList } from '../../navigation/PatientStackNavigator';
import { useBackToNotifications, type BackNavigation } from '../../hooks/useBackToNotifications';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useAuth } from '../../contexts/AuthContext';
import { useTabBarVisibility } from '../../contexts/TabBarVisibilityContext';
import { useMyCases } from '../../hooks/useMyCases';
import { useSecureScreen } from '../../hooks/useSecureScreen';
import { useTimePrefs } from '../../hooks/useTimePrefs';
import { borderRadius, spacing, typography } from '../../utils/theme';
import { groupByDay, groupByRoom, isLive, itemsWithDrafts, type CaseItem } from '../../utils/myCases/list';
import { allowed, editsDraft, hasPlannerOn, type MissionContext } from '../../utils/myCases/actor';
import { acceptAsk, addNewCase, addPerson, cancelCase, moveInRoom, nextPosition, placeInNewRoom, removePerson, setCaseField } from '../../utils/myCases/draftEdit';
import { daysOf, dayWord, inRangeOf, monthCells, rangeFor, type CalendarView } from '../../utils/myCases/calendar';
import { aboutTimes } from '../../utils/myCases/dayTimes';
import { alreadyOn, missionPeople, personKeyOf, roleForPick, roomFaces, sheetPeople, teamFaces, type SheetPerson } from '../../utils/myCases/faces';
import {
  applyPlaceChanges,
  copyEarlierTeams,
  moveUnstartedToTomorrow,
  orderDay,
  putSeveral,
  reasonsOf,
  setTeamSlot,
  skipLine,
  suggestIntoDrafts,
  suggestInputFrom,
  suggestTeams,
  suggestedLine,
  suggestedStill,
  teamFillOf,
  teamRoleRefusal,
  teamsForDay,
  undoSuggestion,
  type WaitingInfo,
} from '../../utils/myCases/plannerTools';
import { ROLE_WORDS } from '../../utils/myCases/rows';
import { generateUUID } from '../../utils/uuid';
import { saveDraftOnPhone, removeDraftOnPhone } from '../../services/myCasesDrafts';
import { draftReminder } from '../../services/myCasesReminder';
import * as api from '../../services/myCasesApi';
import { Banner, BodyText, CaseCard, Chips, EmptyLine, InfoButton, ScreenHeader, SectionTitle, SmallButton } from '../../components/my-cases/parts';
import { CaseEditModal, type EditPanel } from '../../components/my-cases/CaseEditModal';
import { CalendarBar } from '../../components/my-cases/CalendarBar';
import { MonthGrid } from '../../components/my-cases/MonthGrid';
import { DayTimeline, type TimelineRoom } from '../../components/my-cases/DayTimeline';
import { FaceRow } from '../../components/my-cases/Faces';
import { StepsInfoSheet } from '../../components/my-cases/StepsInfoSheet';
import { TimeControl } from '../../components/my-cases/TimeControl';
import { AssistantSheet, PeopleSheet, RoomTeamSheet, type TeamChoice } from '../../components/my-cases/PlannerSheets';
import { useLeadLabels } from '../../hooks/useLeadLabels';
import { CaseFactsNote, caseFactsLine } from '../../components/anesthesia-list/CaseFactsLine';
import { RequestsQueue } from '../../components/anesthesia-list/RequestsQueue';
import { useAnesthesiaListFacts } from '../../hooks/useAnesthesiaListFacts';
import { TheatreListSettingsRow } from '../../components/anesthesia-settings/AnesthesiaSettingsRow';
import { TheatreListDrugsRow } from '../../components/anesthesia-drugs/DrugsRow';
import { refusalTitle } from '../../utils/myCases/notOnMission';
import { t, plural } from '@firstline/shared/i18n';
import { shown, shownInSentence } from '../../i18n/words';

function useHideTabBar(): void {
  const { hideTabBar, showTabBar } = useTabBarVisibility();
  const key = `theatre-list:${useId()}`;
  useFocusEffect(
    useCallback(() => {
      hideTabBar(key);
      return () => showTabBar(key);
    }, [hideTabBar, showTabBar, key]),
  );
}

const caseCount = (n: number): string => plural(n, { one: '# case', other: '# cases' });

function conflictText(conflicts: PublishConflict[]): string {
  return conflicts.map((c) => `${c.what}${c.changedByName ? ` (${c.changedByName})` : ''}${c.overridable ? '' : ': cannot be published as it is'}`).join('\n');
}

interface Suggestion {
  caseIds: Array<{ id: string; day: string }>;
  misses: Record<string, string>;
  explanation?: string;
}

const NO_CARDS: CaseItem[] = [];

export default function TheatreListScreen() {
  useSecureScreen();
  useHideTabBar();
  const colors = useThemeColors();
  const navigation = useNavigation<StackNavigationProp<PatientStackParamList>>();
  const route = useRoute<RouteProp<PatientStackParamList, 'TheatreList'>>();
  // Opened by a notice (a planner's case-list push): Back returns to Notifications (D7).
  const fromNotification = !!route.params?.fromNotification;
  const backToNotifications = useBackToNotifications(
    navigation as unknown as BackNavigation,
    fromNotification,
    'PatientDashboard',
  );
  const { user } = useAuth();
  const userId = user?.id ? String(user.id) : '';
  const myName = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'Planner';
  const person = { id: userId, accountType: user?.accountType ?? null, isAdmin: !!user?.isAdmin };
  const data = useMyCases(!!userId);
  const time = useTimePrefs(userId || null);

  const [missionId, setMissionId] = useState<string | null>(route.params?.missionId ?? null);
  const today = data.todayOf(missionId);
  const [view, setView] = useState<CalendarView>('day');
  // The day picked, or null for the mission's today: the mission's zone comes with the synced
  // settings, so a first render can still have the phone's date (a day off on another zone).
  const [pickedDay, setDay] = useState<string | null>(route.params?.day ?? null);
  const day = pickedDay ?? today;
  const [panel, setPanel] = useState<EditPanel | null>(null);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [picking, setPicking] = useState<SheetPerson | null>(null);
  const [teamRoom, setTeamRoom] = useState<string | null>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [putRoom, setPutRoom] = useState<string>('');
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [facts, setFacts] = useState<api.PlannerFacts | null>(null);

  const scopeKey = scopeKeyOf(missionId);
  const settings = data.settingsOf(missionId);
  const ctx: MissionContext = { scopeKey, settings, roles: data.roles };
  const mode = planningMode(settings, hasPlannerOn(ctx));
  const canEdit = editsDraft(person, ctx);
  const me = ctx.roles.filter((r) => r.scopeKey === scopeKey && r.userId === userId);
  const anesthesiaOnly = !person.isAdmin && !me.some((r) => r.role === 'planner') && me.some((r) => r.role === 'anesthesia_lead');
  const canPublish = mode === 'draft' && allowed('publish', person, ctx).allowed;
  const canPlan = canEdit && !anesthesiaOnly;
  const mission = data.missions.find((m) => m.id === missionId) ?? null;
  const missionDays = useMemo(() => {
    const r = rangeFor('mission', today, today, mission);
    return daysOf(r.from, r.to);
  }, [today, mission]);

  // ── Drafts (one per day, kept on the phone) ──────────────────────────────────────────────
  const storedDrafts = canEdit ? data.draftsOf(missionId) : [];
  const drafts = useMemo(() => new Map(storedDrafts.map((d) => [d.day, d.data])), [storedDrafts]);
  const changes = storedDrafts.reduce((n, d) => n + draftChangeCount(d.data), 0);
  const draftDays = storedDrafts.filter((d) => draftChangeCount(d.data) > 0).map((d) => d.day);
  const dayDraft = drafts.get(day) ?? null;
  const alsoEditing = (() => {
    const d = storedDrafts.find((x) => x.day === day);
    return d && d.editedById && d.editedById !== userId && d.editedAt && Date.now() - Date.parse(d.editedAt) < 15 * 60_000 ? d.editedByName : null;
  })();

  const missionItems = useMemo(() => data.items.filter((i) => (i.missionId ?? null) === missionId), [data.items, missionId]);
  const shownAll = useMemo(() => {
    if (!canEdit || storedDrafts.length === 0) return missionItems;
    return itemsWithDrafts(
      missionItems,
      storedDrafts.map((d) => ({ day: d.day, data: d.data })),
      { now: new Date().toISOString(), today, patients: data.patients, nameOf: data.nameOf, missionId },
    );
  }, [canEdit, storedDrafts, missionItems, today, data.patients, data.nameOf, missionId]);
  const dayShown = useMemo(() => shownAll.filter((i) => i.plannedOn === day), [shownAll, day]);
  const groups = groupByRoom(dayShown);
  // Anesthesia round 2: what the record says of a running or recovering case, as one read-only
  // line in its card. The cards in view are handed over; the month view has no cards.
  const anesthesiaShown = view === 'day' ? dayShown : view === 'month' ? NO_CARDS : shownAll.filter((i) => inRangeOf(i.plannedOn, rangeFor(view, day, today, mission)));
  const anesthesiaFacts = useAnesthesiaListFacts({ shown: anesthesiaShown, mine: false, missionId, missionZone: settings.timeZone, prefs: time.prefs });

  // Room teams after each day's draft (Q37).
  const teamDays = useMemo(() => data.teamDaysOf(missionId), [data, missionId]);
  const teamsOn = useCallback((d: string): PlanTeamSlot[] => teamsForDay(teamDays.get(d) ?? [], drafts.get(d) ?? null), [teamDays, drafts]);
  const dayTeams = teamsOn(day);

  const stamp = () => ({ by: userId, byName: myName, at: new Date().toISOString() });
  const target = (d: string) => ({ scopeKey, missionId, day: d });
  const saveDay = async (d: string, next: DraftData) => {
    try {
      await saveDraftOnPhone(target(d), next, { id: userId, name: myName });
    } catch (error) {
      Alert.alert('Not saved', error instanceof Error ? error.message : 'The draft could not be saved on this phone.');
    }
  };
  const edit = (fn: (d: DraftData) => DraftData, d = day) => saveDay(d, fn(drafts.get(d) ?? emptyDraft(new Date().toISOString())));
  /** Saves every day whose draft a tool changed. */
  const saveMany = async (next: ReadonlyMap<string, DraftData>) => {
    for (const [d, data2] of next) if (drafts.get(d) !== data2) await saveDay(d, data2);
  };

  // ── Waiting pool ──────────────────────────────────────────────────────────────────────────
  const waiting: WaitingInfo[] = useMemo(() => {
    if (!canEdit || missionId === null) return [];
    const withCase = new Set(shownAll.filter((i) => !i.cancelledAt).map((i) => i.patientId));
    const fromServer = new Map((facts?.waiting ?? []).map((w) => [w.id, w]));
    return [...data.patients.entries()]
      .filter(([id, p]) => p.status === 'Pre-Op / Cleared' && p.missionId === missionId && !withCase.has(id))
      .map(([id, p]) => {
        const w = fromServer.get(id);
        return {
          id,
          initials: initialsOf(p.firstName, p.lastName),
          specialties: p.specialties ?? [],
          dob: w?.dob ?? null,
          weightKg: w?.weightKg ?? null,
          plannedOperation: w?.plannedOperation ?? null,
          plannedMinutes: w?.plannedMinutes ?? null,
          priority: w?.priority ?? null,
        };
      });
  }, [canEdit, missionId, shownAll, data.patients, facts]);

  /** Fetches what only the list route gives a planner; keeps the last answer for offline use. */
  const loadFacts = async (): Promise<api.PlannerFacts | null> => {
    if (missionDays.length === 0) return facts;
    const got = await api.getPlannerFacts(missionId, missionDays[0]!, missionDays[missionDays.length - 1]!).catch(() => null);
    if (got) setFacts(got);
    return got ?? facts;
  };

  // ── Planner tools ─────────────────────────────────────────────────────────────────────────
  const suggest = async () => {
    setBusy(true);
    try {
      const f = await loadFacts();
      const byServer = new Map((f?.waiting ?? []).map((w) => [w.id, w]));
      const pool = waiting.map((w) => ({ ...w, ...(byServer.get(w.id) ? { dob: byServer.get(w.id)!.dob ?? null, weightKg: byServer.get(w.id)!.weightKg ?? null, plannedOperation: byServer.get(w.id)!.plannedOperation ?? null, plannedMinutes: byServer.get(w.id)!.plannedMinutes ?? null, priority: byServer.get(w.id)!.priority ?? null } : {}) }));
      const teamsByDay = new Map(missionDays.map((d) => [d, teamsOn(d)]));
      const clinicians = missionPeople(
        data.people.map((p) => ({ id: p.id, name: p.name, image: p.image, specialties: p.specialties, missions: p.missions })),
        missionId,
      );
      const learned = (op: string | null | undefined) => {
        const key = normaliseOperation(op);
        return key ? f?.durations?.operation.find((d) => d.operationKey === key && d.surgeonId === null)?.minutes ?? null : null;
      };
      const input = suggestInputFrom({
        waiting: pool,
        cases: shownAll,
        missionDays,
        today,
        rooms: settings.rooms,
        firstMissionDay: mission?.startDate ?? null,
        settings,
        teams: suggestTeams(teamsByDay, (uid) => data.people.find((p) => p.id === uid)?.specialties ?? []),
        missionSurgeons: clinicians.map((p) => ({ userId: p.id, name: p.name, specialties: p.specialties })),
        learned,
      });
      const out = suggestIntoDrafts(input, drafts, stamp(), generateUUID);
      await saveMany(out.drafts);
      setSuggestion(out.caseIds.length || Object.keys(out.misses).length ? { caseIds: out.caseIds, misses: out.misses, explanation: out.explanation } : null);
      if (out.caseIds.length === 0) Alert.alert('Nothing to suggest', Object.values(out.misses)[0] ?? 'Nobody is waiting.');
      else if (!f) Alert.alert('Suggested offline', 'Ages and clearing plans come from the server; without a connection the age rules were left out. Check the order before you publish.');
    } finally {
      setBusy(false);
    }
  };

  const undo = async () => {
    if (!suggestion) return;
    await saveMany(undoSuggestion(drafts, suggestion.caseIds, stamp()));
    setSuggestion(null);
  };

  const dayOfCase = (caseId: string) => missionItems.find((i) => i.id === caseId)?.plannedOn ?? shownAll.find((i) => i.id === caseId)?.plannedOn ?? day;

  const orderThisDay = async () => {
    const f = await loadFacts();
    const ages = new Map(Object.entries(f?.ages ?? {}));
    const out = orderDay(dayShown, ages, { firstOfMission: !!mission?.startDate && day === mission.startDate, settings, day });
    if (out.noAges) return Alert.alert('Order kept', "No dates of birth in this list (they come from the server for planners), so the age rules can't order it.");
    if (out.changes.length === 0) return Alert.alert('Already in order', "This day follows the mission's rules.");
    await saveMany(applyPlaceChanges(drafts, out.changes, dayOfCase, stamp()));
    Alert.alert(t('{day} ordered', { day: dayLabel(day) }), t('{reasons}\n\nIn the draft until you publish.', { reasons: out.reasons }));
  };

  const moveToTomorrow = async () => {
    const tomorrow = addDays(day, 1);
    const ch = moveUnstartedToTomorrow(shownAll, day, tomorrow);
    const n = ch.filter((c) => c.fields.plannedOn === tomorrow).length;
    if (n === 0) return Alert.alert('Nothing to move', t('Every case of {day} started or was cancelled.', { day: dayLabel(day) }));
    await saveMany(applyPlaceChanges(drafts, ch, dayOfCase, stamp()));
    Alert.alert(plural(n, { one: '# case moved to {day}', other: '# cases moved to {day}' }, { day: dayLabel(tomorrow) }), 'First in each room, in their order. In the draft until you publish.');
  };

  const sameTeamAsYesterday = async () => {
    const byDay = new Map<string, PlanTeamSlot[]>();
    for (const d of new Set([...teamDays.keys(), ...drafts.keys()])) if (d < day) byDay.set(d, teamsOn(d));
    const out = copyEarlierTeams(day, byDay, dayDraft, stamp(), dayTeams);
    if (!out.copiedFrom) return Alert.alert('No earlier team', 'No earlier day of this mission has a room team to copy.');
    if (out.copied > 0) await saveDay(day, out.draft);
    const skips = out.skipped.length ? `\n\n${t('Not copied (one person, one role):')}\n${out.skipped.map(skipLine).join('\n')}` : '';
    Alert.alert(
      out.copied ? 'Teams copied' : 'Nothing copied',
      (out.copied
        ? plural(out.copied, { one: '# place from {day}. In the draft until you publish.', other: '# places from {day}. In the draft until you publish.' }, { day: dayLabel(out.copiedFrom) })
        : plural(out.copied, { one: '# place from {day}.', other: '# places from {day}.' }, { day: dayLabel(out.copiedFrom) })) + skips,
    );
  };

  const putSelected = async () => {
    const pts = waiting.filter((w) => selected.includes(w.id));
    if (pts.length === 0) return;
    const out = putSeveral(drafts, shownAll, pts, day, putRoom || null, stamp(), generateUUID);
    await saveMany(out.drafts);
    setSelected([]);
  };

  const chooseTeam = (room: string, c: TeamChoice) => {
    const slot = c.slot ? { userId: c.slot.userId ?? null, localStaffId: c.slot.localStaffId ?? null, name: c.slot.name } : null;
    // One person, one role of a room's team on a day (S2d): said here, before publish refuses it.
    const refusal = teamRoleRefusal(dayTeams, room, c.role as RoomTeamRole, slot);
    if (refusal) return Alert.alert('One person, one role', `${refusal} Choose someone else, or take them out of the other role first.`);
    void edit((d) => setTeamSlot(d, room, c.role as RoomTeamRole, slot, stamp()));
  };

  const pickOnto = (item: CaseItem) => {
    if (!picking) return;
    if (alreadyOn(picking, item)) {
      Alert.alert(`${picking.name} is already on this case`);
      return;
    }
    const role = roleForPick(picking, item);
    void edit(
      (d) => addPerson(d, { assignmentId: generateUUID(), caseId: item.id, role, userId: picking.userId, localStaffId: picking.localStaffId, name: picking.name }, stamp()),
      item.plannedOn ?? day,
    );
    Alert.alert(t('{name} put on as {role}', { name: picking.name, role: shownInSentence(ROLE_WORDS[role]) }), 'In the draft until you publish.');
    setPicking(null);
  };

  // ── Publish ───────────────────────────────────────────────────────────────────────────────
  const publish = async (sendToChat: boolean, override: string[] = []) => {
    if (draftDays.length === 0) return;
    setBusy(true);
    try {
      const payload = Object.fromEntries(draftDays.map((d) => [d, drafts.get(d)!]));
      const res = await api.publishDays({ missionId, days: draftDays, drafts: payload, override, sendToChat });
      if (res.kind === 'published') {
        for (const d of draftDays) await removeDraftOnPhone(target(d));
        draftReminder.published();
        setSuggestion(null);
        const told = res.data.told;
        Alert.alert(
          'Published',
          (draftDays.length === 1 ? t('The list for {day} is published.', { day: dayLabel(draftDays[0]!) }) : t('{count} days are published.', { count: draftDays.length })) +
            (told ? ' ' + plural(told, { one: '# person was told.', other: '# people were told.' }) : ''),
        );
      } else if (res.kind === 'conflict') {
        const canOverride = res.conflicts.every((c) => c.overridable);
        Alert.alert(
          'Changes were published meanwhile',
          t('{conflicts}\n\nYour draft is kept on this phone.', { conflicts: conflictText(res.conflicts) }),
          canOverride
            ? [
                { text: 'Keep editing', style: 'cancel' },
                { text: 'Publish anyway', style: 'destructive', onPress: () => void publish(sendToChat, res.conflicts.map((c) => c.caseId)) },
              ]
            : [{ text: 'Keep editing', style: 'cancel' }],
        );
      } else {
        Alert.alert(res.code === 'two_roles' ? 'One person, one role' : refusalTitle(res.message, 'Not published'), res.code === 'two_roles' ? `${res.message} Change the room team, then publish again. Your draft is kept on this phone.` : res.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const tomorrow = addDays(today, 1);
  const publishWord =
    settings.itinerary === 'before_arrival'
      ? "Publish the mission's list"
      : draftDays.length === 1
        ? draftDays[0] === tomorrow
          ? "Publish tomorrow's list"
          : draftDays[0] === today
            ? "Publish today's list"
            : `Publish ${dayLabel(draftDays[0]!)}`
        : `Publish ${draftDays.length} days`;

  const askPublish = () =>
    Alert.alert(`${publishWord}?`, plural(changes, { one: '# change. Everyone whose cases changed is told once.', other: '# changes. Everyone whose cases changed is told once.' }), [
      { text: 'Not yet', style: 'cancel' },
      { text: 'Publish and send to mission chat', onPress: () => void publish(true) },
      { text: 'Publish', style: 'default', onPress: () => void publish(false) },
    ]);

  const askDiscard = () =>
    Alert.alert('Discard the draft?', draftDays.length >= 2 ? t('Your unpublished changes on {count} days go.', { count: draftDays.length }) : t('Your unpublished changes go.'), [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () =>
          void (async () => {
            for (const d of draftDays) await removeDraftOnPhone(target(d));
            draftReminder.published();
            setSuggestion(null);
          })(),
      },
    ]);

  const live = async (action: () => Promise<api.MyCasesAnswer<unknown>>, doneWord: string) => {
    setBusy(true);
    try {
      const res = await action();
      Alert.alert(res.ok ? doneWord : refusalTitle(res.error, 'Not done'), res.ok ? 'The list updates when the phone syncs.' : res.error ?? 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  // ── Cards ─────────────────────────────────────────────────────────────────────────────────
  const cardActions = (item: CaseItem, roomItems: CaseItem[], index: number) => {
    const out: React.ReactNode[] = [];
    const started = item.status !== 'planned';
    if (canEdit && !started && !item.cancelledAt) {
      out.push(<SmallButton key="up" label="Up" disabled={index === 0} onPress={() => void edit((d) => moveInRoom(d, roomItems, item.id, 'up', stamp()))} />);
      out.push(<SmallButton key="down" label="Down" disabled={index === roomItems.length - 1} onPress={() => void edit((d) => moveInRoom(d, roomItems, item.id, 'down', stamp()))} />);
      if (!anesthesiaOnly) out.push(<SmallButton key="details" label="Change" testID={`theatre-change-${item.id}`} onPress={() => setPanel({ kind: 'details', item })} />);
      out.push(<SmallButton key="people" label="People" testID={`theatre-people-${item.id}`} onPress={() => setPanel({ kind: 'people', item })} />);
      if (!anesthesiaOnly) out.push(<SmallButton key="cancel" label="Cancel" tone="stop" onPress={() => setPanel({ kind: 'cancel', item })} />);
    }
    if (!item.newInDraft && !item.cancelledAt && !started) {
      if (item.toConfirm && allowed('confirm', person, ctx, item).allowed) {
        out.push(<SmallButton key="confirm" label="Confirm" disabled={busy} onPress={() => void live(() => api.confirmCase(item.id), 'Case confirmed')} />);
      }
      if (item.plannedOn && item.plannedOn <= today && allowed('start', person, ctx, item).allowed) {
        out.push(<SmallButton key="start" label="Start case" tone="filled" disabled={busy} onPress={() => void live(() => api.startCase(item.id), 'Case started')} />);
      }
      const mine = item.assignments.some((a) => a.userId === userId && !a.removedAt);
      const pick = allowed('put_me_on', person, ctx);
      if (!mine && pick.allowed) {
        out.push(
          <SmallButton
            key="pick"
            label={pick.state === 'asked' ? 'Ask to be on it' : 'Put me on'}
            disabled={busy}
            onPress={() => void live(() => api.putMeOn(item.id, 'surgeon'), pick.state === 'asked' ? 'Asked' : 'You are on the case')}
          />,
        );
      }
      for (const gap of item.gaps) {
        if (item.openCalls.some((c) => c.gap === gap)) continue;
        if (!allowed('call', person, ctx, item, { gap }).allowed) continue;
        out.push(
          <SmallButton key={`call-${gap}`} label={gap === 'anesthesia' ? 'Ask who can give anesthesia' : 'Ask who can take this'} disabled={busy} onPress={() => void live(() => api.sendCall(item.id, gap), 'Asked')} />,
        );
      }
    }
    return out.length ? <View style={styles.actions}>{out}</View> : null;
  };

  const roomTeamFaces = (d: string, room: string | null, items: CaseItem[]) => {
    const team = room ? teamFaces(teamsOn(d), room, data.imageOf) : [];
    return team.length ? team : roomFaces(items, data.imageOf);
  };

  const card = (item: CaseItem, roomItems: CaseItem[], index: number, times: Map<string, string> | null, withActions: boolean) => {
    const fill = canEdit ? teamFillOf(item, teamsOn(item.plannedOn ?? day)) : [];
    return (
      <CaseCard
        key={item.id}
        item={item}
        userId={userId}
        imageOf={data.imageOf}
        time={times?.get(item.id)}
        testID={`theatre-card-${item.id}`}
        reasons={canEdit ? reasonsOf(drafts.values(), item.id) : undefined}
        fromTeam={fill.length ? fill.map((f) => `${f.name} (${ROLE_WORDS[f.role].toLowerCase()})`).join(', ') : null}
        highlight={!!picking && item.status === 'planned' && !item.cancelledAt}
        onPress={picking && item.status === 'planned' && !item.cancelledAt ? () => pickOnto(item) : undefined}
      >
        {caseFactsLine(anesthesiaFacts, item.id)}
        {withActions && !picking ? cardActions(item, roomItems, index) : null}
      </CaseCard>
    );
  };

  // ── Views ─────────────────────────────────────────────────────────────────────────────────
  const renderDay = () => {
    const times = aboutTimes(groups.map((g) => g.items), day, { dayStart: settings.dayStart, missionZone: settings.timeZone, prefs: time.prefs });
    const timeline: TimelineRoom[] = groups.map((g) => ({ room: g.room, items: g.items, team: roomTeamFaces(day, g.room, g.items) }));
    // Rooms of the mission without cases still get a header (to set their team).
    const emptyRooms = canPlan ? settings.rooms.filter((r) => !groups.some((g) => g.room === r)) : [];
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
            highlight={picking ? (i) => i.status === 'planned' && !i.cancelledAt : undefined}
            onPressCase={picking ? pickOnto : undefined}
          />
        ) : null}
        {groups.length === 0 ? <EmptyLine>{t('No cases on {day}.', { day: dayLabel(day) })}</EmptyLine> : null}
        {groups.map((g) => (
          <View key={g.room ?? 'none'} style={styles.group}>
            <View style={styles.roomHead}>
              <SectionTitle>{g.room ?? 'No room yet'}</SectionTitle>
              <View style={styles.roomRight}>
                <FaceRow people={roomTeamFaces(day, g.room, g.items)} max={3} size={22} label={g.room ? t('{room} team', { room: g.room }) : t('No room team')} />
                {canEdit && g.room ? <SmallButton label="Team" testID={`theatre-team-${g.room}`} onPress={() => setTeamRoom(g.room)} /> : null}
              </View>
            </View>
            {g.items.map((item, index) => card(item, g.items, index, times, true))}
          </View>
        ))}
        {emptyRooms.map((r) => (
          <View key={`empty-${r}`} style={styles.roomHead}>
            <SectionTitle>{r}</SectionTitle>
            <View style={styles.roomRight}>
              <FaceRow people={roomTeamFaces(day, r, [])} max={3} size={22} label={`${r} team`} />
              <SmallButton label="Team" testID={`theatre-team-${r}`} onPress={() => setTeamRoom(r)} />
            </View>
          </View>
        ))}
      </View>
    );
  };

  const renderDays = () => {
    const range = rangeFor(view, day, today, mission);
    const items = shownAll.filter((i) => inRangeOf(i.plannedOn, range));
    if (items.length === 0) return <EmptyLine>No cases in this view.</EmptyLine>;
    return groupByDay(items).map((g) => (
      <View key={g.day ?? 'none'} style={styles.group}>
        <SmallButton
          label={t('{day} · {count} ›', { day: g.day ? dayWord(g.day, today) : t('No day yet'), count: caseCount(g.items.filter((i) => !i.cancelledAt).length) })}
          onPress={() => {
            if (!g.day) return;
            setView('day');
            setDay(g.day);
          }}
          testID={g.day ? `theatre-week-day-${g.day}` : undefined}
        />
        {groupByRoom(g.items).map((r) => (
          <View key={r.room ?? 'none'} style={styles.group}>
            <View style={styles.roomHead}>
              <SectionTitle>{r.room ?? 'No room yet'}</SectionTitle>
              {g.day ? <FaceRow people={roomTeamFaces(g.day, r.room, r.items)} max={3} size={22} label={r.room ? t('{room} team', { room: r.room }) : t('No room team')} /> : null}
            </View>
            {r.items.map((item, index) => card(item, r.items, index, null, false))}
          </View>
        ))}
      </View>
    ));
  };

  const cells = useMemo(
    () =>
      view === 'month'
        ? monthCells(
            day,
            shownAll.map((i) => ({
              plannedOn: i.plannedOn,
              cancelledAt: i.cancelledAt,
              status: i.status,
              gaps: i.gaps,
              inDraft: i.inDraft || i.newInDraft,
              surgeons: i.assignments.filter((a) => isLive(a) && a.role === 'surgeon').map((a) => ({ key: personKeyOf(a), name: a.name, image: data.imageOf(a.userId) })),
            })),
            { mission, draftDays: new Set(draftDays) },
          )
        : [],
    [view, day, shownAll, mission, draftDays, data.imageOf],
  );

  const noListTomorrow = canEdit && day === tomorrow && dayShown.length === 0 && minutesOfDayIn(new Date(), settings.timeZone) >= minutesOfClock(settings.reminderTime);
  const suggestedNow = suggestion ? suggestedStill(drafts, suggestion.caseIds) : 0;
  const peopleForSheet = useMemo(
    () =>
      sheetPeople(
        dayShown,
        missionPeople(
          data.people.map((p) => ({ id: p.id, name: p.name, image: p.image, specialties: p.specialties, missions: p.missions })),
          missionId,
        ),
        data.localStaffOf(missionId),
      ),
    [dayShown, data, missionId],
  );
  // A lead's label after the name in the People sheet. A label only: no right is read from it.
  const leadOf = useLeadLabels(missionId);
  const teamOfRoom = teamRoom ? Object.fromEntries(dayTeams.filter((s) => s.room === teamRoom).map((s) => [s.role, s])) : {};

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'left', 'right', 'bottom']}>
      <ScreenHeader
        title="Theatre list"
        subtitle={t('{mission} · {day}', { mission: mission?.name ?? (missionId ? t('Mission') : t('Organization')), day: dayLabel(day) })}
        onBack={
          fromNotification
            ? backToNotifications
            : () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MyCases'))
        }
        right={<InfoButton label={STEPS_INFO_TITLE} onPress={() => setInfo(true)} testID="theatre-info" />}
      />
      {/* "handled": the panels (Modal) are React children of this list, so with the default a tap
          in a panel while its keyboard is up only closed the keyboard (iOS). */}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="theatre-list">
        {data.missions.length > 1 ? (
          <Chips<string> label="Mission" options={data.missions.slice(0, 6).map((m) => ({ value: m.id, label: m.name }))} value={missionId ?? ''} onChange={(m) => setMissionId(m || null)} />
        ) : null}
        <CalendarBar
          view={view}
          day={day}
          today={today}
          mission={mission}
          testID="theatre-calendar"
          onChange={(v, d) => {
            setView(v);
            setDay(d);
          }}
        />

        <CaseFactsNote facts={anesthesiaFacts} shown={anesthesiaShown} />
        <TheatreListSettingsRow missionId={missionId} />
        <TheatreListDrugsRow missionId={missionId} />
        {noListTomorrow ? <Banner tone="caution" testID="theatre-no-list">{t('Tomorrow ({day}) has no published list yet.', { day: dayLabel(tomorrow) })}</Banner> : null}
        {canEdit && changes > 0 ? (
          <Banner tone="caution" testID="theatre-draft-banner">
            <Text style={[styles.bannerTitle, { color: colors.text }]}>{draftDays.length >= 2
                  ? plural(changes, { one: 'Draft: # unpublished change on {days} days', other: 'Draft: # unpublished changes on {days} days' }, { days: draftDays.length })
                  : plural(changes, { one: 'Draft: # unpublished change', other: 'Draft: # unpublished changes' })}</Text>
            <Text style={[styles.bannerText, { color: colors.text }]}>Only planners see these changes until you publish. They are kept on this phone, also offline.</Text>
            {alsoEditing ? <Text style={[styles.bannerText, { color: colors.text }]}>{`${alsoEditing} is also editing this day.`}</Text> : null}
          </Banner>
        ) : null}
        {suggestion && suggestedNow > 0 ? (
          <Banner tone="info" testID="theatre-suggested">
            <View style={styles.inline}>
              <Text style={[styles.bannerTitle, { color: colors.text }]}>{suggestedLine(suggestedNow)}</Text>
              <SmallButton label="Undo" onPress={() => void undo()} testID="theatre-suggest-undo" />
            </View>
            {suggestion.explanation ? (
              <Text style={[styles.bannerText, { color: colors.text }]} testID="theatre-suggest-explain">{`This plan: ${suggestion.explanation}`}</Text>
            ) : null}
          </Banner>
        ) : null}
        {mode === 'draft' && !canEdit ? <Text style={[styles.note, { color: colors.textSecondary }]}>This is the published list. The planner changes it.</Text> : null}

        {view === 'day' && canEdit ? (
          <View style={[styles.tools, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="theatre-tools">
            <View style={styles.actions}>
              {canPlan ? <SmallButton label="Suggest a plan" tone="filled" disabled={busy} onPress={() => void suggest()} testID="theatre-suggest" /> : null}
              {canPlan ? <SmallButton label="Order this day" disabled={busy} onPress={() => void orderThisDay()} testID="theatre-order" /> : null}
              <SmallButton label="Same team as yesterday" disabled={busy} onPress={() => void sameTeamAsYesterday()} testID="theatre-same-team" />
              {canPlan && day <= today ? <SmallButton label="Move what didn't happen to tomorrow" disabled={busy} onPress={() => void moveToTomorrow()} testID="theatre-move-tomorrow" /> : null}
              <SmallButton label="People" onPress={() => setPeopleOpen(true)} testID="theatre-people-sheet" />
              <SmallButton label="Scheduling assistant" onPress={() => setAssistantOpen(true)} testID="theatre-assistant" />
            </View>
          </View>
        ) : null}
        {picking ? (
          <Banner tone="info" testID="theatre-picking">
            <View style={styles.inline}>
              <Text style={[styles.bannerText, styles.grow, { color: colors.text }]}>{t('Tap a case to put {name} on it ({role} unless that place is taken).', { name: picking.name, role: shownInSentence(ROLE_WORDS[picking.role]) })}</Text>
              <SmallButton label="Cancel" onPress={() => setPicking(null)} />
            </View>
          </Banner>
        ) : null}

        {view === 'day' && waiting.length && canPlan ? (
          <View style={styles.group} testID="theatre-waiting">
            <SectionTitle>{`Needs a surgeon (${waiting.length})`}</SectionTitle>
            <BodyText muted>Tap to select several, or plan one with its own button.</BodyText>
            <View style={styles.actions}>
              {waiting.slice(0, 16).map((w) => (
                <SmallButton
                  key={w.id}
                  label={`${selected.includes(w.id) ? '✓ ' : ''}${w.initials}`}
                  tone={selected.includes(w.id) ? 'filled' : 'plain'}
                  testID={`theatre-waiting-${w.id}`}
                  onPress={() => setSelected((s) => (s.includes(w.id) ? s.filter((x) => x !== w.id) : [...s, w.id]))}
                />
              ))}
            </View>
            {selected.length ? (
              <View style={[styles.tools, { borderColor: colors.text, backgroundColor: colors.surface }]} testID="theatre-select-several">
                <BodyText bold>{t('{count} selected: put on {day}', { count: selected.length, day: dayLabel(day) })}</BodyText>
                {settings.rooms.length ? (
                  <Chips<string> label="Room" options={[...settings.rooms.map((r) => ({ value: r, label: r })), { value: '', label: 'No room yet' }]} value={putRoom} onChange={setPutRoom} />
                ) : null}
                <View style={styles.actions}>
                  <SmallButton tone="filled" label={putRoom ? t('Put on {day} · {room}', { day: dayLabel(day), room: putRoom }) : t('Put on {day}', { day: dayLabel(day) })} onPress={() => void putSelected()} testID="theatre-put-several" />
                  {selected.length === 1 ? (
                    <SmallButton label="Plan with details" onPress={() => setPanel({ kind: 'new', patientId: selected[0]!, initials: waiting.find((w) => w.id === selected[0])?.initials ?? '?' })} />
                  ) : null}
                  <SmallButton label="Clear" onPress={() => setSelected([])} />
                </View>
              </View>
            ) : null}
            {suggestion
              ? waiting
                  .filter((w) => suggestion.misses[w.id])
                  .slice(0, 6)
                  .map((w) => <BodyText key={`miss-${w.id}`} muted>{`${w.initials}: ${suggestion.misses[w.id]}`}</BodyText>)
              : null}
          </View>
        ) : null}

        <RequestsQueue missionId={missionId} onOpenChart={(patientId) => navigation.navigate('PatientChart', { patientId })} />
        {view === 'month' ? (
          <MonthGrid
            cells={cells}
            today={today}
            testID="theatre-month"
            onPick={(d) => {
              setView('day');
              setDay(d);
            }}
          />
        ) : view === 'day' ? (
          renderDay()
        ) : (
          renderDays()
        )}
      </ScrollView>

      {canPublish && changes > 0 ? (
        <View style={[styles.bar, { borderTopColor: colors.borderStrong, backgroundColor: colors.surface }]} testID="theatre-publish-bar">
          <SmallButton tone="filled" label={busy ? 'Publishing…' : `${publishWord} (${changes})`} disabled={busy} onPress={askPublish} testID="theatre-publish" />
          <SmallButton label="Discard draft" tone="stop" disabled={busy} onPress={askDiscard} />
        </View>
      ) : null}

      <CaseEditModal
        panel={panel}
        rooms={settings.rooms}
        people={data.people}
        localStaff={data.localStaffOf(missionId)}
        anesthesiaOnly={anesthesiaOnly}
        onClose={() => setPanel(null)}
        onDetails={(item, c) =>
          void edit((d) => {
            let next = d;
            if (c.room !== item.room) {
              next = setCaseField(next, item.id, 'room', c.room, stamp());
              next = setCaseField(next, item.id, 'listPosition', placeInNewRoom(shownAll, item.id, item.plannedOn, c.room), stamp());
            }
            if (c.plannedMinutes !== item.plannedMinutes) next = setCaseField(next, item.id, 'plannedMinutes', c.plannedMinutes, stamp());
            if (c.standby !== item.standby) next = setCaseField(next, item.id, 'standby', c.standby, stamp());
            if (c.operation !== item.operation) next = setCaseField(next, item.id, 'operation', c.operation, stamp());
            return next;
          }, dayOfCase(item.id))
        }
        onAddPerson={(item, p) =>
          void edit(
            (d) => addPerson(d, { assignmentId: generateUUID(), caseId: item.id, role: p.role, userId: p.userId, localStaffId: p.localStaffId, name: p.name }, stamp()),
            dayOfCase(item.id),
          ).then(() => setPanel(null))
        }
        onRemovePerson={(item, id) => void edit((d) => removePerson(d, id, item.id, stamp()), dayOfCase(item.id)).then(() => setPanel(null))}
        onAccept={(item, id) => void edit((d) => acceptAsk(d, id, item.id, stamp()), dayOfCase(item.id)).then(() => setPanel(null))}
        onCancel={(item, reason) => void edit((d) => cancelCase(d, item.id, reason, stamp()), dayOfCase(item.id))}
        onNew={(patientId, operation, room, minutes) => {
          setSelected([]);
          void edit((d) =>
            addNewCase(d, { caseId: generateUUID(), patientId, operation, day, room, listPosition: nextPosition(dayShown.filter((i) => i.room === room)), plannedMinutes: minutes }, stamp()),
          );
        }}
      />
      <StepsInfoSheet visible={info} onClose={() => setInfo(false)} />
      <PeopleSheet
        visible={peopleOpen}
        people={peopleForSheet}
        leadOf={leadOf}
        dayWord={dayWord(day, today)}
        onClose={() => setPeopleOpen(false)}
        onPick={(p) => {
          setPeopleOpen(false);
          setPicking(p);
        }}
      />
      <RoomTeamSheet
        visible={!!teamRoom}
        room={teamRoom ?? ''}
        dayWord={dayWord(day, today)}
        team={teamOfRoom}
        people={missionPeople(data.people.map((p) => ({ ...p })), missionId) as typeof data.people}
        localStaff={data.localStaffOf(missionId)}
        anesthesiaOnly={anesthesiaOnly}
        onChoose={(c) => teamRoom && chooseTeam(teamRoom, c)}
        onClose={() => setTeamRoom(null)}
      />
      <AssistantSheet
        visible={assistantOpen}
        settings={settings}
        canEdit={person.isAdmin}
        onClose={() => setAssistantOpen(false)}
        onSave={async (form) => {
          const res = await api.saveCaseSettings({ missionId, ...form });
          if (!res.ok) Alert.alert(refusalTitle(res.error, 'Not saved'), res.error ?? 'Try again.');
          else Alert.alert('Saved', mission?.name ? t('The scheduling assistant follows these for {mission}.', { mission: mission.name }) : t('The scheduling assistant follows these for this mission.'));
          return res.ok;
        }}
      />
    </SafeAreaView>
  );
}

const lh = (n: number) => Math.round(n * 1.25);
const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.md, gap: spacing.md, paddingBottom: 160 },
  group: { gap: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  inline: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, justifyContent: 'space-between' },
  grow: { flex: 1 },
  roomHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  roomRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  tools: { borderWidth: 1, borderRadius: borderRadius.lg, padding: spacing.sm, gap: spacing.xs },
  bannerTitle: { fontSize: typography.fontSize.md, lineHeight: lh(typography.fontSize.md), fontWeight: typography.fontWeight.bold },
  bannerText: { fontSize: typography.fontSize.base, lineHeight: lh(typography.fontSize.base) },
  note: { fontSize: typography.fontSize.base, lineHeight: lh(typography.fontSize.base) },
  bar: { borderTopWidth: 2, padding: spacing.md, gap: spacing.sm, borderTopLeftRadius: borderRadius.lg, borderTopRightRadius: borderRadius.lg },
});
