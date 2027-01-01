// apps/mobile/src/components/calls/AudioCallModal.tsx
//
// The in-progress audio call surface.
//
// Audio only: no VideoTrack, no camera controls. The token's grant carries
// canPublishSources: [MICROPHONE], so anything else would be refused
// server-side anyway.
//
// Rendered as a full-screen Modal rather than a BottomSheet — a live call is a
// modal activity, and BottomSheet's Portal detaches React context (see the
// patient-chart CLAUDE.md), which would mean re-providing the call session.

import React from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Mic, MicOff, PhoneOff, TriangleAlert } from 'lucide-react-native';
import {
  type ActiveCall,
  displayName,
  formatDuration,
  initialsOf,
} from '@firstline/shared/calls';
import { useThemeColors } from '../../contexts/ThemeContext';
import { spacing, borderRadius } from '../../utils/theme';
import { typeStyles } from '../../theme/typography';
import { useCallScreenOpen } from '../../hooks/useCallScreenOpen';
import { t } from '@firstline/shared/i18n';

interface AudioCallModalProps {
  call: ActiveCall;
  answered: boolean;
  elapsedSeconds: number;
  micEnabled: boolean;
  onToggleMic: () => void;
  onHangUp: () => void;
}

export function AudioCallModal({
  call,
  answered,
  elapsedSeconds,
  micEnabled,
  onToggleMic,
  onHangUp,
}: AudioCallModalProps) {
  const colors = useThemeColors();
  // Mounted only while a call is on: a tapped notification waits until it closes.
  useCallScreenOpen(true);

  // Can't ring them, but the staff Telegram bot told them (server says so).
  const toldOnTelegram = call.callees.some(c => c.delivery === 'notified');

  const status = answered
    ? formatDuration(elapsedSeconds)
    : call.deliverable
      ? 'Ringing…'
      : toldOnTelegram
        ? 'Told on Telegram'
        : 'Not reachable';

  return (
    <Modal visible animationType="slide" onRequestClose={onHangUp}>
      <SafeAreaView
        style={[styles.container, { backgroundColor: colors.background }]}
      >
        <View style={styles.body}>
          {call.callee.image ? (
            <Image source={{ uri: call.callee.image }} style={styles.avatar} />
          ) : (
            <View
              style={[
                styles.avatar,
                { backgroundColor: colors.primary + '20' },
              ]}
            >
              <Text style={[styles.avatarText, { color: colors.primary }]}>
                {initialsOf(call.callee)}
              </Text>
            </View>
          )}

          <Text style={[styles.name, { color: colors.text }]}>
            {displayName(call.callee)}
          </Text>
          <Text style={[styles.status, { color: colors.textSecondary }]}>
            {status}
          </Text>

          {/* Unreachable is a dead end, not a slow ring: notifications are off
              or no VoIP device is registered. Distinct from quiet hours, and
              not something the caller can override — so say so rather than
              letting them watch a ring that will never land. */}
          {!call.deliverable && !answered && toldOnTelegram && (
            <View
              style={[
                styles.warning,
                { borderColor: colors.textSecondary + '40' },
              ]}
            >
              <Text style={[styles.warningText, { color: colors.textSecondary }]}>
                {t("{name} can't be rung, but was told on Telegram that you called. They can call you back.", { name: displayName(call.callee) })}
              </Text>
            </View>
          )}
          {!call.deliverable && !answered && !toldOnTelegram && (
            <View
              style={[
                styles.warning,
                {
                  backgroundColor: colors.error + '15',
                  borderColor: colors.error + '40',
                },
              ]}
            >
              <TriangleAlert size={16} color={colors.error} />
              <Text style={[styles.warningText, { color: colors.error }]}>
                {t("{name} won't be notified — call notifications are off or no device is registered. They can still join from the app.", { name: displayName(call.callee) })}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.controls}>
          <TouchableOpacity
            style={[
              styles.controlButton,
              {
                backgroundColor: micEnabled ? colors.surface : colors.text,
                borderColor: colors.border,
              },
            ]}
            onPress={onToggleMic}
            activeOpacity={0.7}
            accessibilityLabel={
              micEnabled ? 'Mute microphone' : 'Unmute microphone'
            }
          >
            {micEnabled ? (
              <Mic size={24} color={colors.text} />
            ) : (
              <MicOff size={24} color={colors.background} />
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.controlButton, { backgroundColor: colors.destructive }]}
            onPress={onHangUp}
            activeOpacity={0.7}
            accessibilityLabel="Hang up"
          >
            <PhoneOff size={24} color={colors.destructiveForeground} />
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  body: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xxl,
    gap: spacing.md,
  },
  avatar: {
    width: 112,
    height: 112,
    borderRadius: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    ...typeStyles.display,
  },
  name: {
    ...typeStyles.pageTitle,
    marginTop: spacing.md,
    textAlign: 'center',
  },
  status: {
    ...typeStyles.body,
    fontVariant: ['tabular-nums'],
  },
  warning: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginTop: spacing.lg,
  },
  warningText: {
    ...typeStyles.caption,
    flex: 1,
  },
  controls: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.xl,
    paddingBottom: spacing.xxl,
  },
  controlButton: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
});

export default AudioCallModal;
