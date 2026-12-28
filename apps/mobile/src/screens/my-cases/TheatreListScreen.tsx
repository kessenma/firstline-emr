// Docs: https://docs.firstline.care/clinicians/mobile-app/
// apps/mobile/src/screens/my-cases/TheatreListScreen.tsx
// The Theatre list (plan: Screens; D4, D10, D16, D17): a mission's day, every room, in order.
// Everyone on the mission reads it. Planners (and the anesthesia lead for anesthesia, and admins)
// change the day in a draft that stays on the phone, offline included, and publish it with the
// big button in the bar at the bottom; the draft goes up with the publish, and a conflict the
// server finds is shown before anything is published. On a Pick your own mission without a
// planner, people on a case arrange it live (start, confirm, put me on, ask who can take this).
import React, { useCallback, useId, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import {
  addDays,
  dayLabel,
  draftChangeCount,
  emptyDraft,
  initialsOf,
  minutesOfClock,
  minutesOfDayIn,
  planningMode,
  scopeKeyOf,
  type DraftData,
  type PublishConflict,
} from '@firstline/shared/my-cases';
import type { PatientStackParamList } from '../../navigation/PatientStackNavigator';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useAuth } from '../../contexts/AuthContext';
import { useTabBarVisibility } from '../../contexts/TabBarVisibilityContext';
import { useMyCases } from '../../hooks/useMyCases';
import { useSecureScreen } from '../../hooks/useSecureScreen';
import { borderRadius, spacing, typography } from '../../utils/theme';
import { groupByRoom, itemsWithDraft, plannedStarts, type CaseItem } from '../../utils/myCases/list';
import { allowed, editsDraft, hasPlannerOn, type MissionContext } from '../../utils/myCases/actor';
import {
  acceptAsk,
  addNewCase,
  addPerson,
  cancelCase,
  moveInRoom,
  nextPosition,
  removePerson,
  setCaseField,
} from '../../utils/myCases/draftEdit';
import { generateUUID } from '../../utils/uuid';
import { saveDraftOnPhone, removeDraftOnPhone } from '../../services/myCasesDrafts';
import { draftReminder } from '../../services/myCasesReminder';
import * as api from '../../services/myCasesApi';
import { Banner, CaseCard, Chips, EmptyLine, ScreenHeader, SectionTitle, SmallButton } from '../../components/my-cases/parts';
import { CaseEditModal, type EditPanel } from '../../components/my-cases/CaseEditModal';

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

function conflictText(conflicts: PublishConflict[]): string {
  return conflicts
    .map((c) => `${c.what}${c.changedByName ? ` (${c.changedByName})` : ''}${c.overridable ? '' : ': cannot be published as it is'}`)
    .join('\n');
}

