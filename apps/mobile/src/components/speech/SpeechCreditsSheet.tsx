// apps/mobile/src/components/speech/SpeechCreditsSheet.tsx
// Docs: https://docs.firstline.care/about/sources-and-credits/
// Credits for TinyASR, shown from the credit line under dictation and on the speech pack: who
// made the engine, its models and Silero VAD, their licences and the full Apache 2.0 and MIT
// texts (both ask that their text goes with copies we hand out; the app is one). Next to them,
// the note model's credits (Gemma 4 E2B and LiteRT-LM, Google, Apache 2.0), also opened from the
// Note sorting row in Model downloads. A plain RN
// Modal, so it opens from inside a bottom sheet without nesting sheets. Strings:
// utils/speech/tinyAsrCredits.ts, utils/onDeviceLlm/noteModelCredits.ts.

import React from 'react';
import { Linking, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { useThemeColors } from '../../contexts/ThemeContext';
import { spacing, borderRadius } from '../../utils/theme';
import { typeStyles } from '../../theme/typography';
import { APACHE_LICENCE_2_0 } from '../../utils/speech/apacheLicence';
import {
  CC_BY_NOTE,
  MIT_LICENCE_SILERO,
  reflowLicence,
  TINYASR_CREDITS,
  TINYASR_CREDITS_SHEET,
} from '../../utils/speech/tinyAsrCredits';
import {
  NOTE_MODEL_CREDITS,
  NOTE_MODEL_CREDITS_HEADING,
  NOTE_MODEL_CREDITS_INTRO,
} from '../../utils/onDeviceLlm/noteModelCredits';

interface Props {
  visible: boolean;
  onClose: () => void;
}

function openLink(url: string) {
  Linking.openURL(url).catch(() => undefined);
}

export const SpeechCreditsSheet: React.FC<Props> = ({ visible, onClose }) => {
  const colors = useThemeColors();
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaProvider>
        <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
              {TINYASR_CREDITS_SHEET.title}
            </Text>
            <TouchableOpacity
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={TINYASR_CREDITS_SHEET.close}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <X size={22} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.content}>
            <Text style={[styles.body, { color: colors.text }]}>{TINYASR_CREDITS_SHEET.intro}</Text>
            {TINYASR_CREDITS.map((row) => (
              <View
                key={row.part}
                style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Text style={[styles.part, { color: colors.text }]}>{row.part}</Text>
                <Text style={[styles.caption, { color: colors.textSecondary }]}>{row.whose}</Text>
                <Text style={[styles.caption, { color: colors.textSecondary }]}>Licence: {row.licence}</Text>
                <TouchableOpacity onPress={() => openLink(row.siteUrl)} accessibilityRole="link">
                  <Text style={[styles.link, { color: colors.primary }]}>{row.siteLabel}</Text>
                </TouchableOpacity>
              </View>
            ))}
            <Text style={[styles.caption, { color: colors.textSecondary }]}>
              {TINYASR_CREDITS_SHEET.noEndorsement} {TINYASR_CREDITS_SHEET.linksNote}
            </Text>
            <Text style={[styles.heading, { color: colors.text }]}>{NOTE_MODEL_CREDITS_HEADING}</Text>
            <Text style={[styles.body, { color: colors.text }]}>{NOTE_MODEL_CREDITS_INTRO}</Text>
            {NOTE_MODEL_CREDITS.map((row) => (
              <View
                key={row.part}
                style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Text style={[styles.part, { color: colors.text }]}>{row.part}</Text>
                <Text style={[styles.caption, { color: colors.textSecondary }]}>{row.whose}</Text>
                <Text style={[styles.caption, { color: colors.textSecondary }]}>Licence: {row.licence}</Text>
                <TouchableOpacity onPress={() => openLink(row.siteUrl)} accessibilityRole="link">
                  <Text style={[styles.link, { color: colors.primary }]}>{row.siteLabel}</Text>
                </TouchableOpacity>
              </View>
            ))}
            <Text style={[styles.heading, { color: colors.text }]}>{TINYASR_CREDITS_SHEET.licenceHeading}</Text>
            <Text style={[styles.caption, { color: colors.textSecondary }]}>{CC_BY_NOTE}</Text>
            <Text style={[styles.licence, { color: colors.textSecondary, borderColor: colors.border }]}>
              {reflowLicence(MIT_LICENCE_SILERO)}
            </Text>
            <Text style={[styles.licence, { color: colors.textSecondary, borderColor: colors.border }]}>
              {reflowLicence(APACHE_LICENCE_2_0)}
            </Text>
          </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { ...typeStyles.cardTitle, flex: 1 },
  content: { padding: spacing.lg, gap: spacing.md },
  body: { ...typeStyles.body },
  card: { borderWidth: 1, borderRadius: borderRadius.md, padding: spacing.md, gap: 2 },
  part: { ...typeStyles.bodyStrong },
  caption: { ...typeStyles.caption },
  link: { ...typeStyles.caption, textDecorationLine: 'underline', marginTop: 2 },
  heading: { ...typeStyles.cardTitle, marginTop: spacing.sm },
  licence: {
    ...typeStyles.caption,
    borderWidth: 1,
    borderRadius: borderRadius.sm,
    padding: spacing.sm,
  },
});

export default SpeechCreditsSheet;
