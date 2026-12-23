// apps/mobile/src/components/patient-chart/anesthesia/EmergencyManualViewer.tsx
// The Stanford Emergency Manual, open (plan D19): Stanford's own PDF, full screen, from the
// file inside the app, so it opens with no connection. Above the pages it says whose manual
// this is, its edition and licence, and that it is not part of Firstline's record.
//
// It is a `Modal`, like the chart's media viewer: its own window over the screen it was opened
// from, which stays mounted underneath as it was. Closing
// (the Close button, or Android's Back) only takes the window away. Nothing is charted here,
// nothing links from the record into a page, and there is no sound.
//
// The reader finds their way with what the PDF itself carries: its contents page (page 1) and
// its own links from page to page, plus scrolling and pinch to zoom. The app adds a way back
// to the contents page, and nothing else: no list of the manual's events, no search over its
// text (its licence allows no derivative). It shows no page count either: the manual numbers
// its events, not its pages, and a second number above it would be mistaken for those.
//
// Loaded only when the manual is opened (EmergencyManualEntry), so screens that merely show
// the button do not load the PDF library.
import React, { useEffect, useRef, useState } from 'react';
import { Linking, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import Pdf, { type PdfRef } from 'react-native-pdf';
import { PrivacyCover } from '../../PrivacyCover';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { emergencyManualSource, type ManualSource } from '../../../services/emergencyManualFile';
import {
  EMERGENCY_MANUAL,
  EMERGENCY_MANUAL_CREDIT,
  EMERGENCY_MANUAL_CREDITS,
  EMERGENCY_MANUAL_LABEL,
  EMERGENCY_MANUAL_LICENCE_LINE,
  EMERGENCY_MANUAL_NOT_OURS,
  EMERGENCY_MANUAL_UNAVAILABLE,
  isWebLink,
  manualStartPage,
} from '../../../utils/anesthesia/emergencyManual';
import { said } from '../../../utils/anesthesia/reader';
import { CHROME_MAX_FONT_SCALE } from '../../../utils/textScale';
import { spacing, typography } from '../../../utils/theme';
import { BigButton } from './parts';

/** The file is looked up once per opening: found, not there, or still being looked up. */
type Found = { state: 'looking' } | { state: 'ready'; source: ManualSource } | { state: 'missing' };

function openInBrowser(url: string): void {
  Linking.openURL(url).catch(() => undefined);
}

export const EmergencyManualViewer: React.FC<{
  /** The page to open on: the one last read from this screen, else the first. */
  startPage?: number | null;
  /** Told each page the reader lands on, so the next opening starts there. */
  onPage?: (page: number) => void;
  onClose: () => void;
}> = ({ startPage, onPage, onClose }) => {
  const colors = useThemeColors();
  const pdf = useRef<PdfRef>(null);
  const [found, setFound] = useState<Found>({ state: 'looking' });
  // Fixed for this opening: the viewer jumps whenever this number changes.
  const [openOn] = useState(() => manualStartPage(startPage));
  const [creditsOpen, setCreditsOpen] = useState(false);

  useEffect(() => {
    let current = true;
    emergencyManualSource()
      .then((source) => {
        if (current) setFound(source ? { state: 'ready', source } : { state: 'missing' });
      })
      .catch(() => {
        if (current) setFound({ state: 'missing' });
      });
    return () => {
      current = false;
    };
  }, []);

  // The PDF view places the page while this window is still sliding in, and on an iPhone that
  // leaves the top of the page cut off: the first lines of the contents page were hidden. So
  // the page is asked for once more when both are true: the window is in place and the file
  // has loaded.
  const shown = useRef(openOn);
  const loaded = useRef(false);
  const inPlace = useRef(false);
  const realign = () => {
    if (loaded.current && inPlace.current) pdf.current?.setPage(shown.current);
  };

  const landedOn = (next: number) => {
    shown.current = next;
    onPage?.(next);
  };

  /** Android's Back: out of the credits first, then out of the manual. */
  const back = () => (creditsOpen ? setCreditsOpen(false) : onClose());

  return (
    <Modal
      visible
      animationType="slide"
      onRequestClose={back}
      onShow={() => {
        inPlace.current = true;
        realign();
      }}
      statusBarTranslucent
    >
      <SafeAreaProvider>
        <SafeAreaView
          style={[styles.safe, { backgroundColor: colors.background }]}
          edges={['top', 'left', 'right', 'bottom']}
          testID="emergency-manual-viewer"
        >
          {/* Inside the safe area: the credits, when open, cover this and nothing beyond it. */}
          <View style={styles.inside}>
            <View
              style={styles.inside}
              accessibilityElementsHidden={creditsOpen}
              importantForAccessibility={creditsOpen ? 'no-hide-descendants' : 'auto'}
            >
              <View style={[styles.header, { borderBottomColor: colors.border }]}>
                <TouchableOpacity
                  onPress={onClose}
                  style={styles.close}
                  accessibilityRole="button"
                  accessibilityLabel="Close the manual"
                  testID="emergency-manual-close"
                >
                  <X size={28} color={colors.text} />
                </TouchableOpacity>
                <Text
                  style={[styles.title, { color: colors.text }]}
                  accessibilityRole="header"
                  maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
                >
                  {said(EMERGENCY_MANUAL_LABEL)}
                </Text>
                <BigButton
                  label="Contents"
                  variant="outline"
                  compact
                  disabled={found.state !== 'ready'}
                  onPress={() => pdf.current?.setPage(1)}
                  testID="emergency-manual-contents"
                />
              </View>

              <View
                style={[styles.credit, { backgroundColor: colors.surfaceSecondary, borderBottomColor: colors.border }]}
                testID="emergency-manual-attribution"
              >
                <View style={styles.creditText}>
                  <Text style={[styles.creditMain, { color: colors.text }]} maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}>
                    {EMERGENCY_MANUAL_CREDIT}
                  </Text>
                  <Text style={[styles.creditLine, { color: colors.text }]} maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}>
                    {EMERGENCY_MANUAL_LICENCE_LINE}
                  </Text>
                  <Text style={[styles.creditLine, { color: colors.text }]} maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}>
                    {said(EMERGENCY_MANUAL_NOT_OURS)}
                  </Text>
                </View>
                <BigButton
                  label={said(EMERGENCY_MANUAL_CREDITS.open)}
                  variant="outline"
                  compact
                  onPress={() => setCreditsOpen(true)}
                  testID="emergency-manual-open-credits"
                />
              </View>

              <View style={[styles.body, { backgroundColor: colors.surfaceTertiary }]}>
                {found.state === 'ready' ? (
                  <Pdf
                    ref={pdf}
                    source={found.source}
                    page={openOn}
                    // The whole width of the phone for the page; pinch for more.
                    fitPolicy={0}
                    minScale={1}
                    maxScale={4}
                    trustAllCerts={false}
                    style={[styles.pdf, { backgroundColor: colors.surfaceTertiary }]}
                    onLoadComplete={() => {
                      loaded.current = true;
                      requestAnimationFrame(realign);
                    }}
                    onPageChanged={landedOn}
                    onPressLink={(url) => {
                      if (isWebLink(url)) openInBrowser(url);
                    }}
                    onError={() => setFound({ state: 'missing' })}
                  />
                ) : (
                  <View style={styles.center}>
                    <Text
                      style={[styles.message, { color: colors.text }]}
                      accessibilityRole={found.state === 'missing' ? 'alert' : undefined}
                      testID={found.state === 'missing' ? 'emergency-manual-unavailable' : 'emergency-manual-opening'}
                    >
                      {found.state === 'missing' ? EMERGENCY_MANUAL_UNAVAILABLE : 'Opening the manual…'}
                    </Text>
                  </View>
                )}
              </View>
            </View>

            {creditsOpen ? (
              <View style={[styles.credits, { backgroundColor: colors.background }]} testID="emergency-manual-credits">
                <ScrollView contentContainerStyle={styles.creditsContent}>
                  <Text style={[styles.creditsTitle, { color: colors.text }]} accessibilityRole="header">
                    {said(EMERGENCY_MANUAL_CREDITS.title)}
                  </Text>
                  <Text style={[styles.creditsText, { color: colors.text }]}>{said(EMERGENCY_MANUAL_CREDITS.citationLabel)}</Text>
                  <Text
                    style={[styles.citation, { color: colors.text, borderColor: colors.borderStrong }]}
                    selectable
                    testID="emergency-manual-citation"
                  >
                    {EMERGENCY_MANUAL.citation}
                  </Text>
                  <Text style={[styles.creditsText, { color: colors.text }]}>{EMERGENCY_MANUAL_CREDITS.licence}</Text>
                  <Text style={[styles.creditsText, { color: colors.text }]}>{EMERGENCY_MANUAL_CREDITS.copy}</Text>
                  <Text style={[styles.creditsText, { color: colors.text }]}>{EMERGENCY_MANUAL_CREDITS.noEndorsement}</Text>
                  <BigButton
                    label={said(EMERGENCY_MANUAL_CREDITS.openLicence)}
                    variant="outline"
                    onPress={() => openInBrowser(EMERGENCY_MANUAL.licenceUrl)}
                    testID="emergency-manual-open-licence"
                  />
                  <BigButton
                    label={said(EMERGENCY_MANUAL_CREDITS.openSite)}
                    variant="outline"
                    onPress={() => openInBrowser(EMERGENCY_MANUAL.siteUrl)}
                    testID="emergency-manual-open-site"
                  />
                  <Text style={[styles.creditsNote, { color: colors.textSecondary }]}>{said(EMERGENCY_MANUAL_CREDITS.linksNote)}</Text>
                  <BigButton
                    label={said(EMERGENCY_MANUAL_CREDITS.back)}
                    onPress={() => setCreditsOpen(false)}
                    testID="emergency-manual-close-credits"
                  />
                </ScrollView>
              </View>
            ) : null}
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
      {/* A Modal is its own window: the app's cover for the app switcher is drawn here too. */}
      <PrivacyCover />
    </Modal>
  );
};

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  inside: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderBottomWidth: 1,
  },
  close: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    fontSize: typography.fontSize.lg,
    lineHeight: Math.round(typography.fontSize.lg * 1.25),
    fontWeight: typography.fontWeight.bold,
  },
  credit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
  },
  creditText: {
    flex: 1,
    gap: 2,
  },
  creditMain: {
    fontSize: typography.fontSize.sm,
    lineHeight: Math.round(typography.fontSize.sm * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
  creditLine: {
    fontSize: typography.fontSize.xs,
    lineHeight: Math.round(typography.fontSize.xs * 1.25),
  },
  body: {
    flex: 1,
  },
  pdf: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  message: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    textAlign: 'center',
  },
  credits: {
    ...StyleSheet.absoluteFillObject,
  },
  creditsContent: {
    padding: spacing.base,
    gap: spacing.md,
  },
  creditsTitle: {
    fontSize: typography.fontSize.xl,
    lineHeight: Math.round(typography.fontSize.xl * 1.25),
    fontWeight: typography.fontWeight.bold,
  },
  creditsText: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
  },
  citation: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    borderWidth: 1,
    borderRadius: 8,
    padding: spacing.md,
  },
  creditsNote: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
  },
});
