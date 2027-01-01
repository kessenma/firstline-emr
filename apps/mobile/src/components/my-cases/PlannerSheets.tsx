// apps/mobile/src/components/my-cases/PlannerSheets.tsx
// The planner's panels on the Theatre list (round 2):
//   PeopleSheet     the mission's people with their faces, role and case count for the day shown
//                   (greyed when they have none); tap a face, then a case, to put them on it (Q31)
//   RoomTeamSheet   a room's surgeon, anesthesia and assistant for the day, into the draft (Q37)
//   AssistantSheet  the scheduling assistant: which rules Suggest a plan and Order this day follow
//                   and how much, people from room teams or by load, spread or fill, the plan from
//                   clearing, the day's start and end. Planners read it; admins save (Q35, Q36, Q40)
import React, { useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import {
  ASSISTANT_RULES,
  ASSISTANT_RULE_WEIGHT,
  PACKING_MODES,
  PEOPLE_MODES,
  type AssistantRuleId,
  type CaseSettings,
  type LocalStaffRow,
  type PlanTeamSlot,
  type RoomTeamRole,
} from '@firstline/shared/my-cases';
import { useThemeColors } from '../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../utils/theme';
import { ROLE_WORDS } from '../../utils/myCases/rows';
import { faceSrc, type SheetPerson } from '../../utils/myCases/faces';
import { ROOM_TEAM_ROLES, TEAM_ROLE_WORDS } from '../../utils/myCases/plannerTools';
import type { PersonInfo } from '../../hooks/useMyCases';
import { LEAD_NAME_ROW, LeadLabel } from '../ui/LeadLabel';
import { Face } from './Faces';
import { MedGemmaButton } from './MedGemmaButton';
import { BodyText, Chips, PanelModal, SectionTitle, SmallButton } from './parts';
import { t, plural } from '@firstline/shared/i18n';
import { shown, shownInSentence } from '../../i18n/words';

const lh = (n: number) => Math.round(n * 1.25);

// ─── People sheet ───────────────────────────────────────────────────────────────────────────

export const PeopleSheet: React.FC<{
  visible: boolean;
  people: readonly SheetPerson[];
  dayWord: string;
  /** A lead's label after the name (hooks/useLeadLabels.ts). A label only: it changes nothing a tap does. */
  leadOf?: (userId: string | null) => string | null;
  onPick: (p: SheetPerson) => void;
  onClose: () => void;
}> = ({ visible, people, dayWord, leadOf, onPick, onClose }) => {
  const colors = useThemeColors();
  const lead = (p: SheetPerson) => leadOf?.(p.userId ?? null) ?? null;
  return (
    <PanelModal visible={visible} title="People" subtitle={`${dayWord} · tap a face, then a case`} onClose={onClose} testID="people-sheet">
      {people.length === 0 ? <BodyText muted>Nobody on this mission yet.</BodyText> : null}
      {people.map((p) => (
        <TouchableOpacity
          key={p.key}
          onPress={() => onPick(p)}
          style={[styles.personRow, { borderColor: colors.border }]}
          accessibilityRole="button"
          accessibilityLabel={plural(p.count, { one: '{name}, {lead}{role}, # case', other: '{name}, {lead}{role}, # cases' }, { name: p.name, lead: lead(p) ? `${lead(p)}, ` : '', role: shown(ROLE_WORDS[p.role]) })}
          testID={`people-sheet-${p.key}`}
        >
          <Face person={p} size={40} dim={p.count === 0} />
          <View style={styles.grow}>
            <View style={LEAD_NAME_ROW}>
              <Text style={[styles.name, styles.nameInRow, { color: p.count === 0 ? colors.textSecondary : colors.text }]}>{p.name}</Text>
              <LeadLabel label={lead(p)} testID={`people-sheet-lead-${p.key}`} />
            </View>
            <Text style={[styles.small, { color: colors.textSecondary }]}>{plural(p.count, { one: '{role} · # case', other: '{role} · # cases' }, { role: shown(ROLE_WORDS[p.role]) })}</Text>
          </View>
        </TouchableOpacity>
      ))}
    </PanelModal>
  );
};

// ─── Room team ──────────────────────────────────────────────────────────────────────────────

export interface TeamChoice {
  role: RoomTeamRole;
  /** null clears the role. */
  slot: { userId?: string | null; localStaffId?: string | null; name: string } | null;
}

export const RoomTeamSheet: React.FC<{
  visible: boolean;
  room: string;
  dayWord: string;
  team: Partial<Record<RoomTeamRole, PlanTeamSlot>>;
  people: readonly PersonInfo[];
  localStaff: readonly LocalStaffRow[];
  /** An anesthesia lead (not a planner) sets anesthesia only. */
  anesthesiaOnly: boolean;
  onChoose: (c: TeamChoice) => void;
  onClose: () => void;
}> = ({ visible, room, dayWord, team, people, localStaff, anesthesiaOnly, onChoose, onClose }) => {
  const colors = useThemeColors();
  const roles = anesthesiaOnly ? (['anesthesia'] as RoomTeamRole[]) : [...ROOM_TEAM_ROLES];
  const fits = (p: PersonInfo, role: RoomTeamRole) => {
    const anesth = p.specialties.some((s) => /anesth/i.test(s));
    return role === 'anesthesia' ? anesth || p.specialties.length === 0 : !anesth;
  };
  return (
    <PanelModal visible={visible} title={`${room} team`} subtitle={`${dayWord} · cases in this room take these people for empty places`} onClose={onClose} testID="room-team-sheet">
      <BodyText muted>In the draft until you publish. Started and cancelled cases never change.</BodyText>
      {roles.map((role) => {
        const cur = team[role];
        const list = people.filter((p) => fits(p, role));
        return (
          <View key={role} style={styles.block}>
            <SectionTitle>{TEAM_ROLE_WORDS[role]}</SectionTitle>
            <Text style={[styles.small, { color: colors.text }]} testID={`room-team-current-${role}`}>{cur ? `Now: ${cur.name}` : 'Now: nobody'}</Text>
            <View style={styles.wrap}>
              {list.map((p) => (
                <TouchableOpacity
                  key={p.id}
                  onPress={() => onChoose({ role, slot: { userId: p.id, name: p.name } })}
                  style={[styles.pick, { borderColor: cur?.userId === p.id ? colors.text : colors.borderStrong, backgroundColor: colors.surface }, cur?.userId === p.id && styles.picked]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: cur?.userId === p.id }}
                  accessibilityLabel={t('{name} as {role}', { name: p.name, role: shownInSentence(TEAM_ROLE_WORDS[role]) })}
                  testID={`room-team-${role}-${p.id}`}
                >
                  <Face person={{ name: p.name, image: faceSrc(p.image) }} size={22} />
                  <Text style={[styles.pickText, { color: colors.text }]}>{`${cur?.userId === p.id ? '✓ ' : ''}${p.name}`}</Text>
                </TouchableOpacity>
              ))}
              {role === 'anesthesia'
                ? localStaff
                    .filter((x) => x.active)
                    .map((x) => (
                      <TouchableOpacity
                        key={x.id}
                        onPress={() => onChoose({ role, slot: { localStaffId: x.id, name: x.name } })}
                        style={[styles.pick, { borderColor: cur?.localStaffId === x.id ? colors.text : colors.borderStrong, backgroundColor: colors.surface }, cur?.localStaffId === x.id && styles.picked]}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: cur?.localStaffId === x.id }}
                        accessibilityLabel={`${x.name}, local staff`}
                      >
                        <Face person={{ name: x.name, image: null }} size={22} />
                        <Text style={[styles.pickText, { color: colors.text }]}>{t('{mark}{name} (local)', { mark: cur?.localStaffId === x.id ? '✓ ' : '', name: x.name })}</Text>
                      </TouchableOpacity>
                    ))
                : null}
              {cur ? <SmallButton label="Nobody" tone="stop" onPress={() => onChoose({ role, slot: null })} /> : null}
            </View>
          </View>
        );
      })}
    </PanelModal>
  );
};

