// apps/mobile/src/components/admin/shared/DemoSectionNote.tsx
//
// Shown inside an admin section that a demo server doesn't allow, in place of the
// section's own content (see utils/demoAdminSections): what the section does, as the web
// says it, then the note.

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Lock } from 'lucide-react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { DEMO_BLOCKED_MESSAGE } from '../../../utils/demoBlocked';
import { spacing, typography } from '../../../utils/theme';
import { EmptyState } from './EmptyState';

interface DemoSectionNoteProps {
  /** What the section does on an organization's server (demoAdminSectionNote). */
  description?: string | null;
}

export const DemoSectionNote: React.FC<DemoSectionNoteProps> = ({ description }) => {
  const colors = useThemeColors();
  return (
    <View>
      {description ? (
        <Text style={[styles.description, { color: colors.text }]}>{description}</Text>
      ) : null}
      <EmptyState
        icon={Lock}
        title={DEMO_BLOCKED_MESSAGE}
        message="This works on an organization's own server."
        style={styles.note}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  description: {
    fontSize: typography.fontSize.base,
    lineHeight: typography.fontSize.base * 1.4,
    paddingHorizontal: spacing.base,
    paddingTop: spacing.base,
  },
  // EmptyState is sized for a whole screen; this is a short note inside a section.
  note: {
    flex: 0,
    minHeight: 0,
    paddingVertical: spacing.xl,
  },
});

export default DemoSectionNote;
