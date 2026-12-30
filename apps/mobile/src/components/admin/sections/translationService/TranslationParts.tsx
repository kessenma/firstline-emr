// apps/mobile/src/components/admin/sections/translationService/TranslationParts.tsx
//
// The parts of Admin › Translation Service the phone lacked (admin-parity M5a): the
// service's configuration, the models' download progress, the details tab and the sample
// phrases, as on the web (sections/translation-service/). Filled from the service's health
// answer (fields it sends since admin-api-fixes P2); empty until that service is redeployed.

import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Download, Info, Settings, SlidersHorizontal } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { SYSTEM_MONO_FAMILY } from '../../../../theme/typography';
import {
  configRows,
  downloadRows,
  isDownloading,
  SAMPLE_PHRASES,
  type Direction,
  type DownloadProgress,
  type TranslationConfig,
} from '../../../../utils/admin/translationAdmin';
import { Button } from '../../../ui/Button';
import { PartCard, partStyles } from '../notifications/NotificationParts';

export function ConfigCard({ config }: { config: TranslationConfig }) {
  const colors = useThemeColors();
  return (
    <PartCard title="Configuration" icon={SlidersHorizontal}>
      {configRows(config).map(row => (
        <View key={row.label} style={partStyles.row} accessible accessibilityLabel={`${row.label}: ${row.value}`}>
          <Text style={[partStyles.body, styles.grow, { color: colors.textSecondary }]}>{row.label}</Text>
          <Text style={[partStyles.strong, { color: colors.text }]}>{row.value}</Text>
        </View>
      ))}
    </PartCard>
  );
}

export function DownloadCard({ progress }: { progress: DownloadProgress }) {
  const colors = useThemeColors();
  const rows = downloadRows(progress);
  return (
    <PartCard title="Model downloads" icon={Download}>
      {rows.map(row => (
        <View key={row.key} style={styles.download} accessible accessibilityLabel={`${row.label}: ${row.statusWord}`}>
          <View style={partStyles.row}>
            <Text style={[partStyles.strong, styles.grow, { color: colors.text }]}>{row.label}</Text>
            <Text
              style={[
                partStyles.smallStrong,
                { color: row.status === 'error' ? colors.error : row.status === 'completed' ? colors.success : colors.text },
              ]}
            >
              {row.statusWord}
            </Text>
          </View>
          {row.sizeText ? (
            <Text style={[partStyles.small, { color: colors.textSecondary }]}>{row.sizeText}</Text>
          ) : null}
          {row.status === 'downloading' || row.status === 'completed' ? (
            <View style={[styles.bar, { backgroundColor: colors.border }]}>
              <View
                style={[
                  styles.barFill,
                  {
                    width: `${row.percent}%`,
                    backgroundColor: row.status === 'completed' ? colors.success : colors.primary,
                  },
                ]}
              />
            </View>
          ) : null}
          {row.error ? (
            <Text style={[partStyles.small, { color: colors.error }]}>{`Error: ${row.error}`}</Text>
          ) : null}
        </View>
      ))}
      {isDownloading(progress) ? (
        <Text style={[partStyles.small, { color: colors.textSecondary }]}>
          Models download once when the service starts. Translation works when both are downloaded.
        </Text>
      ) : null}
    </PartCard>
  );
}

/** The web's quick test buttons: tap one to put its text in the box. */
export function SamplePhrases({ direction, onPick }: { direction: Direction; onPick: (text: string) => void }) {
  const colors = useThemeColors();
  return (
    <View style={styles.samples}>
      {SAMPLE_PHRASES[direction].map(p => (
        <TouchableOpacity
          key={p.text}
          onPress={() => onPick(p.text)}
          accessibilityRole="button"
          accessibilityLabel={`Use sample: ${p.label}`}
          style={[styles.sample, { borderColor: colors.border, backgroundColor: colors.background }]}
        >
          <Text style={[partStyles.small, { color: colors.text }]}>{p.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const TIPS: { title: string; steps: string[] }[] = [
  {
    title: 'Service not responding',
    steps: [
      'Check the translation service container is running',
      'Check TRANSLATION_SERVICE_URL on the web server',
      'Read the translation service logs',
    ],
  },
  {
    title: 'Models not loaded',
    steps: [
      'Wait for the model downloads to finish (Overview)',
      'Check the service has enough memory and disk',
    ],
  },
  {
    title: 'Slow translations',
    steps: ['Check the cache hit rate (Overview)', 'Look at the service resource use'],
  },
];

export function DetailsPart({
  timestamp,
  health,
}: {
  timestamp: string | null;
  health: unknown;
}) {
  const colors = useThemeColors();
  const [showRaw, setShowRaw] = useState(false);
  return (
    <>
      <PartCard
        title="Service configuration"
        icon={Info}
        note="The app reaches the translation service through this server, never directly."
      >
        <View style={styles.detailRow}>
          <Text style={[partStyles.small, { color: colors.textSecondary }]}>Reached through</Text>
          <Text style={[styles.mono, { color: colors.text, backgroundColor: colors.background }]} selectable>
            /api/translation/health, /api/translate
          </Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={[partStyles.small, { color: colors.textSecondary }]}>Service key</Text>
          <Text style={[partStyles.body, { color: colors.text }]}>Kept on the server (not shown in the app)</Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={[partStyles.small, { color: colors.textSecondary }]}>Last health check</Text>
          <Text style={[partStyles.body, { color: colors.text }]}>
            {timestamp ? new Date(timestamp).toLocaleString() : 'No answer from the service yet'}
          </Text>
        </View>
      </PartCard>
      <PartCard
        title="Advanced information"
        icon={Settings}
        right={
          <Button variant="ghost" size="sm" onPress={() => setShowRaw(s => !s)}>
            {showRaw ? 'Hide' : 'Show'}
          </Button>
        }
      >
        {showRaw ? (
          <Text style={[styles.mono, { color: colors.text, backgroundColor: colors.background }]} selectable>
            {health ? JSON.stringify(health, null, 2) : 'No data available'}
          </Text>
        ) : (
          <Text style={[partStyles.small, { color: colors.textSecondary }]}>The raw health answer.</Text>
        )}
        {TIPS.map(group => (
          <View key={group.title} style={styles.detailRow}>
            <Text style={[partStyles.strong, { color: colors.text }]}>{group.title}</Text>
            {group.steps.map((step, i) => (
              <Text key={step} style={[partStyles.small, { color: colors.textSecondary }]}>{`${i + 1}. ${step}`}</Text>
            ))}
          </View>
        ))}
      </PartCard>
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  download: { gap: spacing.xs },
  bar: { height: 6, borderRadius: borderRadius.full, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: borderRadius.full },
  samples: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  sample: {
    borderWidth: 1,
    borderRadius: borderRadius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 36,
    justifyContent: 'center',
  },
  detailRow: { gap: spacing.xxs },
  mono: {
    fontFamily: SYSTEM_MONO_FAMILY,
    fontSize: 13,
    lineHeight: 18,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.sm,
  },
});