// ─── Scheduling assistant ───────────────────────────────────────────────────────────────────

export const RULE_WORDS: Record<AssistantRuleId, { label: string; help: string }> = {
  complexEarly: { label: 'Complex cases early', help: 'Cases of 2 hours or more go to the first days, while the whole team is there.' },
  keepStandby: { label: 'One standby a day', help: "A patient who doesn't fit waits on a day as standby, done if time allows." },
  day1OlderFirst: { label: 'Day 1: older child first', help: 'On day 1 each room starts with an older, larger child.' },
  youngestFirst: { label: 'Youngest first', help: 'Then the youngest first, because of fasting.' },
  balanceSurgeons: { label: 'Share between surgeons', help: 'Among surgeons of one specialty, the one with the fewest planned minutes.' },
};

type Form = Pick<CaseSettings, 'assistantRules' | 'peopleMode' | 'packing' | 'fillTargetPercent' | 'useClearingPlan' | 'dayStart' | 'dayEnd'>;

const formOf = (s: CaseSettings): Form => ({
  assistantRules: s.assistantRules,
  peopleMode: s.peopleMode,
  packing: s.packing,
  fillTargetPercent: s.fillTargetPercent,
  useClearingPlan: s.useClearingPlan,
  dayStart: s.dayStart,
  dayEnd: s.dayEnd,
});

