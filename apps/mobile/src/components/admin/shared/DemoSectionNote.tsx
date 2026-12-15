// apps/mobile/src/components/admin/shared/DemoSectionNote.tsx
//
// Shown inside an admin section that a demo server doesn't allow, in place of the
// section's own content (see utils/demoAdminSections).

import React from 'react';
import { StyleSheet } from 'react-native';
import { DEMO_BLOCKED_MESSAGE } from '../../../utils/demoBlocked';
import { spacing } from '../../../utils/theme';
import { EmptyState } from './EmptyState';

export const DemoSectionNote: React.FC = () => (
  <EmptyState
    title={DEMO_BLOCKED_MESSAGE}
    message="This works on an organization's own server."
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

export default DemoSectionNote;
