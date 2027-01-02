// apps/mobile/src/components/admin/sections/legalDocuments/LegalPreview.tsx
//
// A legal document as staff and patients read it in the app (admin parity M6d): the same
// LegalDocumentView the terms drawer and the agreement prompt draw, on their dark sheet, with
// every section open, then the checkboxes a patient ticks. Right-to-left languages read from
// the right.

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ConsentCheckbox } from '@firstline/shared/org';
import type { LegalDocument } from '@firstline/shared/legal-content';
import { LegalDocumentView } from '../../../legal/LegalDocumentView';
import { signInGround as ground } from '../../../../theme/signInGround';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';

interface Props {
  document: LegalDocument;
  checkboxes: readonly ConsentCheckbox[];
  rtl: boolean;
  testID?: string;
}

export function LegalPreview({ document, checkboxes, rtl, testID }: Props) {
  return (
    <View style={[styles.sheet, rtl && styles.rtl]} testID={testID}>
      <LegalDocumentView document={document} expanded />
      {checkboxes.length > 0 ? (
        <View style={styles.boxes}>
          {checkboxes.map(c => (
            <View key={c.key} style={styles.boxRow}>
              <View style={styles.box} />
              <Text style={styles.boxText}>
                {c.text}
                {!c.required ? <Text style={styles.optional}> (optional)</Text> : null}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: ground.sheet,
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
  },
  rtl: { direction: 'rtl' },
  boxes: { marginTop: spacing.md, gap: spacing.sm },
  boxRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  box: {
    width: 18,
    height: 18,
    marginTop: 2,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: ground.textSecondary,
  },
  boxText: { ...typeStyles.body, color: ground.text, flex: 1 },
  optional: { color: ground.textSecondary },
});
