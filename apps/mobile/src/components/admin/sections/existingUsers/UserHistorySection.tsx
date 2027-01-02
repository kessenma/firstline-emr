// apps/mobile/src/components/admin/sections/existingUsers/UserHistorySection.tsx
// The person sheet's two histories, closed until opened (they can be long): the profile log
// (GET /api/user-profile-logs/{id}, the same lines as the web and the Profile screen) and the
// person's calls (GET /api/calls/user/{id}, as the web's admin edit shows them). Each loads its
// newest page when first opened and older ones with "Show more".
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ChevronDown, ChevronUp, History, Phone } from 'lucide-react-native';
import {
  displayName,
  formatCallTime,
  formatDuration,
  isMissedCall,
} from '@firstline/shared/calls';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { Button } from '../../../ui/Button';
import { logRows, type ProfileLogState } from '../../../../utils/profileLog';
import type { CallHistoryState } from '../../../../viewModels/admin/useExistingUserDetailsViewModel';
import { SheetEmpty, SheetError, SheetLoading } from './SheetStates';

function Collapsible({
  title,
  icon,
  open,
  onToggle,
  testID,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  open: boolean;
  onToggle: () => void;
  testID: string;
  children: React.ReactNode;
}) {
  const colors = useThemeColors();
  return (
    <View style={[styles.block, { borderTopColor: colors.border }]}>
      <TouchableOpacity
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={title}
        testID={testID}
        style={styles.header}
      >
        <View style={styles.headerLeft}>
          {icon}
          <Text style={[typeStyles.bodyStrong, { color: colors.text }]}>{title}</Text>
        </View>
        {open ? (
          <ChevronUp size={20} color={colors.textSecondary} />
        ) : (
          <ChevronDown size={20} color={colors.textSecondary} />
        )}
      </TouchableOpacity>
      {open && <View style={styles.body}>{children}</View>}
    </View>
  );
}

export function ProfileHistory({
  log,
  viewerId,
  onLoad,
}: {
  log: ProfileLogState;
  viewerId: string | null;
  onLoad: (cursor: string | null) => void;
}) {
  const colors = useThemeColors();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open && !log.loaded && !log.loading && !log.error) onLoad(null);
  }, [open, log.loaded, log.loading, log.error, onLoad]);
  const rows = logRows(log.entries, viewerId);
  return (
    <Collapsible
      title="Profile history"
      icon={<History size={18} color={colors.primary} />}
      open={open}
      onToggle={() => setOpen((v) => !v)}
      testID="user-profile-history"
    >
      {rows.map((row) => (
        <View key={row.id} style={[styles.entry, { borderTopColor: colors.border }]}>
          <Text style={[typeStyles.caption, { color: colors.textSecondary }]}>{row.when}</Text>
          {row.lines.map((line, i) => (
            <Text key={i} style={[typeStyles.body, { color: colors.text }]}>
              {line}
            </Text>
          ))}
        </View>
      ))}
      {log.loaded && rows.length === 0 && !log.error && <SheetEmpty message="No changes yet." />}
      {log.error && <SheetError message={log.error} onRetry={() => onLoad(log.loaded ? log.nextCursor : null)} />}
      {log.loading && <SheetLoading label="Loading history..." />}
      {!log.loading && !log.error && log.nextCursor && (
        <Button variant="outline" size="sm" onPress={() => onLoad(log.nextCursor)}>
          Show more
        </Button>
      )}
    </Collapsible>
  );
}

export function CallHistory({
  calls,
  onLoad,
}: {
  calls: CallHistoryState;
  onLoad: (cursor: string | null) => void;
}) {
  const colors = useThemeColors();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open && !calls.loaded && !calls.loading && !calls.error) onLoad(null);
  }, [open, calls.loaded, calls.loading, calls.error, onLoad]);
  return (
    <Collapsible
      title="Call history"
      icon={<Phone size={18} color={colors.primary} />}
      open={open}
      onToggle={() => setOpen((v) => !v)}
      testID="user-call-history"
    >
      {calls.calls.map((call) => {
        const other = call.counterparties[0];
        const extra = call.counterparties.length - 1;
        const missed = isMissedCall(call);
        const who = other ? displayName(other) : 'Unknown';
        const parts = [
          `${call.direction === 'incoming' ? 'Incoming' : 'Outgoing'}, ${call.status}`,
          formatCallTime(call.startedAt),
        ];
        if (call.durationSeconds != null && call.durationSeconds > 0) parts.push(formatDuration(call.durationSeconds));
        return (
          <View key={call.callId} style={[styles.entry, { borderTopColor: colors.border }]}>
            <Text style={[typeStyles.bodyStrong, { color: colors.text }]}>
              {extra > 0 ? `${who} +${extra}` : who}
            </Text>
            <Text style={[typeStyles.caption, { color: missed ? colors.error : colors.textSecondary }]}>
              {parts.join(' · ')}
            </Text>
          </View>
        );
      })}
      {calls.loaded && calls.calls.length === 0 && !calls.error && <SheetEmpty message="No calls yet." />}
      {calls.error && <SheetError message={calls.error} onRetry={() => onLoad(calls.loaded ? calls.nextCursor : null)} />}
      {calls.loading && <SheetLoading label="Loading calls..." />}
      {!calls.loading && !calls.error && calls.nextCursor && (
        <Button variant="outline" size="sm" onPress={() => onLoad(calls.nextCursor)}>
          Show more
        </Button>
      )}
    </Collapsible>
  );
}

const styles = StyleSheet.create({
  block: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.base,
    minHeight: 48,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  body: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.base,
    alignItems: 'stretch',
  },
  entry: {
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 2,
  },
});
