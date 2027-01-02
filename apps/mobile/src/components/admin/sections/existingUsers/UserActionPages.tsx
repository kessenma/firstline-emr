// apps/mobile/src/components/admin/sections/existingUsers/UserActionPages.tsx
// The person sheet's action pages: end sessions (the choice is the confirmation, as on the
// web), add to a mission, and the medical licenses. Each page that loads shows its own
// loading, error, empty and loaded state.
import { clinicalDateOr } from '@firstline/shared/i18n';
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Check, ExternalLink, FileText } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { Button } from '../../../ui/Button';
import {
  END_SESSIONS_CHOICES,
  endSessionsMessage,
  type AdminMissionChoice,
  type SessionKindChoice,
} from '../../../../utils/admin/existingUserActions';
import type { AdminLicense } from '../../../../utils/admin/medicalLicenseAnswer';
import type { Loadable } from '../../../../viewModels/admin/useExistingUserDetailsViewModel';
import { SheetEmpty, SheetError, SheetLoading } from './SheetStates';

export function EndSessionsPage({
  name,
  busy,
  onChoose,
  onCancel,
}: {
  name: string;
  busy: SessionKindChoice | null;
  onChoose: (kind: SessionKindChoice) => void;
  onCancel: () => void;
}) {
  const colors = useThemeColors();
  return (
    <View style={styles.page} testID="end-sessions-page">
      <Text style={[typeStyles.cardTitle, { color: colors.text }]}>End this person's sessions?</Text>
      <Text style={[typeStyles.body, styles.paragraph, { color: colors.textSecondary }]}>
        {endSessionsMessage(name)}
      </Text>
      <View style={styles.stack}>
        {END_SESSIONS_CHOICES.map(({ kind, label }) => (
          <Button
            key={kind}
            variant={kind === 'both' ? 'destructive' : 'outline'}
            onPress={() => onChoose(kind)}
            loading={busy === kind}
            disabled={busy !== null && busy !== kind}
            testID={`end-sessions-${kind}`}
          >
            {label}
          </Button>
        ))}
        <Button variant="ghost" onPress={onCancel} disabled={busy !== null}>
          Cancel
        </Button>
      </View>
    </View>
  );
}

export function missionLabel(m: AdminMissionChoice): string {
  return m.country ? `${m.name} (${m.country})` : m.name;
}

export function AssignMissionPage({
  name,
  missions,
  onRetry,
  busy,
  onAssign,
}: {
  name: string;
  missions: Loadable<AdminMissionChoice[]>;
  onRetry: () => void;
  busy: boolean;
  onAssign: (missionId: string) => void;
}) {
  const colors = useThemeColors();
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <View style={styles.page} testID="assign-mission-page">
      <Text style={[typeStyles.body, styles.paragraph, { color: colors.textSecondary }]}>
        {`Choose a mission for ${name.trim() || 'this person'}. They join its group chat too.`}
      </Text>
      {missions.status === 'loading' || missions.status === 'idle' ? (
        <SheetLoading label="Loading missions..." testID="missions-loading" />
      ) : missions.status === 'error' ? (
        <SheetError message={missions.message} onRetry={onRetry} testID="missions-error" />
      ) : missions.value.length === 0 ? (
        <SheetEmpty message="No missions yet. Make one in the Missions section." testID="missions-empty" />
      ) : (
        <>
          {missions.value.map((m) => {
            const active = picked === m.id;
            return (
              <TouchableOpacity
                key={m.id}
                onPress={() => setPicked(m.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                accessibilityLabel={missionLabel(m)}
                style={[
                  styles.choice,
                  {
                    borderColor: active ? colors.primary : colors.border,
                    backgroundColor: active ? colors.primary + '15' : colors.backgroundSecondary,
                  },
                ]}
              >
                <Text style={[typeStyles.body, styles.choiceText, { color: colors.text }]}>{missionLabel(m)}</Text>
                {active && <Check size={18} color={colors.primary} />}
              </TouchableOpacity>
            );
          })}
          <View style={styles.stack}>
            <Button
              onPress={() => picked && onAssign(picked)}
              disabled={!picked || busy}
              loading={busy}
              testID="assign-mission-submit"
            >
              Add to mission
            </Button>
          </View>
        </>
      )}
    </View>
  );
}

function uploadedDay(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : clinicalDateOr(d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }), d);
}

export function LicensesPage({
  licenses,
  onRetry,
  onOpen,
}: {
  licenses: Loadable<AdminLicense[]>;
  onRetry: () => void;
  onOpen: (index: number) => void;
}) {
  const colors = useThemeColors();
  return (
    <View style={styles.page} testID="licenses-page">
      {licenses.status === 'loading' || licenses.status === 'idle' ? (
        <SheetLoading label="Loading the license..." testID="licenses-loading" />
      ) : licenses.status === 'error' ? (
        <SheetError message={licenses.message} onRetry={onRetry} testID="licenses-error" />
      ) : licenses.value.length === 0 ? (
        <SheetEmpty message="No medical license uploaded." testID="licenses-empty" />
      ) : (
        licenses.value.map((l, i) => (
          <TouchableOpacity
            key={`${l.specialty}-${i}`}
            onPress={() => onOpen(i)}
            accessibilityRole="button"
            accessibilityLabel={`Open the ${l.specialty} license`}
            style={[styles.choice, { borderColor: colors.border, backgroundColor: colors.backgroundSecondary }]}
          >
            <FileText size={18} color={colors.primary} />
            <View style={styles.choiceText}>
              <Text style={[typeStyles.bodyStrong, { color: colors.text }]}>{l.specialty}</Text>
              {l.uploadedAt ? (
                <Text style={[typeStyles.caption, { color: colors.textSecondary }]}>
                  {`Uploaded ${uploadedDay(l.uploadedAt)}`}
                </Text>
              ) : null}
            </View>
            <ExternalLink size={18} color={colors.textSecondary} />
          </TouchableOpacity>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
  },
  paragraph: {
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  stack: {
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    marginBottom: spacing.sm,
    minHeight: 48,
  },
  choiceText: {
    flex: 1,
  },
});
