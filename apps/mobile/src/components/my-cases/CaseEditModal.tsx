// apps/mobile/src/components/my-cases/CaseEditModal.tsx
// The planner's editing panels on the Theatre list: a case's details (room, place, minutes,
// standby, operation), its people (accounts, the mission's local staff, a typed name; asks to
// accept), a cancel with its reason, and a new case for a waiting patient. Every change goes into
// the day's draft through `onDraft` (the screen saves it on the phone); nothing here calls the
// server.
import React, { useMemo, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ANESTHESIA_ROLES, type AssignmentRole, type LocalStaffRow } from '@firstline/shared/my-cases';
import { useThemeColors } from '../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../utils/theme';
import { ROLE_WORDS } from '../../utils/myCases/rows';
import type { CaseItem } from '../../utils/myCases/list';
import type { PersonInfo } from '../../hooks/useMyCases';
import { Chips, ScreenHeader, SectionTitle, SmallButton } from './parts';
import { t } from '@firstline/shared/i18n';
import { shown } from '../../i18n/words';

export type EditPanel =
  | { kind: 'details'; item: CaseItem }
  | { kind: 'people'; item: CaseItem }
  | { kind: 'cancel'; item: CaseItem }
  | { kind: 'new'; patientId: string; initials: string };

export interface DetailsChange {
  room: string | null;
  plannedMinutes: number | null;
  standby: boolean;
  operation: string;
}

export interface PersonChoice {
  role: AssignmentRole;
  userId?: string;
  localStaffId?: string;
  name?: string;
}

interface Props {
  panel: EditPanel | null;
  rooms: string[];
  people: PersonInfo[];
  localStaff: LocalStaffRow[];
  /** An anesthesia lead (not a planner) picks anesthesia roles only. */
  anesthesiaOnly: boolean;
  onClose: () => void;
  onDetails: (item: CaseItem, change: DetailsChange) => void;
  onAddPerson: (item: CaseItem, person: PersonChoice) => void;
  onRemovePerson: (item: CaseItem, assignmentId: string) => void;
  onAccept: (item: CaseItem, assignmentId: string) => void;
  onCancel: (item: CaseItem, reason: string) => void;
  onNew: (patientId: string, operation: string, room: string | null, minutes: number | null, day?: string) => void;
  /** Days a new case may go on (the chart's Plan a case); the Theatre list plans on its own day. */
  dayChoices?: { value: string; label: string }[];
}

const lh = (n: number) => Math.round(n * 1.25);

export const CaseEditModal: React.FC<Props> = (p) => {
  const colors = useThemeColors();
  if (!p.panel) return null;
  const title =
    p.panel.kind === 'details' ? 'Change the case' : p.panel.kind === 'people' ? 'People on the case' : p.panel.kind === 'cancel' ? 'Cancel the case' : 'Plan a case';
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={p.onClose}>
      <SafeAreaProvider>
        <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom', 'left', 'right']}>
          <ScreenHeader title={title} right={<SmallButton label="Done" onPress={p.onClose} testID="case-edit-done" />} />
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {p.panel.kind === 'details' ? <Details {...p} item={p.panel.item} /> : null}
            {p.panel.kind === 'people' ? <People {...p} item={p.panel.item} /> : null}
            {p.panel.kind === 'cancel' ? <Cancel {...p} item={p.panel.item} /> : null}
            {p.panel.kind === 'new' ? <NewCase {...p} patientId={p.panel.patientId} initials={p.panel.initials} /> : null}
          </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
};

const Field: React.FC<{ label: string; value: string; onChange: (v: string) => void; numeric?: boolean; testID?: string; placeholder?: string }> = ({
  label,
  value,
  onChange,
  numeric,
  testID,
  placeholder,
}) => {
  const colors = useThemeColors();
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      <TextInput
        testID={testID}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        keyboardType={numeric ? 'number-pad' : 'default'}
        placeholder={placeholder}
        placeholderTextColor={colors.placeholder}
        style={[styles.input, { color: colors.text, borderColor: colors.borderStrong, backgroundColor: colors.surface }]}
      />
    </View>
  );
};

const RoomPicker: React.FC<{ rooms: string[]; value: string; onChange: (v: string) => void }> = ({ rooms, value, onChange }) =>
  rooms.length ? (
    <Chips<string>
      label="Room"
      options={[{ value: '', label: 'No room yet' }, ...rooms.map((r) => ({ value: r, label: r }))]}
      value={value}
      onChange={onChange}
    />
  ) : null;

