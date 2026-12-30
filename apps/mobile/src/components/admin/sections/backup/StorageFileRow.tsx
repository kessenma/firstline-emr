// apps/mobile/src/components/admin/sections/backup/StorageFileRow.tsx
// One backup file in object storage (GET /api/admin/GET/backups/storage-files). The route
// gives each file a signed download address (`downloadUrl`, valid for an hour, or null when it
// couldn't make one): the row opens it, and shows no link icon when there is none.
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { ExternalLink } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { spacing, typography } from '../../../../utils/theme';
import { openServerLinkOrSay } from '../../../../utils/serverLinks';

export interface StorageFile {
  key: string;
  fileName: string;
  fileSize: number;
  lastModified: string | null;
  downloadUrl: string | null;
}

interface Props {
  file: StorageFile;
  /** "12.4 KB · Dec 29, 10:30" */
  meta: string;
}

export function StorageFileRow({ file, meta }: Props) {
  const colors = useThemeColors();
  const canOpen = !!file.downloadUrl;
  return (
    <TouchableOpacity
      style={[styles.row, { borderBottomColor: colors.border }]}
      disabled={!canOpen}
      onPress={() => {
        void openServerLinkOrSay(file.downloadUrl);
      }}
      accessibilityRole={canOpen ? 'link' : undefined}
      accessibilityLabel={canOpen ? `Open ${file.fileName}` : file.fileName}
    >
      <View style={styles.info}>
        <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
          {file.fileName}
        </Text>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>{meta}</Text>
      </View>
      {canOpen && <ExternalLink size={14} color={colors.primary} testID="storage-file-link" />}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  info: {
    flex: 1,
    marginRight: spacing.sm,
  },
  name: {
    fontSize: typography.fontSize.sm,
    fontWeight: '500',
  },
  meta: {
    fontSize: typography.fontSize.xs,
  },
});
