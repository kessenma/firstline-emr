// apps/mobile/src/components/patient-chart/messaging/TelegramMessagingView.tsx
// Main view component for Telegram messaging — with offline state support

import React, { useRef, useState } from 'react';
import { plural, t } from '@firstline/shared/i18n';
import {
  View,
  StyleSheet,
  Platform,
  Text,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { AlertCircle, RefreshCw } from 'lucide-react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { useOfflineSaveNotification } from '../../../hooks/useConnectionToasts';
import { spacing, borderRadius, typography } from '../../../utils/theme';
import { TelegramHeader } from './components/TelegramHeader';
import { MessageList } from './components/MessageList';
import { TelegramMessageInput } from './components/TelegramMessageInput';
import { TranslationModelMiniSheet } from './components/TranslationModelMiniSheet';
import type { TelegramMessagesViewModel } from './utils/telegramTypes';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useInsideBottomSheet } from '../../BottomSheet';
import { useKeyboardOverlap } from '../../form/keyboard';
import { SheetFollower } from '../../form/SheetFollower';
import { formBottomPad } from '../../../utils/formLayout';

interface TelegramMessagingViewProps extends TelegramMessagesViewModel {
  patientName: string;
  patientId: string;
  isOffline?: boolean;
  queuedCount?: number;
  /** Set when the server refused queued items; they wait for Discard. */
  refusedQueueMessage?: string | null;
  discardRefusedQueueItems?: () => Promise<void>;
  isOfflineTranslation?: boolean;
  sendTranslatedMessage?: (translatedText: string, originalText: string) => Promise<void>;
  translateForSend?: (text: string) => Promise<string>;
  isLanguageMismatch?: boolean;
}