function minutesOf(text: string): number | null {
  const n = Number(text.trim());
  return Number.isInteger(n) && n >= 1 && n <= 1440 ? n : null;
}

const Details: React.FC<Props & { item: CaseItem }> = ({ item, rooms, onDetails, onClose }) => {
  const colors = useThemeColors();
  const [room, setRoom] = useState(item.room ?? '');
  const [minutes, setMinutes] = useState(item.plannedMinutes ? String(item.plannedMinutes) : '');
  const [standby, setStandby] = useState(item.standby);
  const [operation, setOperation] = useState(item.operation);
  const roomList = useMemo(() => (item.room && !rooms.includes(item.room) ? [...rooms, item.room] : rooms), [rooms, item.room]);
  return (
    <>
      <Text style={[styles.lead, { color: colors.text }]}>{`${item.initials} · ${item.operation}`}</Text>
      <SectionTitle>Room</SectionTitle>
      {roomList.length ? <RoomPicker rooms={roomList} value={room} onChange={setRoom} /> : <Field label="Room" value={room} onChange={setRoom} />}
      <Field label="Planned minutes" value={minutes} onChange={setMinutes} numeric testID="case-edit-minutes" />
      <Field label="Operation" value={operation} onChange={setOperation} testID="case-edit-operation" />
      <View style={styles.switchRow}>
        <Text style={[styles.label, { color: colors.text }]}>Standby (done if time allows)</Text>
        <Switch value={standby} onValueChange={setStandby} accessibilityLabel="Standby" />
      </View>
      <SmallButton
        tone="filled"
        label="Put in the draft"
        testID="case-edit-save"
        disabled={!operation.trim()}
        onPress={() => {
          onDetails(item, { room: room.trim() || null, plannedMinutes: minutesOf(minutes), standby, operation: operation.trim() });
          onClose();
        }}
      />
    </>
  );
};

const People: React.FC<Props & { item: CaseItem }> = ({ item, people, localStaff, anesthesiaOnly, onAddPerson, onRemovePerson, onAccept }) => {
  const colors = useThemeColors();
  const roles = (anesthesiaOnly ? ANESTHESIA_ROLES : (Object.keys(ROLE_WORDS) as AssignmentRole[])).map((r) => ({ value: r, label: ROLE_WORDS[r] }));
  const [role, setRole] = useState<AssignmentRole>(anesthesiaOnly ? 'anesthesia_provider' : 'surgeon');
  const [search, setSearch] = useState('');
  const [typed, setTyped] = useState('');
  const current = item.assignments.filter((a) => !a.removedAt);
  const onIt = new Set(current.map((a) => a.userId).filter(Boolean));
  const q = search.trim().toLowerCase();
  const matches = people.filter((p) => !onIt.has(p.id) && (!q || p.name.toLowerCase().includes(q))).slice(0, q ? 20 : 8);
  return (
    <>
      <Text style={[styles.lead, { color: colors.text }]}>{`${item.initials} · ${item.operation}`}</Text>
      <SectionTitle>On the case</SectionTitle>
      {current.length === 0 ? <Text style={[styles.note, { color: colors.textSecondary }]}>Nobody yet.</Text> : null}
      {current.map((a) => (
        <View key={a.id} style={[styles.personRow, { borderColor: colors.border }]}>
          <Text style={[styles.person, { color: colors.text }]}>
            {a.state === 'asked'
                    ? t('{name} · {role} · asked for', { name: a.name || t('Unnamed'), role: shown(ROLE_WORDS[a.role]) })
                    : t('{name} · {role}', { name: a.name || t('Unnamed'), role: shown(ROLE_WORDS[a.role]) })}
          </Text>
          <View style={styles.rowButtons}>
            {a.state === 'asked' && (!anesthesiaOnly || ANESTHESIA_ROLES.includes(a.role)) ? (
              <SmallButton label="Accept" onPress={() => onAccept(item, a.id)} />
            ) : null}
            {!anesthesiaOnly || ANESTHESIA_ROLES.includes(a.role) ? (
              <SmallButton label="Take off" tone="stop" onPress={() => onRemovePerson(item, a.id)} />
            ) : null}
          </View>
        </View>
      ))}
      <SectionTitle>Add someone</SectionTitle>
      <Chips<AssignmentRole> label="Role" options={roles} value={role} onChange={setRole} />
      {localStaff.length ? (
        <>
          <Text style={[styles.label, { color: colors.text }]}>Local staff</Text>
          <View style={styles.wrap}>
            {localStaff.map((s) => (
              <SmallButton key={s.id} label={s.role ? `${s.name} (${s.role})` : s.name} onPress={() => onAddPerson(item, { role, localStaffId: s.id, name: s.name })} />
            ))}
          </View>
        </>
      ) : null}
      <Field label="Find a person" value={search} onChange={setSearch} testID="case-people-search" placeholder="Name" />
      {matches.map((m) => (
        <View key={m.id} style={[styles.personRow, { borderColor: colors.border }]}>
          <Text style={[styles.person, { color: colors.text }]}>{m.name}</Text>
          <SmallButton label="Add" testID={`case-people-add-${m.id}`} onPress={() => onAddPerson(item, { role, userId: m.id, name: m.name })} />
        </View>
      ))}
      <Field label="Or type a name (no account)" value={typed} onChange={setTyped} />
      <SmallButton
        label="Add the typed name"
        disabled={!typed.trim()}
        onPress={() => {
          onAddPerson(item, { role, name: typed.trim() });
          setTyped('');
        }}
      />
    </>
  );
};