export default function TheatreListScreen() {
  useSecureScreen();
  useHideTabBar();
  const colors = useThemeColors();
  const navigation = useNavigation<StackNavigationProp<PatientStackParamList>>();
  const route = useRoute<RouteProp<PatientStackParamList, 'TheatreList'>>();
  const { user } = useAuth();
  const userId = user?.id ? String(user.id) : '';
  const myName = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'Planner';
  const person = { id: userId, accountType: user?.accountType ?? null, isAdmin: !!user?.isAdmin };
  const data = useMyCases(!!userId);

  const [missionId, setMissionId] = useState<string | null>(route.params?.missionId ?? null);
  const today = data.todayOf(missionId);
  const [day, setDay] = useState<string>(route.params?.day ?? today);
  const [panel, setPanel] = useState<EditPanel | null>(null);
  const [busy, setBusy] = useState(false);

  const scopeKey = scopeKeyOf(missionId);
  const settings = data.settingsOf(missionId);
  const ctx: MissionContext = { scopeKey, settings, roles: data.roles };
  const mode = planningMode(settings, hasPlannerOn(ctx));
  const canEdit = editsDraft(person, ctx);
  const me = ctx.roles.filter((r) => r.scopeKey === scopeKey && r.userId === userId);
  const anesthesiaOnly = !person.isAdmin && !me.some((r) => r.role === 'planner') && me.some((r) => r.role === 'anesthesia_lead');
  const canPublish = mode === 'draft' && allowed('publish', person, ctx).allowed;
  const mission = data.missions.find((m) => m.id === missionId) ?? null;

  const storedDraft = canEdit ? data.draftOf(missionId, day) : null;
  const draft: DraftData | null = storedDraft?.data ?? null;
  const changes = draftChangeCount(draft);

  const liveDay = useMemo(
    () => data.items.filter((i) => (i.missionId ?? null) === missionId && i.plannedOn === day),
    [data.items, missionId, day],
  );
  const shown = useMemo(() => {
    if (!canEdit || !draft) return liveDay;
    return itemsWithDraft(liveDay, draft, {
      now: new Date().toISOString(),
      day,
      today,
      patients: data.patients,
      nameOf: data.nameOf,
      missionId,
    }).filter((i) => i.plannedOn === day);
  }, [canEdit, draft, liveDay, day, today, data.patients, data.nameOf, missionId]);
  const groups = groupByRoom(shown);

  const waiting = useMemo(() => {
    if (!canEdit || missionId === null) return [];
    const withCase = new Set(data.items.filter((i) => !i.cancelledAt).map((i) => i.patientId));
    for (const i of shown) withCase.add(i.patientId);
    return [...data.patients.entries()]
      .filter(([id, p]) => p.status === 'Pre-Op / Cleared' && p.missionId === missionId && !withCase.has(id))
      .map(([id, p]) => ({ id, initials: initialsOf(p.firstName, p.lastName) }));
  }, [canEdit, missionId, data.items, data.patients, shown]);

  const tomorrow = addDays(today, 1);
  const noListTomorrow =
    canEdit &&
    day === tomorrow &&
    shown.length === 0 &&
    minutesOfDayIn(new Date(), settings.timeZone) >= minutesOfClock(settings.reminderTime);
  const alsoEditing =
    storedDraft && storedDraft.editedById && storedDraft.editedById !== userId && storedDraft.editedAt && Date.now() - Date.parse(storedDraft.editedAt) < 15 * 60_000
      ? storedDraft.editedByName
      : null;

  const stamp = () => ({ by: userId, byName: myName, at: new Date().toISOString() });
  const edit = async (fn: (d: DraftData) => DraftData) => {
    try {
      await saveDraftOnPhone({ scopeKey, missionId, day }, fn(draft ?? emptyDraft(new Date().toISOString())), { id: userId, name: myName });
    } catch (error) {
      Alert.alert('Not saved', error instanceof Error ? error.message : 'The draft could not be saved on this phone.');
    }
  };

  const publish = async (sendToChat: boolean, override: string[] = []) => {
    if (!draft) return;
    setBusy(true);
    try {
      const res = await api.publishDays({ missionId, days: [day], drafts: { [day]: draft }, override, sendToChat });
      if (res.kind === 'published') {
        await removeDraftOnPhone({ scopeKey, missionId, day });
        draftReminder.published();
        const told = res.data.told;
        Alert.alert('Published', `The list for ${dayLabel(day)} is published.${told ? ` ${told} ${told === 1 ? 'person was' : 'people were'} told.` : ''}`);
      } else if (res.kind === 'conflict') {
        const canOverride = res.conflicts.every((c) => c.overridable);
        Alert.alert(
          'Changes were published meanwhile',
          `${conflictText(res.conflicts)}\n\nYour draft is kept on this phone.`,
          canOverride
            ? [
                { text: 'Keep editing', style: 'cancel' },
                { text: 'Publish anyway', style: 'destructive', onPress: () => void publish(sendToChat, res.conflicts.map((c) => c.caseId)) },
              ]
            : [{ text: 'Keep editing', style: 'cancel' }],
        );
      } else {
        Alert.alert('Not published', res.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const askPublish = () =>
    Alert.alert(`Publish the list for ${dayLabel(day)}?`, `${changes} ${changes === 1 ? 'change' : 'changes'}. Everyone whose cases changed is told once.`, [
      { text: 'Not yet', style: 'cancel' },
      { text: 'Publish and send to mission chat', onPress: () => void publish(true) },
      { text: 'Publish', style: 'default', onPress: () => void publish(false) },
    ]);

  const askDiscard = () =>
    Alert.alert('Discard the draft?', 'Your unpublished changes for this day go.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () =>
          void removeDraftOnPhone({ scopeKey, missionId, day }).then(() => draftReminder.published()),
      },
    ]);

  const live = async (action: () => Promise<api.MyCasesAnswer<unknown>>, doneWord: string) => {
    setBusy(true);
    try {
      const res = await action();
      Alert.alert(res.ok ? doneWord : 'Not done', res.ok ? 'The list updates when the phone syncs.' : res.error ?? 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  const cardActions = (item: CaseItem, roomItems: CaseItem[], index: number) => {
    const out: React.ReactNode[] = [];
    const started = item.status !== 'planned';
    if (canEdit && !started) {
      if (!item.cancelledAt) {
        out.push(<SmallButton key="up" label="Up" disabled={index === 0} onPress={() => void edit((d) => moveInRoom(d, roomItems, item.id, 'up', stamp()))} />);
        out.push(
          <SmallButton key="down" label="Down" disabled={index === roomItems.length - 1} onPress={() => void edit((d) => moveInRoom(d, roomItems, item.id, 'down', stamp()))} />,
        );
        if (!anesthesiaOnly) out.push(<SmallButton key="details" label="Change" testID={`theatre-change-${item.id}`} onPress={() => setPanel({ kind: 'details', item })} />);
        out.push(<SmallButton key="people" label="People" testID={`theatre-people-${item.id}`} onPress={() => setPanel({ kind: 'people', item })} />);
        if (!anesthesiaOnly) out.push(<SmallButton key="cancel" label="Cancel" tone="stop" onPress={() => setPanel({ kind: 'cancel', item })} />);
      }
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
          <SmallButton
            key={`call-${gap}`}
            label={gap === 'anesthesia' ? 'Ask who can give anesthesia' : 'Ask who can take this'}
            disabled={busy}
            onPress={() => void live(() => api.sendCall(item.id, gap), 'Asked')}
          />,
        );
      }
    }
    return out.length ? <View style={styles.actions}>{out}</View> : null;
  };

  const dayOptions = [
    { value: today, label: 'Today' },
    { value: tomorrow, label: 'Tomorrow' },
  ];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'left', 'right', 'bottom']}>
      <ScreenHeader
        title="Theatre list"
        subtitle={`${mission?.name ?? (missionId ? 'Mission' : 'Organization')} · ${dayLabel(day)}`}
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MyCases'))}
      />
      <ScrollView contentContainerStyle={styles.content} testID="theatre-list">
        {data.missions.length > 1 ? (
          <Chips<string>
            label="Mission"
            options={data.missions.slice(0, 6).map((m) => ({ value: m.id, label: m.name }))}
            value={missionId ?? ''}
            onChange={(m) => setMissionId(m || null)}
          />
        ) : null}
        <View style={styles.dayRow}>
          <SmallButton label="‹" onPress={() => setDay(addDays(day, -1))} testID="theatre-day-back" />
          <Chips<string> label="Day" options={dayOptions} value={day} onChange={setDay} style={styles.dayChips} />
          <SmallButton label="›" onPress={() => setDay(addDays(day, 1))} testID="theatre-day-next" />
        </View>

        {noListTomorrow ? <Banner tone="caution" testID="theatre-no-list">{`Tomorrow (${dayLabel(tomorrow)}) has no published list yet.`}</Banner> : null}
        {canEdit && changes > 0 ? (
          <Banner tone="caution" testID="theatre-draft-banner">
            <Text style={[styles.bannerTitle, { color: colors.text }]}>{`Draft: ${changes} unpublished ${changes === 1 ? 'change' : 'changes'}`}</Text>
            <Text style={[styles.bannerText, { color: colors.text }]}>
              Only planners see these changes until you publish. They are kept on this phone, also offline.
            </Text>
            {alsoEditing ? <Text style={[styles.bannerText, { color: colors.text }]}>{`${alsoEditing} is also editing this day.`}</Text> : null}
          </Banner>
        ) : null}
        {mode === 'draft' && !canEdit ? (
          <Text style={[styles.note, { color: colors.textSecondary }]}>This is the published list. The planner changes it.</Text>
        ) : null}

        {waiting.length ? (
          <View style={styles.group}>
            <SectionTitle>{`Needs a surgeon (${waiting.length})`}</SectionTitle>
            <View style={styles.actions}>
              {waiting.slice(0, 12).map((w) => (
                <SmallButton key={w.id} label={`Plan ${w.initials}`} onPress={() => setPanel({ kind: 'new', patientId: w.id, initials: w.initials })} />
              ))}
            </View>
          </View>
        ) : null}

        {groups.length === 0 ? <EmptyLine>{`No cases on ${dayLabel(day)}.`}</EmptyLine> : null}
        {groups.map((g) => {
          const times = plannedStarts(g.items);
          return (
            <View key={g.room ?? 'none'} style={styles.group}>
              <SectionTitle>{g.room ?? 'No room yet'}</SectionTitle>
              {g.items.map((item, index) => (
                <CaseCard key={item.id} item={item} userId={userId} time={times.get(item.id)} testID={`theatre-card-${item.id}`}>
                  {cardActions(item, g.items, index)}
                </CaseCard>
              ))}
            </View>
          );
        })}
      </ScrollView>

      {canPublish && changes > 0 ? (
        <View style={[styles.bar, { borderTopColor: colors.borderStrong, backgroundColor: colors.surface }]} testID="theatre-publish-bar">
          <SmallButton
            tone="filled"
            label={busy ? 'Publishing…' : `Publish ${day === tomorrow ? "tomorrow's" : day === today ? "today's" : dayLabel(day)} list (${changes})`}
            disabled={busy}
            onPress={askPublish}
            testID="theatre-publish"
          />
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
            if (c.room !== item.room) next = setCaseField(next, item.id, 'room', c.room, stamp());
            if (c.plannedMinutes !== item.plannedMinutes) next = setCaseField(next, item.id, 'plannedMinutes', c.plannedMinutes, stamp());
            if (c.standby !== item.standby) next = setCaseField(next, item.id, 'standby', c.standby, stamp());
            if (c.operation !== item.operation) next = setCaseField(next, item.id, 'operation', c.operation, stamp());
            return next;
          })
        }
        onAddPerson={(item, p) =>
          void edit((d) =>
            addPerson(d, { assignmentId: generateUUID(), caseId: item.id, role: p.role, userId: p.userId, localStaffId: p.localStaffId, name: p.name }, stamp()),
          ).then(() => setPanel(null))
        }
        onRemovePerson={(item, id) => void edit((d) => removePerson(d, id, item.id, stamp())).then(() => setPanel(null))}
        onAccept={(item, id) => void edit((d) => acceptAsk(d, id, item.id, stamp())).then(() => setPanel(null))}
        onCancel={(item, reason) => void edit((d) => cancelCase(d, item.id, reason, stamp()))}
        onNew={(patientId, operation, room, minutes) =>
          void edit((d) =>
            addNewCase(
              d,
              { caseId: generateUUID(), patientId, operation, day, room, listPosition: nextPosition(shown.filter((i) => i.room === room)), plannedMinutes: minutes },
              stamp(),
            ),
          )
        }
      />
    </SafeAreaView>
  );
}

const lh = (n: number) => Math.round(n * 1.25);
const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.md, gap: spacing.md, paddingBottom: 140 },
  group: { gap: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dayChips: { flex: 1, justifyContent: 'center' },
  bannerTitle: { fontSize: typography.fontSize.md, lineHeight: lh(typography.fontSize.md), fontWeight: typography.fontWeight.bold },
  bannerText: { fontSize: typography.fontSize.base, lineHeight: lh(typography.fontSize.base) },
  note: { fontSize: typography.fontSize.base, lineHeight: lh(typography.fontSize.base) },
  bar: { borderTopWidth: 2, padding: spacing.md, gap: spacing.sm, borderTopLeftRadius: borderRadius.lg, borderTopRightRadius: borderRadius.lg },
});
