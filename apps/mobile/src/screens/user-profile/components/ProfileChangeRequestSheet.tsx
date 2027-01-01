// apps/mobile/src/screens/user-profile/components/ProfileChangeRequestSheet.tsx
// "Request a change" for account type or specialties (edge audit Phase 6): only an admin
// changes these, so a non-admin picks the new value here and sends it as a request an admin
// approves or declines. Rules in utils/profileChangeRequests.ts; the layout is the shared
// FormLayout (Save / Cancel always in reach).

import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { CheckCircle2, CheckSquare, Square } from 'lucide-react-native';
import {
  ADMIN_GATED_FIELD_LABELS,
  MAX_DOCTOR_SPECIALTIES,
  STORED_ACCOUNT_TYPES,
  describeGatedValue,
  type AdminGatedProfileField,
  type ProfileRequestSummary,
} from '@firstline/shared/user';
import { BottomSheet } from '../../../components/BottomSheet';
import { FormFooter, FormLayout } from '../../../components/form/FormLayout';
import { Button } from '../../../components/ui/Button';
import { RoleIcon } from '../../../components/ui/RoleIcon';
import { useIsDarkMode, useThemeColors } from '../../../contexts/ThemeContext';
import { useSpecialtyChoices } from '../../../hooks/useSpecialtyChoices';
import { borderRadius, spacing } from '../../../utils/theme';
import {
  choiceState,
  initialChoice,
  pendingLine,
  toggleSpecialty,
  type GatedChoice,
  type SendRequestResult,
} from '../../../utils/profileChangeRequests';
import { accountTypeWord } from '@firstline/shared/patient';
import { typeStyles } from '../../../theme/typography';
import { t } from '@firstline/shared/i18n';

export interface ProfileChangeRequestSheetProps {
  /** The field to ask about; null = closed. */
  field: AdminGatedProfileField | null;
  onClose: () => void;
  currentValue: unknown;
  pending?: ProfileRequestSummary | null;
  onSubmit: (field: AdminGatedProfileField, value: GatedChoice) => Promise<SendRequestResult>;
}

export const ProfileChangeRequestSheet: React.FC<ProfileChangeRequestSheetProps> = ({
  field,
  onClose,
  currentValue,
  pending,
  onSubmit,
}) => {
  const colors = useThemeColors();
  const isDark = useIsDarkMode();
  const [choice, setChoice] = useState<GatedChoice>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // The organization's names for people (cached profile, org-modules D7), plus the ones the
  // person holds now, so a name no longer offered can still be taken off.
  const specialtyNames = useSpecialtyChoices(
    'people',
    Array.isArray(currentValue) ? (currentValue as unknown[]).filter((v): v is string => typeof v === 'string') : null,
  );

  // Start from the open request's value (or the profile's) each time the sheet opens.
  useEffect(() => {
    if (field) {
      setChoice(initialChoice(field, currentValue, pending));
      setError(null);
      setDone(null);
      setBusy(false);
    }
    // Only when it opens for a field, not on every refresh of the profile behind it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [field]);

  if (!field) return null;

  const label = ADMIN_GATED_FIELD_LABELS[field];
  const state = choiceState(field, currentValue, pending, choice);
  const waiting = pendingLine(pending);

  const send = async () => {
    if (!state.canSend || busy) return;
    setBusy(true);
    setError(null);
    const result = await onSubmit(field, choice);
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setDone(result.message);
  };

  const text = { color: colors.text };
  const muted = { color: colors.textSecondary };

  const accountTypeOptions = (
    <View style={styles.options} accessibilityRole="radiogroup">
      {STORED_ACCOUNT_TYPES.map(type => {
        const selected = choice === type;
        return (
          <TouchableOpacity
            key={type}
            style={[
              styles.pill,
              { borderColor: colors.borderStrong, backgroundColor: colors.surfaceSecondary },
              selected && { backgroundColor: colors.primary, borderColor: colors.primary },
            ]}
            onPress={() => setChoice(type)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={accountTypeWord(type)}
            testID={`request-type-${type}`}
          >
            <RoleIcon accountType={type} size={16} {...(selected ? { color: colors.textInverse } : {})} />
            <Text style={[styles.pillText, text, selected && { color: colors.textInverse }]}>{accountTypeWord(type)}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );

  const picked = Array.isArray(choice) ? choice : [];
  const specialtyOptions = (
    <View>
      <Text style={[styles.small, muted]}>Choose up to {MAX_DOCTOR_SPECIALTIES}.</Text>
      {specialtyNames.map(specialty => {
        const selected = picked.includes(specialty);
        const full = !selected && picked.length >= MAX_DOCTOR_SPECIALTIES;
        return (
          <TouchableOpacity
            key={specialty}
            style={[styles.row, { borderColor: colors.border }]}
            onPress={() => setChoice(toggleSpecialty(picked, specialty))}
            disabled={full}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: selected, disabled: full }}
            accessibilityLabel={specialty}
          >
            {selected ? (
              <CheckSquare size={20} color={colors.primary} />
            ) : (
              <Square size={20} color={full ? colors.border : colors.textSecondary} />
            )}
            <Text style={[styles.rowText, full ? muted : text]}>{specialty}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );

  return (
    <BottomSheet
      visible={field !== null}
      onClose={onClose}
      title="Request a change"
      snapPoint={field === 'doctorSpecialty' ? 85 : 60}
      showHandle
      showCloseButton
      rawContent
      hideTabBarWhileOpen
    >
      <FormLayout
        contentContainerStyle={styles.body}
        error={error}
        footer={
          done ? (
            <Button variant="outline" onPress={onClose}>
              Close
            </Button>
          ) : (
            <FormFooter
              onCancel={onClose}
              onSubmit={() => void send()}
              submitLabel="Send request"
              submitting={busy}
              submitDisabled={!state.canSend}
              status={state.hint ? <Text style={[styles.small, muted]}>{state.hint}</Text> : undefined}
              submitTestID="request-change-send"
            />
          )
        }
      >
        {done ? (
          <View style={styles.done} accessibilityLiveRegion="polite">
            <CheckCircle2 size={36} color={colors.success} />
            <Text style={[styles.doneText, text]}>{done}</Text>
          </View>
        ) : (
          <>
            <Text style={[styles.intro, muted]}>
              An admin approves changes to your account type and specialties. Your profile
              changes once the request is approved.
            </Text>
            <Text style={[styles.now, text]}>
              {t('{label} now: {value}', { label, value: describeGatedValue(currentValue, field) })}
            </Text>
            {waiting ? (
              <Text style={[styles.small, { color: isDark ? colors.warning : colors.warningDark }]}>
                {waiting} Sending again replaces it.
              </Text>
            ) : null}
            {field === 'accountType' ? accountTypeOptions : specialtyOptions}
          </>
        )}
      </FormLayout>
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.md },
  intro: typeStyles.caption,
  now: {
    ...typeStyles.cardTitle,
  },
  small: typeStyles.caption,
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.full,
    borderWidth: 1,
  },
  pillText: typeStyles.reading,
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowText: { ...typeStyles.reading, flex: 1 },
  done: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.lg },
  doneText: {
    ...typeStyles.reading,
    textAlign: 'center',
  },
});

export default ProfileChangeRequestSheet;
