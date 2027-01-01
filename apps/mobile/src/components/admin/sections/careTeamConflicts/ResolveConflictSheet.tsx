// apps/mobile/src/components/admin/sections/careTeamConflicts/ResolveConflictSheet.tsx
//
// Settle one care team conflict (admin parity M6a), as the web's Resolve dialog: pick the
// clinician who keeps the lead, add a note if you like, and send. The others stay on the care
// team without the lead. Used by the admin section and by the banner on the patient's chart.
// A refusal stays in the sheet with the server's words.

import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check, X } from 'lucide-react-native';
import type { CareTeamConflictItem } from '@firstline/shared/admin';
import { accountTypeWord } from '@firstline/shared/patient';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { FormFooter, FormLayout } from '../../../form/FormLayout';
import { conflictPatientName, conflictPersonName } from '../../../../utils/admin/careTeamConflicts';

interface Props {
  /** The conflict to settle; null closes the sheet. */
  conflict: CareTeamConflictItem | null;
  resolving: boolean;
  error: string | null;
  onClose: () => void;
  /** Sends the choice; the sheet closes when it answers true. */
  onResolve: (winnerUserId: string, notes: string) => Promise<boolean>;
}

export function ResolveConflictSheet({ conflict, resolving, error, onClose, onResolve }: Props) {
  return (
    <Modal visible={!!conflict} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaProvider>
        {conflict ? (
          <SheetBody
            key={conflict.id}
            conflict={conflict}
            resolving={resolving}
            error={error}
            onClose={onClose}
            onResolve={onResolve}
          />
        ) : null}
      </SafeAreaProvider>
    </Modal>
  );
}

function SheetBody({ conflict, resolving, error, onClose, onResolve }: Props & { conflict: CareTeamConflictItem }) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const [winner, setWinner] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [missingChoice, setMissingChoice] = useState(false);

  useEffect(() => {
    if (winner) setMissingChoice(false);
  }, [winner]);

  const send = async () => {
    if (!winner) {
      setMissingChoice(true);
      return;
    }
    if (await onResolve(winner, notes)) onClose();
  };

  return (
    <View style={[styles.sheet, { backgroundColor: colors.background }]} testID="resolve-conflict-sheet">
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Resolve Care Team Conflict</Text>
        <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
          <X size={24} color={colors.text} />
        </TouchableOpacity>
      </View>
      <FormLayout
        contentContainerStyle={styles.body}
        bottomInset={insets.bottom}
        error={missingChoice ? 'Choose the lead clinician first.' : error}
        footer={
          <FormFooter
            onCancel={onClose}
            onSubmit={() => void send()}
            submitLabel="Resolve Conflict"
            submitting={resolving}
            submitTestID="resolve-conflict-confirm"
          />
        }
      >
        <Text style={[styles.caption, { color: colors.textSecondary }]}>Patient</Text>
        <Text style={[styles.strong, { color: colors.text }]}>{conflictPatientName(conflict)}</Text>

        <Text style={[styles.caption, { color: colors.textSecondary }]}>
          Select the lead clinician for this patient:
        </Text>
        <View accessibilityRole="radiogroup" style={styles.choices}>
          {conflict.conflictingUsers.map(person => {
            const on = winner === person.id;
            const name = conflictPersonName(person);
            return (
              <Pressable
                key={person.id}
                onPress={() => setWinner(person.id)}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={name}
                style={[
                  styles.choice,
                  { borderColor: on ? colors.primary : colors.border },
                  on && { backgroundColor: colors.primary + '12' },
                ]}
              >
                <View style={[styles.radio, { borderColor: on ? colors.primary : colors.borderStrong }]}>
                  {on ? <Check size={14} color={colors.primary} /> : null}
                </View>
                <View style={styles.flex}>
                  <Text style={[styles.strong, { color: colors.text }]}>{name}</Text>
                  <Text style={[styles.caption, { color: colors.textSecondary }]}>
                    {[person.email, person.accountType ? accountTypeWord(person.accountType) : '']
                      .filter(Boolean)
                      .join(' - ')}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.caption, { color: colors.textSecondary }]}>Resolution Notes (optional)</Text>
        <TextInput
          style={[styles.notes, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
          value={notes}
          onChangeText={setNotes}
          placeholder="Add notes about why this clinician was chosen..."
          placeholderTextColor={colors.placeholder}
          multiline
          numberOfLines={3}
          accessibilityLabel="Resolution notes"
        />
        <Text style={[styles.caption, { color: colors.textSecondary }]}>
          The others stay on the care team without the lead. Everyone in the conflict gets a notice.
        </Text>
      </FormLayout>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.base,
  },
  title: { ...typeStyles.sectionTitle, flex: 1 },
  body: { paddingHorizontal: spacing.base, gap: spacing.sm },
  caption: { ...typeStyles.caption },
  strong: { ...typeStyles.bodyStrong },
  choices: { gap: spacing.sm },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: { flex: 1 },
  notes: {
    ...typeStyles.body,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    minHeight: 80,
    textAlignVertical: 'top',
  },
});
