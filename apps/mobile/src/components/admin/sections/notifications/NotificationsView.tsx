// apps/mobile/src/components/admin/sections/notifications/NotificationsView.tsx
//
// Admin › Notifications on the phone: everything the web's section has (Kyle, Q4;
// docs/features/admin-parity M2), one part at a time under tabs that wrap, so all six show on a
// phone at once (D13):
// - Send: the whole send form (description, action address, links, pictures)
// - Sent: the notices already sent, from the phone's synced copy
// - Central, By person: the server's notification lists, with filters and paging
// - Push status, Devices: push monitoring and the registered phones
// The last four read the server and say so when there is no connection (D6). On a demo the two
// push parts show what they do instead (shared demoSections, D4), as on the web.

import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { demoAdminPartDescription } from '@firstline/shared/admin';
import { useIsDemo } from '../../../../hooks/useOrgProfile';
import { useSecureScreen } from '../../../../hooks/useSecureScreen';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { useNotificationsViewModel } from '../../../../viewModels/admin/useNotificationsViewModel';
import { useCentralNotificationsViewModel } from '../../../../viewModels/admin/useCentralNotificationsViewModel';
import { useAdminUserNotificationsViewModel } from '../../../../viewModels/admin/useAdminUserNotificationsViewModel';
import { usePushMonitorViewModel } from '../../../../viewModels/admin/usePushMonitorViewModel';
import { usePushDevicesViewModel } from '../../../../viewModels/admin/usePushDevicesViewModel';
import { DemoSectionNote } from '../../shared';
import { SendNoticeForm } from './SendNoticeForm';
import { SentNoticesList } from './SentNoticesList';
import { CentralNotificationsPanel } from './CentralNotificationsPanel';
import { UserNotificationsPanel } from './UserNotificationsPanel';
import { PushMonitorPanel } from './PushMonitorPanel';
import { PushDevicesPanel } from './PushDevicesPanel';

export type NotificationsPart = 'send' | 'sent' | 'central' | 'people' | 'push-status' | 'devices';

export const NOTIFICATION_PARTS: { value: NotificationsPart; label: string }[] = [
  { value: 'send', label: 'Send' },
  { value: 'sent', label: 'Sent' },
  { value: 'central', label: 'Central' },
  { value: 'people', label: 'By person' },
  { value: 'push-status', label: 'Push status' },
  { value: 'devices', label: 'Devices' },
];

/** The parts whose lists can name patients (D11). */
const PARTS_WITH_PATIENT_NAMES: readonly NotificationsPart[] = ['central', 'people'];

export function NotificationsView({ initialPart = 'send' }: { initialPart?: NotificationsPart }) {
  const [part, setPart] = useState<NotificationsPart>(initialPart);
  const isDemo = useIsDemo();
  const pushMonitoringNote = isDemo ? demoAdminPartDescription('notifications/push-monitoring') : null;
  const pushDevicesNote = isDemo ? demoAdminPartDescription('notifications/push-devices') : null;

  // Each view model lives here so a part keeps its filters and form when another tab is
  // opened; the server parts read only while their tab shows.
  const notices = useNotificationsViewModel();
  const central = useCentralNotificationsViewModel(part === 'central');
  const people = useAdminUserNotificationsViewModel(part === 'people');
  const monitor = usePushMonitorViewModel(part === 'push-status' && !pushMonitoringNote);
  const devices = usePushDevicesViewModel(part === 'devices' && !pushDevicesNote);

  useSecureScreen(PARTS_WITH_PATIENT_NAMES.includes(part));
  const colors = useThemeColors();

  return (
    <View style={styles.container}>
      <View style={styles.tabs} accessibilityRole="tablist">
        {NOTIFICATION_PARTS.map(p => {
          const selected = p.value === part;
          return (
            <TouchableOpacity
              key={p.value}
              onPress={() => setPart(p.value)}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              style={[
                styles.tab,
                {
                  backgroundColor: selected ? colors.primary : colors.surface,
                  borderColor: selected ? colors.primary : colors.border,
                },
              ]}
            >
              <Text style={[typeStyles.label, { color: selected ? colors.textInverse : colors.text }]}>{p.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <View style={styles.part}>
        {part === 'send' ? <SendNoticeForm vm={notices} /> : null}
        {part === 'sent' ? <SentNoticesList vm={notices} /> : null}
        {part === 'central' ? <CentralNotificationsPanel vm={central} /> : null}
        {part === 'people' ? <UserNotificationsPanel vm={people} /> : null}
        {part === 'push-status' ? (
          pushMonitoringNote ? <DemoSectionNote description={pushMonitoringNote} /> : <PushMonitorPanel vm={monitor} />
        ) : null}
        {part === 'devices' ? (
          pushDevicesNote ? <DemoSectionNote description={pushDevicesNote} /> : <PushDevicesPanel vm={devices} />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingTop: spacing.sm,
  },
  tabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginHorizontal: spacing.base,
  },
  tab: {
    borderWidth: 1,
    borderRadius: borderRadius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 36,
    justifyContent: 'center',
  },
  part: {
    marginTop: spacing.md,
  },
});
