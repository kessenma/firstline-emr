// Section for managing voice dictation model downloads (LLM + TTS).
// STT uses native platform speech recognition — no download needed.
// Rendered inside ModelDownloadsSheet — no longer a standalone BottomSheet.

import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import {
  Mic,
  Download,
  Trash2,
  CheckCircle,
  AlertCircle,
  HardDrive,
  Wifi,
  X,
  Brain,
  Volume2,
  FlaskConical,
  MessageSquareText,
  ChevronRight,
} from 'lucide-react-native';
import { NetworkModeSwitch } from '../../../components/ui/NetworkModeSwitch';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { spacing, borderRadius } from '../../../utils/theme';
import {
  useVoiceDictationModels,
  type VoiceDictationModelStatus,
} from '../../../hooks/useVoiceDictationModels';
import { useVoiceSensitivity } from '../../../hooks/useVoiceSensitivity';
import {
  SENSITIVITY_LABELS,
  SENSITIVITY_DESCRIPTIONS,
  type VoiceSensitivity,
} from '../../../components/patient-chart/notes/voice-dictation/constants';
import { typeStyles } from '../../../theme/typography';
import { t } from '@firstline/shared/i18n';

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatProgress(progress: number): string {
  return `${Math.round(progress * 100)}%`;
}

interface VoiceDictationSectionProps {
  /** Open the try screen (navigation/ProfileStackNavigator.tsx); the sheet closes first. */
  onTryDictation?: () => void;
  /** Open the Voice commands screen (same stack); the sheet closes first. */
  onVoiceCommands?: () => void;
}

