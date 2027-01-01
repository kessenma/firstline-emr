// apps/mobile/src/components/admin/sections/profileUpdateRequests/PersonProfileLog.tsx
//
// One person's profile log inside a profile request (admin parity M1b): every account type
// and specialty change and request decision, newest first, with "Show more"
// (GET /api/user-profile-logs/{userId}?limit=&cursor=, utils/profileLog.ts). Closed at first;
// the web's review dialog shows the same log (UserProfileLogViewer). The admin's own changes
// read "by you".

import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ChevronDown, ChevronUp, History } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { useAuth } from '../../../../contexts/AuthContext';
import { spacing, typography } from '../../../../utils/theme';
import { Button } from '../../../ui/Button';
import { getApiUrl } from '../../../../config';
import { storageUtils } from '../../../../utils/storage';
import {
  fetchProfileLogPage,
  initialLogState,
  logRows,
  profileLogReducer,
} from '../../../../utils/profileLog';

interface Props {
  userId: string;
  name: string;
  /** Open at first (the log on its own) or closed (inside the request details). */
  defaultOpen?: boolean;
}

export function PersonProfileLog({ userId, name, defaultOpen = false }: Props) {
  const colors = useThemeColors();
  const viewerId = useAuth().user?.id ?? null;
  const [open, setOpen] = useState(defaultOpen);
  const [state, dispatch] = useReducer(profileLogReducer, initialLogState);
  const loadingRef = useRef(false);

  // Another person: start over.
  useEffect(() => {
    dispatch({ type: 'reset' });
  }, [userId]);

  const load = useCallback(
    async (cursor: string | null) => {
      if (loadingRef.current || !userId) return;
      const token = storageUtils.getToken();
      if (!token) {
        dispatch({ type: 'error', message: 'Sign in again to see the log.' });
        return;
      }
      loadingRef.current = true;
      dispatch({ type: 'start' });
      const result = await fetchProfileLogPage(getApiUrl(), token, userId, cursor);
      loadingRef.current = false;
      if (result.ok) dispatch({ type: 'page', page: result.page, first: cursor === null });
      else dispatch({ type: 'error', message: result.message });
    },
    [userId],
  );

  useEffect(() => {
    if (open && !state.loaded && !state.loading && !state.error) void load(null);
  }, [open, state.loaded, state.loading, state.error, load]);

  const rows = logRows(state.entries, viewerId);

  return (
    <View style={styles.section}>
      <TouchableOpacity
        style={styles.header}
        onPress={() => setOpen(v => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Profile log of ${name}`}
      >
        <History size={18} color={colors.primary} />
        <Text style={[styles.title, { color: colors.text }]}>Profile log</Text>
        {open ? (
          <ChevronUp size={20} color={colors.textSecondary} />
        ) : (
          <ChevronDown size={20} color={colors.textSecondary} />
        )}
      </TouchableOpacity>

      {open && (
        <View>
          <Text style={[styles.muted, { color: colors.textSecondary }]}>
            Every change to this person's profile, including approved and declined requests.
          </Text>
          {rows.map(row => (
            <View key={row.id} style={[styles.entry, { borderTopColor: colors.border }]}>
              <Text style={[styles.when, { color: colors.textSecondary }]}>{row.when}</Text>
              {row.lines.map((line, i) => (
                <Text key={i} style={[styles.line, { color: colors.text }]}>
                  {line}
                </Text>
              ))}
            </View>
          ))}
          {state.loaded && rows.length === 0 && !state.error ? (
            <Text style={[styles.muted, { color: colors.textSecondary }]}>No changes yet.</Text>
          ) : null}
          {state.error ? (
            <View style={styles.footer}>
              <Text style={[styles.error, { color: colors.error }]}>{state.error}</Text>
              <Button variant="outline" size="sm" onPress={() => void load(state.loaded ? state.nextCursor : null)}>
                Try again
              </Button>
            </View>
          ) : null}
          {state.loading ? <ActivityIndicator color={colors.primary} style={styles.spinner} /> : null}
          {!state.loading && !state.error && state.nextCursor ? (
            <View style={styles.footer}>
              <Button variant="outline" size="sm" onPress={() => void load(state.nextCursor)}>
                Show more
              </Button>
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

const sm = typography.fontSize.sm;
const base = typography.fontSize.base;

const styles = StyleSheet.create({
  section: {
    marginBottom: spacing.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
  },
  title: {
    flex: 1,
    fontSize: base,
    lineHeight: Math.round(base * 1.25),
    fontWeight: typography.fontWeight.bold,
  },
  entry: {
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 2,
  },
  when: {
    fontSize: sm,
    lineHeight: Math.round(sm * 1.25),
  },
  line: {
    fontSize: base,
    lineHeight: Math.round(base * 1.25),
  },
  muted: {
    fontSize: sm,
    lineHeight: Math.round(sm * 1.25),
    paddingVertical: spacing.xs,
  },
  error: {
    fontSize: sm,
    lineHeight: Math.round(sm * 1.25),
  },
  footer: {
    paddingTop: spacing.sm,
    gap: spacing.xs,
    alignItems: 'flex-start',
  },
  spinner: {
    paddingVertical: spacing.sm,
  },
});
