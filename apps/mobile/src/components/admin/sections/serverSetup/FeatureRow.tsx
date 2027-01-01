// apps/mobile/src/components/admin/sections/serverSetup/FeatureRow.tsx
//
// One feature of Server Setup on the phone (admin parity M6c), as the web's FeatureRow: its
// name, state and summary; tap to see each setting stacked (the web's two columns don't fit a
// phone): set or not, a lock for secrets, what it does, its value or the route's hint, where it
// comes from, and whether a change needs a redeploy. Half-set-up features open by themselves.

import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { CheckCircle2, ChevronDown, ChevronRight, CircleDashed, ExternalLink, Lock } from 'lucide-react-native';
import type { FeatureStatus } from '@firstline/shared/server-config';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import {
  DOCS,
  SOURCE_TEXT,
  STATE_TEXT,
  varDescription,
  varValueText,
} from '../../../../utils/admin/serverSetup';

export function FeatureRow({ feature }: { feature: FeatureStatus }) {
  const colors = useThemeColors();
  const [open, setOpen] = useState(feature.state === 'partial');
  const stateColor =
    feature.state === 'ready' ? colors.success : feature.state === 'partial' ? colors.warning : colors.textSecondary;
  const Chevron = open ? ChevronDown : ChevronRight;

  return (
    <View style={[styles.box, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`feature-${feature.id}`}>
      <Pressable
        onPress={() => setOpen(o => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${feature.label}: ${STATE_TEXT[feature.state]}`}
        style={styles.head}
      >
        <Chevron size={16} color={colors.textSecondary} style={styles.icon} />
        <View style={styles.flex}>
          <View style={styles.row}>
            <Text style={[styles.bodyStrong, { color: colors.text }]}>{feature.label}</Text>
            <View style={[styles.badge, { backgroundColor: stateColor + '26' }]}>
              <Text style={[styles.caption, { color: colors.text }]}>{STATE_TEXT[feature.state]}</Text>
            </View>
          </View>
          <Text style={[styles.caption, { color: colors.textSecondary }]}>{feature.summary}</Text>
          {feature.state !== 'ready' && feature.id !== 'core' && feature.whenOff ? (
            <Text style={[styles.caption, { color: colors.textSecondary }]}>{`When off: ${feature.whenOff}`}</Text>
          ) : null}
          {feature.missing.length > 0 ? (
            <Text style={[styles.caption, { color: colors.text }]}>{`Missing: ${feature.missing.join(', ')}`}</Text>
          ) : null}
        </View>
      </Pressable>
      {open ? (
        <View style={[styles.vars, { borderTopColor: colors.border }]}>
          {feature.vars.map(v => (
            <View key={v.name} style={styles.varRow} testID={`setting-${v.name}`}>
              <View style={styles.row}>
                {v.set ? (
                  <CheckCircle2 size={14} color={colors.success} />
                ) : (
                  <CircleDashed size={14} color={colors.textSecondary} />
                )}
                <Text style={[styles.code, styles.flex, { color: colors.text }]}>{v.name}</Text>
                {v.secret ? <Lock size={12} color={colors.textSecondary} accessibilityLabel="secret" /> : null}
              </View>
              <Text style={[styles.caption, { color: colors.textSecondary }]}>{varDescription(v)}</Text>
              <View style={styles.row}>
                <Text style={[styles.code, { color: colors.text }]}>{varValueText(v)}</Text>
                <View style={[styles.badge, { backgroundColor: colors.surfaceSecondary }]}>
                  <Text style={[styles.caption, { color: colors.textSecondary }]}>{SOURCE_TEXT[v.source]}</Text>
                </View>
                {v.buildTime ? (
                  <Text style={[styles.caption, { color: colors.textSecondary }]}>changing it needs a redeploy</Text>
                ) : null}
              </View>
            </View>
          ))}
          {feature.docs ? (
            <Pressable
              onPress={() => void Linking.openURL(`${DOCS}${feature.docs}`).catch(() => undefined)}
              accessibilityRole="link"
              style={styles.row}
            >
              <Text style={[styles.caption, styles.link, { color: colors.text }]}>How to set it up</Text>
              <ExternalLink size={12} color={colors.textSecondary} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: borderRadius.lg },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, padding: spacing.md },
  icon: { marginTop: 3 },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs },
  vars: { borderTopWidth: StyleSheet.hairlineWidth, padding: spacing.md, gap: spacing.md },
  varRow: { gap: 2 },
  body: { ...typeStyles.body },
  bodyStrong: { ...typeStyles.bodyStrong },
  caption: { ...typeStyles.caption },
  code: { ...typeStyles.code },
  link: { textDecorationLine: 'underline' },
  badge: { borderRadius: borderRadius.sm, paddingHorizontal: spacing.xs, paddingVertical: 1 },
  flex: { flex: 1 },
});