export const VoiceDictationSection: React.FC<VoiceDictationSectionProps> = ({ onTryDictation, onVoiceCommands }) => {
  const colors = useThemeColors();
  const {
    llmModel,
    ttsModel,
    wifiOnly,
    setWifiOnly,
    canDownloadOnCurrentNetwork,
    downloadLLM,
    downloadTTS,
    deleteLLM,
    deleteTTS,
    totalStorageUsed,
  } = useVoiceDictationModels();

  const { sensitivity, setSensitivity } = useVoiceSensitivity();

  const isAnyDownloading = llmModel.isDownloading || ttsModel.isDownloading;
  const allDownloaded = ttsModel.isReady && llmModel.isReady;
  const canDownloadAll = !isAnyDownloading && !allDownloaded && canDownloadOnCurrentNetwork;

  const renderModelCard = (
    model: VoiceDictationModelStatus,
    label: string,
    estimatedSize: string,
    icon: React.ReactNode,
    onDownload: () => void,
    onDelete: () => void,
  ) => {
    return (
      <View
        style={[
          styles.modelCard,
          {
            backgroundColor: colors.surface,
            borderColor: model.isReady
              ? colors.success + '40'
              : colors.border,
          },
        ]}
      >
        {/* Header row */}
        <View style={styles.modelCardHeader}>
          <View style={styles.modelCardLeft}>
            {icon}
            <View style={styles.modelCardInfo}>
              <Text style={[styles.modelName, { color: colors.text }]}>
                {label}
              </Text>
              <Text style={[styles.modelSize, { color: colors.textSecondary }]}>
                {model.isReady ? 'Downloaded' : `~${estimatedSize}`}
              </Text>
            </View>
          </View>

          {model.isReady && <CheckCircle size={20} color={colors.success} />}
          {model.error && !model.isDownloading && (
            <AlertCircle size={20} color={colors.error} />
          )}
        </View>

        {/* Progress bar */}
        {model.isDownloading && (
          <View style={styles.progressSection}>
            <View
              style={[
                styles.progressBarBg,
                { backgroundColor: colors.border },
              ]}
            >
              <View
                style={[
                  styles.progressBarFill,
                  {
                    backgroundColor: colors.primary,
                    width: `${Math.round(model.downloadProgress * 100)}%`,
                  },
                ]}
              />
            </View>
            <Text
              style={[styles.progressText, { color: colors.textSecondary }]}
            >
              {t('Downloading... {progress}', { progress: formatProgress(model.downloadProgress) })}
            </Text>
          </View>
        )}

        {/* Error message */}
        {model.error && !model.isDownloading && (
          <Text style={[styles.errorText, { color: colors.error }]}>
            {model.error}
          </Text>
        )}

        {/* Action button */}
        <View style={styles.modelCardActions}>
          {model.isReady ? (
            <TouchableOpacity
              style={[
                styles.deleteButton,
                { backgroundColor: colors.error + '15' },
              ]}
              onPress={onDelete}
            >
              <Trash2 size={16} color={colors.error} />
              <Text style={[styles.deleteButtonText, { color: colors.error }]}>
                Delete
              </Text>
            </TouchableOpacity>
          ) : model.isDownloading ? (
            <View style={styles.downloadingRow}>
              <ActivityIndicator color={colors.primary} size="small" />
              <TouchableOpacity
                style={[
                  styles.deleteButton,
                  { backgroundColor: colors.error + '15' },
                ]}
                onPress={onDelete}
              >
                <X size={14} color={colors.error} />
                <Text
                  style={[styles.deleteButtonText, { color: colors.error }]}
                >
                  Cancel
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={[
                styles.downloadButton,
                {
                  backgroundColor: colors.primary,
                  opacity: isAnyDownloading ? 0.5 : 1,
                },
              ]}
              onPress={onDownload}
              disabled={isAnyDownloading}
            >
              <Download size={16} color={colors.surface} />
              <Text
                style={[styles.downloadButtonText, { color: colors.surface }]}
              >
                {model.error ? 'Retry' : 'Download'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  return (
    <>
    <View style={styles.content}>
        {/* Info box */}
        <View
          style={[
            styles.infoBox,
            { backgroundColor: colors.backgroundSecondary },
          ]}
        >
          <Mic size={20} color={colors.primary} />
          <Text style={[styles.infoText, { color: colors.textSecondary }]}>
            Speech recognition uses your device's built-in engine (no download
            needed). Voice Prompts enables hands-free guided mode. Smart
            Extraction auto-fills note fields from your narration.
          </Text>
        </View>

        {/* WiFi toggle — shared with translation models */}
        <View
          style={[
            styles.networkCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <View style={styles.networkLeft}>
            <Wifi size={18} color={colors.primary} />
            <View style={styles.networkTextContainer}>
              <Text style={[styles.networkTitle, { color: colors.text }]}>
                Download AI Models on WiFi Only
              </Text>
              <Text
                style={[styles.networkDesc, { color: colors.textSecondary }]}
              >
                Shared with translation models
              </Text>
            </View>
          </View>
          <NetworkModeSwitch value={wifiOnly} onValueChange={setWifiOnly} />
        </View>

        {wifiOnly && !canDownloadOnCurrentNetwork && (
          <Text style={[styles.networkWarning, { color: colors.warning }]}>
            Connect to WiFi to download AI models.
          </Text>
        )}

        {/* Model cards */}
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Available Models
        </Text>

        {renderModelCard(
          ttsModel,
          'Voice Prompts',
          '50 MB',
          <Volume2 size={18} color={colors.primary} />,
          downloadTTS,
          deleteTTS,
        )}

        {renderModelCard(
          llmModel,
          'Smart Note Extraction',
          '900 MB',
          <Brain size={18} color={colors.primary} />,
          downloadLLM,
          deleteLLM,
        )}

        {/* Download All button */}
        {canDownloadAll && (
          <TouchableOpacity
            style={[
              styles.downloadAllButton,
              { backgroundColor: colors.primary },
            ]}
            onPress={() => {
              if (!ttsModel.isReady && !ttsModel.isDownloading) downloadTTS();
              if (!llmModel.isReady && !llmModel.isDownloading) downloadLLM();
            }}
          >
            <Download size={18} color={colors.textInverse} />
            <Text style={[styles.downloadAllText, { color: colors.textInverse }]}>Download All</Text>
          </TouchableOpacity>
        )}

        {/* Mic Sensitivity */}
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Mic Sensitivity
        </Text>
        <View
          style={[
            styles.sensitivityCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.sensitivityDesc, { color: colors.textSecondary }]}>
            Choose how aggressively the recorder detects speech and drives the
            live level meter. Adaptive is recommended for most users.
          </Text>
          <View style={styles.sensitivityRow}>
            {(['adaptive', 'high', 'normal', 'low'] as VoiceSensitivity[]).map((level) => {
              const isActive = sensitivity === level;
              return (
                <TouchableOpacity
                  key={level}
                  style={[
                    styles.sensitivityOption,
                    {
                      backgroundColor: isActive
                        ? colors.primary
                        : colors.backgroundSecondary,
                      borderColor: isActive ? colors.primary : colors.border,
                    },
                  ]}
                  onPress={() => setSensitivity(level)}
                >
                  <Text
                    style={[
                      styles.sensitivityLabel,
                      { color: isActive ? colors.textInverse : colors.text },
                    ]}
                  >
                    {SENSITIVITY_LABELS[level]}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={[styles.sensitivityHint, { color: colors.textSecondary }]}>
            {SENSITIVITY_DESCRIPTIONS[sensitivity]}
          </Text>
        </View>

        {/* Voice commands — the person's own words (screens/user-profile/VoiceCommandsScreen.tsx) */}
        <TouchableOpacity
          style={[
            styles.tryItCard,
            { backgroundColor: colors.surface, borderColor: colors.border, marginBottom: spacing.md },
          ]}
          onPress={onVoiceCommands}
          disabled={!onVoiceCommands}
          accessibilityRole="button"
          testID="voice-commands-row"
        >
          <MessageSquareText size={20} color={colors.primary} />
          <View style={styles.tryItTextContainer}>
            <Text style={[styles.tryItTitle, { color: colors.text }]}>
              {t('Voice commands')}
            </Text>
            <Text style={[styles.tryItDesc, { color: colors.textSecondary }]}>
              {t('Choose the words that move to the next field, go back, pause, redo and save.')}
            </Text>
          </View>
          <ChevronRight size={20} color={colors.textSecondary} />
        </TouchableOpacity>

        {/* Storage summary */}
        {totalStorageUsed > 0 && (
          <View
            style={[
              styles.storageSummary,
              { backgroundColor: colors.backgroundSecondary },
            ]}
          >
            <HardDrive size={16} color={colors.textSecondary} />
            <Text
              style={[styles.storageText, { color: colors.textSecondary }]}
            >
              {t('Total storage used: {size}', { size: formatBytes(totalStorageUsed) })}
            </Text>
          </View>
        )}

        {/* Try It Out — test dictation without saving */}
        <Text style={[styles.sectionTitle, { color: colors.text, marginTop: spacing.lg }]}>
          Try It Out
        </Text>
        <View
          style={[
            styles.tryItCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <FlaskConical size={20} color={colors.primary} />
          <View style={styles.tryItTextContainer}>
            <Text style={[styles.tryItTitle, { color: colors.text }]}>
              Test Procedure Note Dictation
            </Text>
            <Text style={[styles.tryItDesc, { color: colors.textSecondary }]}>
              Try all dictation modes without saving to a patient chart.
            </Text>
          </View>
          <TouchableOpacity
            style={[
              styles.tryItButton,
              { backgroundColor: colors.primary },
            ]}
            onPress={onTryDictation}
            disabled={!onTryDictation}
            accessibilityRole="button"
          >
            <Mic size={16} color={colors.primaryForeground} />
            <Text style={[styles.tryItButtonText, { color: colors.primaryForeground }]}>Test</Text>
          </TouchableOpacity>
        </View>
    </View>
    </>
  );
};

const styles = StyleSheet.create({
  content: {
    flex: 1,
  },
  infoBox: {
    flexDirection: 'row',
    padding: spacing.md,
    borderRadius: borderRadius.md,
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  infoText: {
    ...typeStyles.body,
    flex: 1,
  },
  networkCard: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  networkLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  networkTextContainer: {
    flex: 1,
  },
  networkTitle: {
    ...typeStyles.label,
  },
  networkDesc: {
    ...typeStyles.caption,
    marginTop: 2,
  },
  networkWarning: {
    ...typeStyles.caption,
    marginBottom: spacing.md,
  },
  sectionTitle: {
    ...typeStyles.cardTitle,
    marginBottom: spacing.md,
  },
  modelCard: {
    padding: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  modelCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modelCardLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  modelCardInfo: {
    flex: 1,
  },
  modelName: {
    ...typeStyles.bodyStrong,
  },
  modelSize: {
    ...typeStyles.caption,
    marginTop: 2,
  },
  progressSection: {
    marginTop: spacing.sm,
  },
  progressBarBg: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  progressText: {
    ...typeStyles.caption,
    marginTop: spacing.xs,
  },
  errorText: {
    ...typeStyles.caption,
    marginTop: spacing.xs,
  },
  modelCardActions: {
    marginTop: spacing.sm,
    alignItems: 'flex-start',
  },
  downloadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  downloadButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.md,
    gap: spacing.xs,
  },
  downloadButtonText: {
    ...typeStyles.label,
  },
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.md,
    gap: spacing.xs,
  },
  deleteButtonText: {
    ...typeStyles.label,
  },
  downloadAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
    borderRadius: borderRadius.md,
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  downloadAllText: {
    ...typeStyles.label,
  },
  sensitivityCard: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  sensitivityDesc: {
    ...typeStyles.caption,
  },
  sensitivityRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  sensitivityOption: {
    flex: 1,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    borderRadius: borderRadius.md,
    borderWidth: 1,
  },
  sensitivityLabel: {
    ...typeStyles.label,
  },
  sensitivityHint: {
    ...typeStyles.caption,
    textAlign: 'center',
  },
  storageSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: borderRadius.md,
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  storageText: {
    ...typeStyles.caption,
  },
  tryItCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  tryItTextContainer: {
    flex: 1,
  },
  tryItTitle: {
    ...typeStyles.label,
  },
  tryItDesc: {
    ...typeStyles.caption,
    marginTop: 2,
  },
  tryItButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.md,
    gap: spacing.xs,
  },
  tryItButtonText: {
    ...typeStyles.label,
  },
});

export default VoiceDictationSection;
