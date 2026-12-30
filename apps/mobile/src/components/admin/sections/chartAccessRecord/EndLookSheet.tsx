// apps/mobile/src/components/admin/sections/chartAccessRecord/EndLookSheet.tsx
//
// End someone's 24-hour look early (admin parity M6b), as the web's "End early": say who and
// which chart, add a reason if you like, then "End now". The sheet is the question asked
// before the end (D10): from then on that person can't open the chart again unless they join
// the care team or start a new look. A refusal stays in the sheet with the server's words.

import React, { useState } from 'react';
import { Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { CHART_ACCESS_REASON_MAX, lookTimeLeft } from '@firstline/shared/care-team';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { FormFooter, FormLayout } from '../../../form/FormLayout';
import { chartAccessPersonLabel, type AdminLook } from '../../../../utils/admin/chartAccess';

interface Props {
  /** The look to end; null closes the sheet. */
  look: AdminLook | null;
  ending: boolean;
  onClose: () => void;
  /** Ends the look; answers null when done (the sheet closes), else the sentence to show. */
  onEnd: (lookId: string, reason: string) => Promise<string | null>;
}

export function EndLookSheet({ look, ending, onClose, onEnd }: Props) {
  return (
    <Modal visible={!!look} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaProvider>
        {look ? <SheetBody key={look.id} look={look} ending={ending} onClose={onClose} onEnd={onEnd} /> : null}
      </SafeAreaProvider>
    </Modal>
  );
}

function SheetBody({ look, ending, onClose, onEnd }: Props & { look: AdminLook }) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const who = chartAccessPersonLabel(look.user);

  const send = async () => {
    setError(null);
    const problem = await onEnd(look.id, reason);
    if (problem) setError(problem);
    else onClose();
  };

  return (
    <View style={[styles.sheet, { backgroundColor: colors.background }]} testID="end-look-sheet">
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
          End this 24-hour look?
        </Text>
        <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
          <X size={24} color={colors.text} />
        </TouchableOpacity>
      </View>
      <FormLayout
        contentContainerStyle={styles.body}
        bottomInset={insets.bottom}
        error={error}
        footer={
          <FormFooter
            onCancel={onClose}
            cancelLabel="Keep"
            onSubmit={() => void send()}
            submitLabel="End now"
            submitting={ending}
            submitTestID="end-look-confirm"
          />
        }
      >
        <Text style={[styles.caption, { color: colors.textSecondary }]}>Person</Text>
        <Text style={[styles.strong, { color: colors.text }]}>{who}</Text>
        {look.user.name && look.user.email ? (
          <Text style={[styles.caption, { color: colors.textSecondary }]}>{look.user.email}</Text>
        ) : null}

        <Text style={[styles.caption, { color: colors.textSecondary }]}>Patient</Text>
        <Text style={[styles.strong, { color: colors.text }]}>{look.patient.displayName}</Text>

        <Text style={[styles.caption, { color: colors.textSecondary }]}>Their reason</Text>
        <Text style={[styles.body2, { color: colors.text }]}>{look.reason}</Text>
        <Text style={[styles.caption, { color: colors.textSecondary }]}>{lookTimeLeft(look.endsAt)}</Text>

        <Text style={[styles.caption, styles.gapTop, { color: colors.textSecondary }]}>
          Why the look ends early (optional)
        </Text>
        <TextInput
          style={[styles.notes, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
          value={reason}
          onChangeText={setReason}
          placeholder="Reason"
          placeholderTextColor={colors.placeholder}
          multiline
          numberOfLines={3}
          // Return puts the keyboard away (a reason is a line or two), so End now and Keep are in
          // sight again: in this page sheet the footer stays under the keyboard while it is up.
          returnKeyType="done"
          submitBehavior="blurAndSubmit"
          maxLength={CHART_ACCESS_REASON_MAX}
          accessibilityLabel="Why the look ends early"
          testID="end-look-reason"
        />
        <Text style={[styles.caption, { color: colors.textSecondary }]}>
          {`${who} can't open this chart again unless they join the care team or start a new look. ` +
            'The end and your reason go into the record.'}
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
  body: { paddingHorizontal: spacing.base, gap: spacing.xs },
  caption: { ...typeStyles.caption },
  strong: { ...typeStyles.bodyStrong },
  body2: { ...typeStyles.body },
  gapTop: { marginTop: spacing.sm },
  notes: {
    ...typeStyles.body,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    minHeight: 80,
    textAlignVertical: 'top',
  },
});