const WEIGHTS = Array.from({ length: ASSISTANT_RULE_WEIGHT.max - ASSISTANT_RULE_WEIGHT.min + 1 }, (_, i) => String(ASSISTANT_RULE_WEIGHT.min + i));

export const AssistantSheet: React.FC<{
  visible: boolean;
  settings: CaseSettings;
  /** Admins save; planners read (contract: PUT /settings is admins only). */
  canEdit: boolean;
  onSave: (form: Form) => Promise<boolean>;
  onClose: () => void;
}> = ({ visible, settings, canEdit, onSave, onClose }) => {
  const colors = useThemeColors();
  const [form, setForm] = useState<Form>(formOf(settings));
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (visible) setForm(formOf(settings));
  }, [visible, settings]);
  const clockOk = (v: string) => /^\d{2}:\d{2}$/.test(v);
  const valid = clockOk(form.dayStart) && clockOk(form.dayEnd) && form.dayStart < form.dayEnd;
  return (
    <PanelModal
      visible={visible}
      title="Scheduling assistant"
      subtitle={canEdit ? 'What Suggest a plan and Order this day follow' : 'Admins change these; planners see them'}
      onClose={onClose}
      testID="assistant-sheet"
      footer={
        canEdit ? (
          <SmallButton
            tone="filled"
            label={busy ? 'Saving…' : 'Save for this mission'}
            disabled={busy || !valid}
            testID="assistant-save"
            onPress={() => {
              setBusy(true);
              void onSave(form)
                .then((ok) => ok && onClose())
                .finally(() => setBusy(false));
            }}
          />
        ) : null
      }
    >
      <SectionTitle>Rules</SectionTitle>
      {ASSISTANT_RULES.map((id) => {
        const r = form.assistantRules[id];
        return (
          <View key={id} style={[styles.ruleRow, { borderColor: colors.border }]}>
            <View style={styles.ruleTop}>
              <Text style={[styles.name, styles.grow, { color: colors.text }]}>{RULE_WORDS[id].label}</Text>
              <Switch
                value={r.on}
                disabled={!canEdit}
                trackColor={{ true: colors.text, false: colors.border }}
                thumbColor={colors.surface}
                onValueChange={(on) => setForm({ ...form, assistantRules: { ...form.assistantRules, [id]: { ...r, on } } })}
                accessibilityLabel={RULE_WORDS[id].label}
              />
            </View>
            <Text style={[styles.small, { color: colors.textSecondary }]}>{RULE_WORDS[id].help}</Text>
            {r.on ? (
              <View style={styles.weightRow}>
                <Text style={[styles.small, { color: colors.text }]}>How much it counts</Text>
                {canEdit ? (
                  <Chips
                    label={t('{rule}: how much it counts', { rule: RULE_WORDS[id].label })}
                    options={WEIGHTS.map((w) => ({ value: w, label: w }))}
                    value={String(r.weight)}
                    onChange={(w) => setForm({ ...form, assistantRules: { ...form.assistantRules, [id]: { ...r, weight: Number(w) } } })}
                  />
                ) : (
                  <Text style={[styles.small, { color: colors.text }]}>{`${r.weight} of ${ASSISTANT_RULE_WEIGHT.max}`}</Text>
                )}
              </View>
            ) : null}
          </View>
        );
      })}
      <SectionTitle>Placing</SectionTitle>
      <BodyText muted>Room teams: empty places take the room&apos;s team. By load: a surgeon of the patient&apos;s specialty with the fewest minutes.</BodyText>
      <Chips
        label="People"
        options={PEOPLE_MODES.map((m) => ({ value: m, label: m === 'room_teams' ? 'Room teams' : 'By load' }))}
        value={form.peopleMode}
        onChange={(peopleMode) => canEdit && setForm({ ...form, peopleMode })}
      />
      <BodyText muted>Spread fills each room-day up to the target first. Fill uses the first days first.</BodyText>
      <Chips
        label="Packing"
        options={PACKING_MODES.map((m) => ({ value: m, label: m === 'spread' ? `Spread (${form.fillTargetPercent}%)` : 'Fill first days' }))}
        value={form.packing}
        onChange={(packing) => canEdit && setForm({ ...form, packing })}
      />
      <View style={styles.ruleTop}>
        <Text style={[styles.name, styles.grow, { color: colors.text }]}>Use the plan from clearing</Text>
        <Switch value={form.useClearingPlan} disabled={!canEdit} trackColor={{ true: colors.text, false: colors.border }} thumbColor={colors.surface} onValueChange={(useClearingPlan) => setForm({ ...form, useClearingPlan })} accessibilityLabel="Use the plan from clearing" />
      </View>
      <SectionTitle>Day</SectionTitle>
      <View style={styles.dayRow}>
        {(['dayStart', 'dayEnd'] as const).map((k) => (
          <View key={k} style={styles.grow}>
            <Text style={[styles.small, { color: colors.text }]}>{k === 'dayStart' ? 'Starts' : 'Ends'}</Text>
            <TextInput
              value={form[k]}
              editable={canEdit}
              onChangeText={(v) => setForm({ ...form, [k]: v })}
              placeholder="HH:MM"
              placeholderTextColor={colors.placeholder}
              keyboardType="numbers-and-punctuation"
              accessibilityLabel={k === 'dayStart' ? 'Day starts' : 'Day ends'}
              style={[styles.input, { color: colors.text, borderColor: clockOk(form[k]) ? colors.borderStrong : colors.destructive, backgroundColor: colors.surface }]}
            />
          </View>
        ))}
      </View>
      {valid ? null : <Text style={[styles.small, { color: colors.errorText }]}>Times as HH:MM, the start before the end.</Text>}
      <MedGemmaButton label="Explain this plan" testID="assistant-medgemma" />
    </PanelModal>
  );
};

const styles = StyleSheet.create({
  grow: { flex: 1 },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderBottomWidth: 1, paddingVertical: spacing.sm },
  nameInRow: { flexShrink: 1 },
  name: { fontSize: typography.fontSize.md, lineHeight: lh(typography.fontSize.md), fontWeight: typography.fontWeight.semibold },
  small: { fontSize: typography.fontSize.sm, lineHeight: lh(typography.fontSize.sm) },
  block: { gap: spacing.xs },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  pick: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderWidth: 1, borderRadius: borderRadius.full ?? 999, paddingLeft: 2, paddingRight: spacing.md, minHeight: 36 },
  picked: { borderWidth: 2 },
  pickText: { fontSize: typography.fontSize.base, lineHeight: lh(typography.fontSize.base), fontWeight: typography.fontWeight.semibold },
  ruleRow: { borderBottomWidth: 1, paddingBottom: spacing.sm, gap: 4 },
  ruleTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  weightRow: { gap: 4 },
  dayRow: { flexDirection: 'row', gap: spacing.md },
  input: { borderWidth: 1, borderRadius: borderRadius.md, paddingHorizontal: spacing.md, minHeight: 44, fontSize: typography.fontSize.md },
});
