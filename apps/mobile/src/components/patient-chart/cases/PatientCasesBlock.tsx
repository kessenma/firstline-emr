// apps/mobile/src/components/patient-chart/cases/PatientCasesBlock.tsx
// The patient's cases on the chart (plan: Screens, Patient chart): each planned operation with
// its day and people, and, by the mission's style, **Plan a case**, **Ask to be on this case**
// or **Put me on**. A planner on a mission that plans through drafts plans into the day's draft
// on the phone (works offline); everyone else plans live, which needs a connection.
import React, { useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { addDays, dayLabel, emptyDraft, scopeKeyOf, initialsOf } from '@firstline/shared/my-cases';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { useAuth } from '../../../contexts/AuthContext';
import { useMyCases } from '../../../hooks/useMyCases';
import { spacing, typography } from '../../../utils/theme';
import { sortForDay } from '../../../utils/myCases/list';
import { allowed, type MissionContext } from '../../../utils/myCases/actor';
import { addNewCase, nextPosition } from '../../../utils/myCases/draftEdit';
import { generateUUID } from '../../../utils/uuid';
import { saveDraftOnPhone } from '../../../services/myCasesDrafts';
import * as api from '../../../services/myCasesApi';
import { CaseCard, SmallButton } from '../../my-cases/parts';
import { CaseEditModal, type EditPanel } from '../../my-cases/CaseEditModal';
import { refusalTitle } from '../../../utils/myCases/notOnMission';
import { t } from '@firstline/shared/i18n';

export const PatientCasesBlock: React.FC<{ patientId: string; missionId: string | null }> = ({ patientId, missionId }) => {
  const colors = useThemeColors();
  const { user } = useAuth();
  const userId = user?.id ? String(user.id) : '';
  const myName = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'Planner';
  const person = { id: userId, accountType: user?.accountType ?? null, isAdmin: !!user?.isAdmin };
  const data = useMyCases(!!userId && !!patientId);
  const [panel, setPanel] = useState<EditPanel | null>(null);
  const [busy, setBusy] = useState(false);

  const cases = useMemo(() => sortForDay(data.items.filter((i) => i.patientId === patientId)), [data.items, patientId]);
  const ctx: MissionContext = { scopeKey: scopeKeyOf(missionId), settings: data.settingsOf(missionId), roles: data.roles };
  const plan = allowed('plan_case', person, ctx);
  const today = data.todayOf(missionId);
  const p = data.patients.get(patientId);
  const initials = initialsOf(p?.firstName, p?.lastName);

  const live = async (action: () => Promise<api.MyCasesAnswer<unknown>>, doneWord: string) => {
    setBusy(true);
    try {
      const res = await action();
      Alert.alert(res.ok ? doneWord : refusalTitle(res.error, 'Not done'), res.ok ? 'The case list updates when the phone syncs.' : res.error ?? 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  const onNew = (pid: string, operation: string, room: string | null, minutes: number | null, day?: string) => {
    const plannedOn = day ?? today;
    if (!plan.allowed && plan.code === 'use_draft') {
      const stored = data.draftOf(missionId, plannedOn);
      const base = stored?.data ?? emptyDraft(new Date().toISOString());
      const roomItems = data.items.filter((i) => i.missionId === missionId && i.plannedOn === plannedOn && i.room === room);
      void saveDraftOnPhone(
        { scopeKey: scopeKeyOf(missionId), missionId, day: plannedOn },
        addNewCase(base, { caseId: generateUUID(), patientId: pid, operation, day: plannedOn, room, listPosition: nextPosition(roomItems), plannedMinutes: minutes }, {
          by: userId,
          byName: myName,
          at: new Date().toISOString(),
        }),
        { id: userId, name: myName },
      ).then(
        () => Alert.alert('In the draft', t('The case is in the draft for {day}. Publish it from the Theatre list.', { day: dayLabel(plannedOn) })),
        () => Alert.alert('Not saved', 'The draft could not be saved on this phone.'),
      );
      return;
    }
    void live(
      () => api.planCase({ patientId: pid, missionId, plannedOn, operation, room, plannedMinutes: minutes, myRole: 'surgeon' }),
      plan.allowed && plan.state === 'asked' ? 'Planned: waiting for the planner' : 'Case planned',
    );
  };

  const canPlan = plan.allowed || plan.code === 'use_draft';
  if (!userId) return null;

  return (
    <View style={styles.block} testID="patient-cases-block">
      <View style={styles.headRow}>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">Cases</Text>
        {canPlan ? (
          <SmallButton label="Plan a case" testID="patient-cases-plan" onPress={() => setPanel({ kind: 'new', patientId, initials })} />
        ) : null}
      </View>
      {cases.length === 0 ? (
        <Text style={[styles.note, { color: colors.textSecondary }]}>No operation planned for this patient.</Text>
      ) : null}
      {cases.map((c) => {
        const onIt = c.assignments.some((a) => a.userId === userId && !a.removedAt);
        const pick = allowed('put_me_on', person, { ...ctx, scopeKey: scopeKeyOf(c.missionId), settings: data.settingsOf(c.missionId) });
        return (
          <CaseCard key={c.id} item={c} userId={userId} dayWord={c.plannedOn ? dayLabel(c.plannedOn) : 'No day yet'}>
            {!onIt && pick.allowed && c.status === 'planned' && !c.cancelledAt ? (
              <View style={styles.actions}>
                <SmallButton
                  label={pick.state === 'asked' ? 'Ask to be on this case' : 'Put me on'}
                  disabled={busy}
                  onPress={() => void live(() => api.putMeOn(c.id, 'surgeon'), pick.state === 'asked' ? 'Asked' : 'You are on the case')}
                />
              </View>
            ) : null}
          </CaseCard>
        );
      })}
      <CaseEditModal
        panel={panel}
        rooms={ctx.settings.rooms}
        people={[]}
        localStaff={[]}
        anesthesiaOnly={false}
        dayChoices={[
          { value: today, label: 'Today' },
          { value: addDays(today, 1), label: 'Tomorrow' },
          { value: addDays(today, 2), label: dayLabel(addDays(today, 2)) },
        ]}
        onClose={() => setPanel(null)}
        onDetails={() => undefined}
        onAddPerson={() => undefined}
        onRemovePerson={() => undefined}
        onAccept={() => undefined}
        onCancel={() => undefined}
        onNew={onNew}
      />
    </View>
  );
};

const lh = (n: number) => Math.round(n * 1.25);
const styles = StyleSheet.create({
  block: { gap: spacing.sm, marginTop: spacing.md, paddingHorizontal: spacing.xs },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, flexWrap: 'wrap' },
  title: { fontSize: typography.fontSize.lg, lineHeight: lh(typography.fontSize.lg), fontWeight: typography.fontWeight.semibold },
  note: { fontSize: typography.fontSize.base, lineHeight: lh(typography.fontSize.base) },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
});