export const TelegramMessagingView: React.FC<TelegramMessagingViewProps> = ({
  // Patient info
  patientName,
  patientId: _patientId,

  // Messages
  messages,
  isLoadingMessages,
  loadMessages: _loadMessages,

  // Sending
  newMessage,
  setNewMessage,
  sendMessage,
  sendImage,
  sendAudio,
  isSending,

  // Error
  error,
  retry,

  // Translation
  translateMessages,
  isTranslating,
  toggleTranslation,

  // Real-time
  isConnected,

  // Thread Info
  threadInfo,

  // Refresh
  refresh,

  // Offline
  isOffline = false,
  queuedCount = 0,
  refusedQueueMessage = null,
  discardRefusedQueueItems,
  isOfflineTranslation = false,

  // Send-time translation
  sendTranslatedMessage,
  translateForSend,
  isLanguageMismatch = false,
}) => {
  const colors = useThemeColors();
  const { notifyOfflineSave } = useOfflineSaveNotification();
  const [refreshing, setRefreshing] = useState(false);
  // The composer stays above the keyboard (UI-3, UI-13): the keyboard's overlap with this view
  // is measured in the keyboard's own coordinates, the way the form layout does it. The old
  // KeyboardAvoidingView took its offset from a guess on Android (0: the composer stayed ~80 dp
  // under the keyboard) and from a measurement that went stale when the sheet around it moved.
  const frameRef = useRef<View>(null);
  const { shown: keyboardShown, overlap, place } = useKeyboardOverlap(frameRef);
  const inSheet = useInsideBottomSheet();
  const insets = useSafeAreaInsets();
  // In the chart the view ends above the chart's bottom bar; in a sheet it reaches the screen's
  // edge, where the home indicator / navigation bar is (UI-5).
  const bottomPad = formBottomPad({
    keyboardShown,
    keyboardOverlap: overlap,
    restingInset: inSheet ? insets.bottom : 0,
    inSheet,
    os: Platform.OS,
  });
  const [showModelSheet, setShowModelSheet] = useState(false);

  const [isTranslatingForSend, setIsTranslatingForSend] = useState(false);

  // Handle pull to refresh
  const handleRefresh = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  };

  // Handle send with mismatch check — shows Alert if English→Arabic mismatch
  const handleSendWithMismatchCheck = () => {
    if (!isLanguageMismatch || !translateForSend || !sendTranslatedMessage) {
      sendMessage();
      if (isOffline) notifyOfflineSave();
      return;
    }

    Alert.alert(
      'Translate to Arabic?',
      "You're about to respond in English to an Arabic-speaking patient. Would you like to translate your message before sending?",
      [
        {
          text: 'Translate & Review',
          onPress: async () => {
            setIsTranslatingForSend(true);
            try {
              const translated = await translateForSend(newMessage.trim());
              setIsTranslatingForSend(false);
              // Show preview
              Alert.alert(
                'Translation Preview',
                t('Original (EN):\n{original}\n\nTranslated (AR):\n{translated}', { original: newMessage.trim(), translated }),
                [
                  {
                    text: 'Send Translation',
                    onPress: () => {
                      sendTranslatedMessage(translated, newMessage.trim());
                      if (isOffline) notifyOfflineSave();
                    },
                  },
                  { text: 'Cancel', style: 'cancel' },
                ],
              );
            } catch {
              setIsTranslatingForSend(false);
              Alert.alert('Translation Failed', 'Could not translate the message. You can still send it in English.');
            }
          },
        },
        {
          text: 'Send in English',
          onPress: () => {
            sendMessage();
            if (isOffline) notifyOfflineSave();
          },
        },
        { text: 'Cancel', style: 'cancel' },
      ],
    );
  };

  // One-click translate + send (no preview)
  const handleTranslateAndSend = async () => {
    if (!translateForSend || !sendTranslatedMessage || !newMessage.trim()) return;
    setIsTranslatingForSend(true);
    try {
      const translated = await translateForSend(newMessage.trim());
      await sendTranslatedMessage(translated, newMessage.trim());
      if (isOffline) notifyOfflineSave();
    } catch {
      Alert.alert('Translation Failed', 'Could not translate the message.');
    } finally {
      setIsTranslatingForSend(false);
    }
  };

  // Handle translate all
  const handleTranslateAll = async () => {
    const result = await translateMessages();
    if (result.translatedCount > 0) {
      Alert.alert(
        'Translation Complete',
        plural(result.translatedCount, { one: 'Translated # message', other: 'Translated # messages' }),
      );
    } else {
      Alert.alert(
        'No Messages to Translate',
        'All messages are already translated or no Arabic text was found.',
      );
    }
  };

  // Handle settings
  const handleOpenSettings = () => {
    Alert.alert('Settings', 'Choose an action', [
      {
        text: 'Translate All Messages',
        onPress: handleTranslateAll,
      },
      {
        text: 'View Participants',
        onPress: () => {
          const participants = threadInfo?.participants || [];
          const names = participants
            .map(p => `${p.firstName} ${p.lastName}`)
            .join('\n');
          Alert.alert(
            'Thread Participants',
            names || 'No participants found',
          );
        },
      },
      {
        text: 'Cancel',
        style: 'cancel',
      },
    ]);
  };

  // Error state
  if (error && messages.length === 0) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={styles.errorContainer}>
          <AlertCircle size={48} color={colors.error} />
          <Text style={[styles.errorTitle, { color: colors.text }]}>
            Failed to Load Messages
          </Text>
          <Text style={[styles.errorMessage, { color: colors.textSecondary }]}>
            {error}
          </Text>
          <TouchableOpacity
            style={[styles.retryButton, { backgroundColor: colors.primary }]}
            onPress={retry}
          >
            <RefreshCw size={18} color={colors.primaryForeground} />
            <Text
              style={[styles.retryButtonText, { color: colors.primaryForeground }]}
            >
              Try Again
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View ref={frameRef} style={styles.frame} onLayout={place} collapsable={false}>
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <TelegramHeader
        patientName={patientName}
        isConnected={isConnected}
        threadInfo={threadInfo}
        onOpenSettings={handleOpenSettings}
        onTranslateAll={handleTranslateAll}
        isTranslating={isTranslating}
        onOpenTranslationInfo={() => setShowModelSheet(true)}
        isOfflineTranslation={isOfflineTranslation}
      />

      {/* Offline Banner */}
      {isOffline && (
        <View
          style={[
            styles.offlineBanner,
            { backgroundColor: colors.warning + '30' },
          ]}
        >
          <Text style={[styles.offlineBannerText, { color: colors.text }]}>
            {queuedCount > 0
              ? plural(queuedCount, { one: 'You are offline — # item queued', other: 'You are offline — # items queued' })
              : t('You are offline')}
          </Text>
          <Text
            style={[
              styles.offlineBannerSubtext,
              { color: colors.textSecondary },
            ]}
          >
            Messages and media will be sent when you reconnect
          </Text>
        </View>
      )}

      {/* Queued items the server refused: they stay until discarded, the rest goes on. */}
      {refusedQueueMessage && (
        <View
          style={[styles.refusedBanner, { backgroundColor: colors.error + '1A' }]}
          accessibilityRole="alert"
        >
          <Text style={[styles.refusedBannerText, { color: colors.text }]}>
            {refusedQueueMessage}
          </Text>
          {discardRefusedQueueItems && (
            <TouchableOpacity
              onPress={() => void discardRefusedQueueItems()}
              accessibilityRole="button"
              accessibilityLabel="Discard the items that couldn't be sent"
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Text style={[styles.refusedBannerAction, { color: colors.text }]}>Discard</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Message List */}
      <MessageList
        messages={messages}
        isLoading={isLoadingMessages}
        onToggleTranslation={toggleTranslation}
        threadInfo={threadInfo}
        onRefresh={handleRefresh}
        refreshing={refreshing}
      />

      {/* Error banner (if error but has messages) */}
      {error && messages.length > 0 && (
        <View style={[styles.errorBanner, { backgroundColor: colors.error }]}>
          <Text
            style={[styles.errorBannerText, { color: colors.textInverse }]}
          >
            {error}
          </Text>
          <TouchableOpacity onPress={retry}>
            <RefreshCw size={16} color={colors.textInverse} />
          </TouchableOpacity>
        </View>
      )}

      {/* Input */}
      <TelegramMessageInput
        value={newMessage}
        onChangeText={setNewMessage}
        onSendText={handleSendWithMismatchCheck}
        onSendImage={sendImage}
        onSendAudio={sendAudio}
        onTranslateAndSend={handleTranslateAndSend}
        showTranslateButton={isLanguageMismatch}
        sending={isSending || isTranslatingForSend}
        disabled={false}
        placeholder={
          isOffline
            ? 'Type a message (will send when online)...'
            : undefined
        }
      />
      {/* Translation model download sheet */}
      <TranslationModelMiniSheet
        visible={showModelSheet}
        onClose={() => setShowModelSheet(false)}
      />
    </View>
    <View style={{ height: bottomPad, backgroundColor: colors.background }} />
    {inSheet && !keyboardShown ? <SheetFollower color={colors.background} /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  frame: {
    flex: 1,
  },
  container: {
    flex: 1,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  errorTitle: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.semibold,
    marginTop: spacing.md,
  },
  errorMessage: {
    fontSize: typography.fontSize.base,
    marginTop: spacing.sm,
    textAlign: 'center',
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.lg,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: borderRadius.md,
  },
  retryButtonText: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.medium,
  },
  offlineBanner: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    alignItems: 'center',
  },
  offlineBannerText: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.semibold,
  },
  offlineBannerSubtext: {
    fontSize: typography.fontSize.xs,
    marginTop: 2,
  },
  refusedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  refusedBannerText: {
    flex: 1,
    fontSize: typography.fontSize.sm,
    lineHeight: Math.round(typography.fontSize.sm * 1.25),
  },
  refusedBannerAction: {
    fontSize: typography.fontSize.sm,
    lineHeight: Math.round(typography.fontSize.sm * 1.25),
    fontWeight: typography.fontWeight.semibold,
    textDecorationLine: 'underline',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  errorBannerText: {
    fontSize: typography.fontSize.sm,
    flex: 1,
  },
});

export default TelegramMessagingView;
