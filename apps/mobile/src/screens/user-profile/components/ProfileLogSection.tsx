// apps/mobile/src/screens/user-profile/components/ProfileLogSection.tsx
// The Profile screen's history of profile changes: collapsed by default (it can get long),
// loads the newest entries when first opened and older ones with "Show more".
import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ChevronDown, ChevronUp, History } from 'lucide-react-native';
import { useTheme } from '../../../contexts/ThemeContext';
import type { Theme } from '../../../utils/theme';
import { Button } from '../../../components/ui/Button';
import { getApiUrl } from '../../../config';
import { TokenStorage } from '../../../services/TokenStorage';
import {
  fetchProfileLogPage,
  initialLogState,
  logRows,
  profileLogReducer,
} from '../../../utils/profileLog';

interface Props {
  userId: string;
  /** Changes when something on the screen wrote to the log (reloads an open section). */
  refreshKey?: number;
}

export function ProfileLogSection({ userId, refreshKey = 0 }: Props) {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const [open, setOpen] = useState(false);
  const [state, dispatch] = useReducer(profileLogReducer, initialLogState);
  const loadingRef = useRef(false);

  const load = useCallback(
    async (cursor: string | null) => {
      if (loadingRef.current || !userId) return;
      const token = TokenStorage.getAuthToken();
      if (!token) {
        dispatch({ type: 'error', message: 'Sign in again to see your history.' });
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

  // First open loads the newest page.
  useEffect(() => {
    if (open && !state.loaded && !state.loading && !state.error) void load(null);
  }, [open, state.loaded, state.loading, state.error, load]);

  // Something on the screen wrote to the log: start over (now if open, else on next open).
  const firstKey = useRef(refreshKey);
  useEffect(() => {
    if (refreshKey === firstKey.current) return;
    firstKey.current = refreshKey;
    dispatch({ type: 'reset' });
  }, [refreshKey]);

  const rows = logRows(state.entries, userId);

  return (
    <View style={styles.section}>
      <TouchableOpacity
        style={styles.header}
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel="Profile history"
        testID="profile-log-toggle"
      >
        <View style={styles.headerLeft}>
          <History size={18} color={theme.colors.primary} />
          <Text style={styles.title}>Profile history</Text>
        </View>
        {open ? (
          <ChevronUp size={20} color={theme.colors.textSecondary} />
        ) : (
          <ChevronDown size={20} color={theme.colors.textSecondary} />
        )}
      </TouchableOpacity>

      {open && (
        <View style={styles.body} testID="profile-log-body">
          {rows.map((row) => (
            <View key={row.id} style={styles.entry}>
              <Text style={styles.when}>{row.when}</Text>
              {row.lines.map((line, i) => (
                <Text key={i} style={styles.line}>
                  {line}
                </Text>
              ))}
            </View>
          ))}
          {state.loaded && rows.length === 0 && !state.error && (
            <Text style={styles.muted}>No changes yet.</Text>
          )}
          {state.error && (
            <View style={styles.footer}>
              <Text style={styles.error}>{state.error}</Text>
              <Button
                variant="outline"
                size="sm"
                onPress={() => void load(state.loaded ? state.nextCursor : null)}
              >
                Try again
              </Button>
            </View>
          )}
          {state.loading && <ActivityIndicator color={theme.colors.primary} style={styles.spinner} />}
          {!state.loading && !state.error && state.nextCursor && (
            <View style={styles.footer}>
              <Button
                variant="outline"
                size="sm"
                onPress={() => void load(state.nextCursor)}
                testID="profile-log-more"
              >
                Show more
              </Button>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const createStyles = (theme: Theme) => {
  const sm = theme.typography.fontSize.sm;
  const base = theme.typography.fontSize.base;
  return StyleSheet.create({
    section: {
      marginBottom: theme.spacing.base,
      backgroundColor: theme.colors.surface,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: theme.spacing.lg,
      paddingVertical: theme.spacing.base,
      minHeight: 48,
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    title: {
      fontSize: theme.typography.fontSize.md,
      lineHeight: Math.round(theme.typography.fontSize.md * 1.25),
      fontWeight: theme.typography.fontWeight.semibold,
      color: theme.colors.text,
    },
    body: {
      paddingHorizontal: theme.spacing.lg,
      paddingBottom: theme.spacing.base,
    },
    entry: {
      paddingVertical: theme.spacing.sm,
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
      gap: 2,
    },
    when: {
      fontSize: sm,
      lineHeight: Math.round(sm * 1.25),
      color: theme.colors.textSecondary,
    },
    line: {
      fontSize: base,
      lineHeight: Math.round(base * 1.25),
      color: theme.colors.text,
    },
    muted: {
      fontSize: sm,
      lineHeight: Math.round(sm * 1.25),
      color: theme.colors.textSecondary,
      paddingVertical: theme.spacing.sm,
    },
    error: {
      fontSize: sm,
      lineHeight: Math.round(sm * 1.25),
      color: theme.colors.error,
    },
    footer: {
      paddingTop: theme.spacing.sm,
      gap: theme.spacing.xs,
      alignItems: 'flex-start',
    },
    spinner: {
      paddingVertical: theme.spacing.sm,
    },
  });
};
