// apps/mobile/src/screens/user-profile/components/MedGemmaOnDeviceScreen.tsx
//
// Settings → MedGemma on this phone (Beta), test builds only (docs/features/medgemma/
// on-device-d1.md step 4): the model file (Import from Files, checked against the approved
// fingerprint; Remove), the HAI-DEF notice, and Try it: pick one of your patients, the phone runs
// the specialty suggestion and the look-first flag with the server's prompts, and shows the
// answer, the time and the memory. Nothing is saved or sent. It lists patient names, so it holds
// the screen protection (utils/patientNameScreens.ts).

import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Cpu, FileDown, Trash2, X } from 'lucide-react-native';
import {
  HAI_DEF_NOTICE,
  HAI_DEF_TERMS_URL,
  MEDGEMMA_ON_DEVICE_MODEL,
  isUnsure,
  type OnDeviceAnswer,
} from '@firstline/shared/medgemma';
import { isTelehealthSet } from '@firstline/shared/patient';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { usePowerSyncQuery } from '../../../hooks/powersync';
import { useOfferedSpecialtyNames } from '../../../hooks/useSpecialtyChoices';
import { useSecureScreen } from '../../../hooks/useSecureScreen';
import { useStatusSet } from '../../../hooks/useStatusSet';
import {
  ON_DEVICE_WORDS as W,
  fieldsFromPhone,
  gigabytes,
  type PhoneListItem,
  type PhonePatientRow,
} from '../../../utils/medgemma/onDevice';
import { spacing, borderRadius, typography } from '../../../utils/theme';
import { useMedGemmaOnDevice, type TryResult } from '../hooks/useMedGemmaOnDevice';

type PatientRow = PhonePatientRow & { id: string; first_name: string | null; last_name: string | null };

const PATIENTS_SQL =
  "SELECT id, first_name, last_name, chief_complaint, diagnosis, diagnosis_cat, icd10, dob, gender, dashboard_notes " +
  "FROM patients WHERE chief_complaint IS NOT NULL AND trim(chief_complaint) != '' ORDER BY updated_at DESC LIMIT 30";
const LIST_SQL = 'SELECT kind, text, status FROM patient_list_items WHERE patient_id = ?';

function answerLines(a: OnDeviceAnswer | undefined): string[] {
  if (!a) return [W.noAnswer];
  if (a.request === 'look_first') {
    return [a.answer.state === 'flagged' ? W.flagged : a.answer.state === 'not_flagged' ? W.notFlagged : W.noAnswer];
  }
  const s = a.answer;
  if (s.state === 'suggested') {
    return [s.suggestions.join(', ') + (isUnsure(s.confidence) ? ' (unsure, check the form)' : ''), s.reason ?? ''].filter(Boolean);
  }
  if (s.state === 'needs_person') return ['Needs a person to read the form'];
  return [W.noAnswer];
}

const secs = (ms: number | null | undefined) => (typeof ms === 'number' ? `${(ms / 1000).toFixed(1)} s` : '–');

