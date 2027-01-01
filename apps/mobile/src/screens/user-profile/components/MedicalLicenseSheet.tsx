// apps/mobile/src/screens/user-profile/components/MedicalLicenseSheet.tsx
// Bottom sheet for the signed-in person's own medical licences: one row per licence (its
// specialty and upload day), opened in the full-screen viewer like an admin sees them. The
// licences come from the phone's one licence reader (useProfileMedicalLicense).

import React, { useEffect, useState } from 'react';
import { clinicalDateOr, t } from '@firstline/shared/i18n';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { FileText, Upload, ChevronRight } from 'lucide-react-native';
import { BottomSheet } from '../../../components/BottomSheet';
import { FullScreenMediaViewer } from '../../../components/ui/FullScreenMediaViewer';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { spacing, borderRadius, typography } from '../../../utils/theme';
import { useProfileMedicalLicense } from '../hooks/useProfileMedicalLicense';
import { licenseViewerItems } from '../../../utils/admin/medicalLicenseAnswer';

interface MedicalLicenseSheetProps {
  visible: boolean;
  onClose: () => void;
  userId: string;
  onUploadPress: () => void;
}

export const MedicalLicenseSheet: React.FC<MedicalLicenseSheetProps> = ({
  visible,
  onClose,
  userId,
  onUploadPress,
}) => {
  const colors = useThemeColors();
  const { licenses, isLoading, error, fetchMedicalLicenses } = useProfileMedicalLicense();
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const viewerItems = licenseViewerItems(licenses, '');

  useEffect(() => {
    if (visible && userId) {
      fetchMedicalLicenses(userId);
    }
  }, [visible, userId, fetchMedicalLicenses]);

  // Signed addresses last 30 minutes: the viewer's retry asks again.
  const refreshUri = async (index: number): Promise<string | null> => {
    const fresh = await fetchMedicalLicenses(userId);
    return fresh ? licenseViewerItems(fresh, '')[index]?.uri ?? null : null;
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return '';
    return clinicalDateOr(date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }), date);
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Medical Licenses"
      snapPoint={65}
      showHandle={true}
      showCloseButton={true}
    >
      <View style={styles.content}>
        {/* Upload Button */}
        <TouchableOpacity
          style={[styles.uploadButton, { backgroundColor: colors.primary }]}
          onPress={onUploadPress}
        >
          <Upload size={20} color={colors.surface} />
          <Text style={[styles.uploadButtonText, { color: colors.surface }]}>
            Upload New License
          </Text>
        </TouchableOpacity>

        {/* Licenses List */}
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Your Licenses
        </Text>

        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator color={colors.primary} size="large" />
            <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
              Loading licenses...
            </Text>
          </View>
        ) : error ? (
          <View style={styles.emptyContainer}>
            <Text style={[styles.emptyText, { color: colors.error }]} accessibilityRole="alert">
              {error}
            </Text>
          </View>
        ) : licenses.length === 0 ? (
          <View style={styles.emptyContainer}>
            <FileText size={40} color={colors.textTertiary} />
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              No medical licenses uploaded
            </Text>
            <Text style={[styles.emptySubtext, { color: colors.textSecondary }]}>
              Upload your medical license to verify your credentials
            </Text>
          </View>
        ) : (
          <View style={styles.licensesContainer}>
            {licenses.map((license, index) => (
              <TouchableOpacity
                key={`${license.specialty}-${index}`}
                style={[
                  styles.licenseItem,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
                onPress={() => setViewerIndex(index)}
                accessibilityRole="button"
                accessibilityLabel={`Open licence: ${license.specialty}`}
              >
                <View style={styles.licenseInfo}>
                  <View
                    style={[
                      styles.licenseIcon,
                      { backgroundColor: colors.primary + '20' },
                    ]}
                  >
                    <FileText size={18} color={colors.primary} />
                  </View>
                  <View style={styles.licenseDetails}>
                    <Text style={[styles.licenseSpecialty, { color: colors.text }]}>
                      {license.specialty}
                    </Text>
                    {license.uploadedAt ? (
                      <Text style={[styles.licenseDate, { color: colors.textSecondary }]}>
                        {t('Uploaded {date}', { date: formatDate(license.uploadedAt) })}
                      </Text>
                    ) : null}
                  </View>
                </View>
                <ChevronRight size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>
      <FullScreenMediaViewer
        visible={viewerIndex !== null && viewerItems.length > 0}
        items={viewerItems}
        initialIndex={viewerIndex ?? 0}
        onClose={() => setViewerIndex(null)}
        onRequestRefresh={(_item, index) => refreshUri(index)}
      />
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  content: {
    flex: 1,
  },
  uploadButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
    borderRadius: borderRadius.md,
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  uploadButtonText: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
  },
  sectionTitle: {
    fontSize: typography.fontSize.md,
    fontWeight: typography.fontWeight.semibold,
    marginBottom: spacing.md,
  },
  loadingContainer: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
  },
  loadingText: {
    marginTop: spacing.md,
    fontSize: typography.fontSize.base,
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
  },
  emptyText: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.medium,
    marginTop: spacing.md,
  },
  emptySubtext: {
    fontSize: typography.fontSize.sm,
    marginTop: spacing.xs,
    textAlign: 'center',
  },
  licensesContainer: {
    gap: spacing.md,
  },
  licenseItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
  },
  licenseInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  licenseIcon: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  licenseDetails: {
    flex: 1,
  },
  licenseSpecialty: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.medium,
  },
  licenseDate: {
    fontSize: typography.fontSize.sm,
    marginTop: spacing.xs,
  },
});

export default MedicalLicenseSheet;