const Cancel: React.FC<Props & { item: CaseItem }> = ({ item, onCancel, onClose }) => {
  const colors = useThemeColors();
  const [reason, setReason] = useState('');
  return (
    <>
      <Text style={[styles.lead, { color: colors.text }]}>{`${item.initials} · ${item.operation}`}</Text>
      <Chips<string>
        label="Common reasons"
        options={[
          { value: 'Did not come', label: 'Did not come' },
          { value: 'Not fit for surgery', label: 'Not fit for surgery' },
          { value: 'Postponed', label: 'Postponed' },
        ]}
        value={reason}
        onChange={setReason}
      />
      <Field label="Reason" value={reason} onChange={setReason} testID="case-cancel-reason" />
      <SmallButton
        tone="stop"
        label="Cancel the case in the draft"
        disabled={!reason.trim()}
        onPress={() => {
          onCancel(item, reason.trim());
          onClose();
        }}
      />
    </>
  );
};

const NewCase: React.FC<Props & { patientId: string; initials: string }> = ({ patientId, initials, rooms, onNew, onClose, dayChoices }) => {
  const colors = useThemeColors();
  const [operation, setOperation] = useState('');
  const [room, setRoom] = useState(rooms[0] ?? '');
  const [minutes, setMinutes] = useState('');
  const [day, setDay] = useState(dayChoices?.[0]?.value ?? '');
  return (
    <>
      <Text style={[styles.lead, { color: colors.text }]}>{initials}</Text>
      <Field label="Operation" value={operation} onChange={setOperation} testID="case-new-operation" />
      {dayChoices?.length ? (
        <>
          <SectionTitle>Day</SectionTitle>
          <Chips<string> label="Day" options={dayChoices} value={day} onChange={setDay} />
        </>
      ) : null}
      <SectionTitle>Room</SectionTitle>
      {rooms.length ? <RoomPicker rooms={rooms} value={room} onChange={setRoom} /> : <Field label="Room" value={room} onChange={setRoom} />}
      <Field label="Planned minutes" value={minutes} onChange={setMinutes} numeric />
      <SmallButton
        tone="filled"
        label={dayChoices?.length ? 'Plan the case' : 'Put in the draft'}
        testID="case-new-save"
        disabled={!operation.trim()}
        onPress={() => {
          onNew(patientId, operation.trim(), room.trim() || null, minutesOf(minutes), day || undefined);
          onClose();
        }}
      />
    </>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.huge },
  lead: { fontSize: typography.fontSize.lg, lineHeight: lh(typography.fontSize.lg), fontWeight: typography.fontWeight.semibold },
  field: { gap: 4 },
  label: { fontSize: typography.fontSize.base, lineHeight: lh(typography.fontSize.base), fontWeight: typography.fontWeight.semibold, flexShrink: 1 },
  input: { borderWidth: 1, borderRadius: borderRadius.md, paddingHorizontal: spacing.md, minHeight: 44, fontSize: typography.fontSize.md },
  note: { fontSize: typography.fontSize.base, lineHeight: lh(typography.fontSize.base) },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  personRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, borderBottomWidth: 1, paddingVertical: spacing.xs },
  person: { flex: 1, fontSize: typography.fontSize.base, lineHeight: lh(typography.fontSize.base) },
  rowButtons: { flexDirection: 'row', gap: spacing.xs },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
