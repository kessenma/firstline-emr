// apps/mobile/src/components/admin/sections/clearTestData/ClearTestDataView.tsx
//
// Admin → Clear Test Data. The phone version posted every data type to a route the server
// never had, so each one failed (edge audit API-12). Clearing data is a web admin task
// (Clear Test Data there finds and deletes patient records); this note says so instead of
// offering a form that can only fail.

import React from 'react';
import { StyleSheet } from 'react-native';
import { Monitor } from 'lucide-react-native';
import { spacing } from '../../../../utils/theme';
import { EmptyState } from '../../shared';

export const CLEAR_TEST_DATA_NOTE =
  "Clearing test data isn't available in the app. Use Clear Test Data in the web admin: " +
  'it finds and deletes patient records.';

export const ClearTestDataView: React.FC = () => (
  <EmptyState
    icon={Monitor}
    title="Use the web admin for this"
    message={CLEAR_TEST_DATA_NOTE}
    style={styles.note}
  />
);

const styles = StyleSheet.create({
  // EmptyState is sized for a whole screen; this is a short note inside a section.
  note: {
    flex: 0,
    minHeight: 0,
    paddingVertical: spacing.xl,
  },
});

export default ClearTestDataView;