export function MedGemmaOnDeviceScreen({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const colors = useThemeColors();
  const m = useMedGemmaOnDevice(visible);
  const specialties = useOfferedSpecialtyNames('patients');
  const service = isTelehealthSet(useStatusSet()) ? 'telehealth' : 'surgical';
  const [picked, setPicked] = useState<PatientRow | null>(null);
  useSecureScreen(visible);

  const patients = usePowerSyncQuery<PatientRow>(PATIENTS_SQL, [], { enabled: visible && m.state === 'ready' });
  const items = usePowerSyncQuery<PhoneListItem>(LIST_SQL, [picked?.id ?? ''], { enabled: !!picked });
  const ready = m.state === 'ready';

  const start = (p: PatientRow) => {
    setPicked(p);
  };
  const runPicked = useMemo(
    () => () => {
      if (!picked) return;
      void m.tryOn(fieldsFromPhone(picked, items.data ?? []), specialties, service);
    },
    [picked, items.data, specialties, service, m],
  );

  const s = styles(colors);
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={s.root} edges={['top', 'bottom']}>
        <View style={s.header}>
          <Text style={s.title}>
            {W.row} <Text style={s.beta}>({W.beta})</Text>
          </Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={12}>
            <X size={22} color={colors.text} />
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={s.body}>
          <Text style={s.text}>{W.explanation}</Text>

          <View style={s.card}>
            <View style={s.rowLine}>
              <Cpu size={18} color={colors.primary} />
              <Text style={s.cardTitle}>
                {MEDGEMMA_ON_DEVICE_MODEL.name} · {gigabytes(MEDGEMMA_ON_DEVICE_MODEL.bytes)}
              </Text>
            </View>
            <Text style={s.muted} testID="medgemma-model-state">
              {m.state === 'ready'
                ? W.ready
                : m.state === 'busy'
                  ? m.line ?? W.checking
                  : m.state === 'unchecked'
                    ? 'On this phone, not checked yet'
                    : m.state === 'missing'
                      ? `${W.notOnPhone} · ${W.needsSpace}`
                      : '…'}
            </Text>
            {m.state === 'missing' && <Text style={s.muted}>{W.importHint}</Text>}
            {m.state === 'busy' && <ActivityIndicator color={colors.primary} style={s.spinner} />}
            <View style={s.buttons}>
              {m.state === 'missing' && (
                <TouchableOpacity style={s.button} onPress={() => void m.importFile()} accessibilityRole="button">
                  <FileDown size={16} color={colors.primary} />
                  <Text style={s.buttonText}>{W.importFromFiles}</Text>
                </TouchableOpacity>
              )}
              {m.state === 'unchecked' && (
                <TouchableOpacity style={s.button} onPress={() => void m.check()} accessibilityRole="button">
                  <Text style={s.buttonText}>Check the file</Text>
                </TouchableOpacity>
              )}
              {(m.state === 'ready' || m.state === 'unchecked') && (
                <TouchableOpacity style={s.button} onPress={() => void m.remove()} accessibilityRole="button">
                  <Trash2 size={16} color={colors.error} />
                  <Text style={[s.buttonText, { color: colors.error }]}>{W.remove}</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {m.line && m.state !== 'busy' && <Text style={s.warning}>{m.line}</Text>}

          {ready && (
            <View style={s.card}>
              <Text style={s.cardTitle}>{W.tryTitle}</Text>
              <Text style={s.muted}>{W.tryHint}</Text>
              {(patients.data ?? []).map((p) => (
                <TouchableOpacity
                  key={p.id}
                  style={[s.patient, picked?.id === p.id && s.patientPicked]}
                  onPress={() => start(p)}
                  accessibilityRole="button"
                >
                  <Text style={s.patientName}>{[p.first_name, p.last_name].filter(Boolean).join(' ') || 'Patient'}</Text>
                  <Text style={s.muted} numberOfLines={1}>
                    {p.chief_complaint}
                  </Text>
                </TouchableOpacity>
              ))}
              {patients.data && patients.data.length === 0 && <Text style={s.muted}>No patients with a complaint on this phone yet.</Text>}
              {picked && (
                <TouchableOpacity
                  style={[s.button, s.primaryButton, m.running && s.disabled]}
                  disabled={m.running}
                  onPress={runPicked}
                  accessibilityRole="button"
                  testID="medgemma-try-it"
                >
                  <Text style={[s.buttonText, s.primaryText]}>{W.tryIt}</Text>
                </TouchableOpacity>
              )}
              {m.running && (
                <View style={s.rowLine}>
                  <ActivityIndicator color={colors.primary} />
                  <Text style={s.muted}>{m.line ?? 'Asking MedGemma on this phone…'}</Text>
                </View>
              )}
              {m.result && <ResultView r={m.result} s={s} />}
            </View>
          )}

          <View style={s.notice}>
            <Text style={s.small}>{HAI_DEF_NOTICE}</Text>
            <TouchableOpacity onPress={() => void Linking.openURL(HAI_DEF_TERMS_URL)} accessibilityRole="link">
              <Text style={[s.small, s.link]}>Terms</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function ResultView({ r, s }: { r: TryResult; s: ReturnType<typeof styles> }) {
  return (
    <View style={s.result} testID="medgemma-try-result">
      <Text style={s.resultLabel}>Specialty</Text>
      {answerLines(r.specialty?.answer).map((l) => (
        <Text key={l} style={s.text}>
          {l}
        </Text>
      ))}
      <Text style={s.muted}>{secs(r.specialty?.ms)} on this phone</Text>
      <Text style={s.resultLabel}>Look first</Text>
      {r.lookFirst ? (
        <>
          <Text style={s.text}>{answerLines(r.lookFirst.answer)[0]}</Text>
          <Text style={s.muted}>{secs(r.lookFirst.ms)} on this phone</Text>
        </>
      ) : (
        <Text style={s.muted}>…</Text>
      )}
      <Text style={s.small}>
        {r.loadMs !== null ? `Prepared in ${secs(r.loadMs)}. ` : ''}
        App memory {gigabytes(r.appBytes)}, free {gigabytes(r.availableBytes)}.
      </Text>
    </View>
  );
}

const styles = (c: ReturnType<typeof useThemeColors>) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.base,
      paddingVertical: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    title: { fontSize: typography.fontSize.lg, fontWeight: typography.fontWeight.semibold, color: c.text },
    beta: { fontSize: typography.fontSize.base, fontWeight: typography.fontWeight.normal, color: c.textSecondary },
    body: { padding: spacing.base, gap: spacing.md },
    text: { fontSize: typography.fontSize.base, color: c.text },
    muted: { fontSize: typography.fontSize.sm, color: c.textSecondary },
    small: { fontSize: typography.fontSize.xs, color: c.textSecondary },
    warning: { fontSize: typography.fontSize.sm, color: c.warning },
    link: { color: c.primary, marginTop: spacing.xs },
    card: { backgroundColor: c.surface, borderRadius: borderRadius.md, padding: spacing.base, gap: spacing.sm },
    cardTitle: { fontSize: typography.fontSize.md, fontWeight: typography.fontWeight.semibold, color: c.text },
    rowLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    spinner: { alignSelf: 'flex-start' },
    buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    button: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderRadius: borderRadius.md,
      borderWidth: 1,
      borderColor: c.border,
      alignSelf: 'flex-start',
    },
    buttonText: { fontSize: typography.fontSize.base, color: c.primary, fontWeight: typography.fontWeight.medium },
    primaryButton: { backgroundColor: c.primary, borderColor: c.primary },
    primaryText: { color: c.background },
    disabled: { opacity: 0.5 },
    patient: { paddingVertical: spacing.sm, paddingHorizontal: spacing.sm, borderRadius: borderRadius.sm },
    patientPicked: { backgroundColor: c.backgroundSecondary },
    patientName: { fontSize: typography.fontSize.base, fontWeight: typography.fontWeight.medium, color: c.text },
    result: { gap: spacing.xs, paddingTop: spacing.sm },
    resultLabel: { fontSize: typography.fontSize.sm, fontWeight: typography.fontWeight.semibold, color: c.textSecondary, marginTop: spacing.xs },
    notice: { paddingTop: spacing.sm },
  });
