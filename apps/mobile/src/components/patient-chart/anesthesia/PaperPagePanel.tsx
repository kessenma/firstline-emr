// Docs: https://docs.firstline.care/clinicians/anesthesia/after/
// apps/mobile/src/components/patient-chart/anesthesia/PaperPagePanel.tsx
// The paper pages of one case, on the Summary (round 2, D12): photos of a paper anesthesia
// record, listed with when each was added, opened in the app's full-screen viewer, and added
// with the camera or from the photo library. The web's twin is PaperPages.tsx with
// PaperPageList.tsx: the same words in the same order.
//
// - A page is a picture. Nothing is read out of it.
// - A page can be added to a signed case too; its line then says so with its time.
// - The phone decides no right. The button is shown to an account that may write to the
//   record (the same line the web draws); the server checks again, and what it refuses is
//   shown with its own sentence.
// - Without a connection the photo waits in the chart's offline photo queue with its case,
//   the panel says that it waits, and it uploads later.
// - On a demo no file is uploaded: a plain line stands where the button would be.
// - With the anesthesia record off this draws nothing and runs no query (the gate below).
import React, { useState } from 'react';
import { Alert, Image, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { FileText } from 'lucide-react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { useAnesthesiaFeature } from '../../../hooks/useAnesthesiaFeature';
import { useCasePaperPages } from '../../../hooks/useCasePaperPages';
import { useOrgProfile } from '../../../hooks/useOrgProfile';
import { t } from '@firstline/shared/i18n';
import { said } from '../../../utils/anesthesia/reader';
import { stacksAtFontScale } from '../../../utils/textScale';
import { borderRadius, lightColors, spacing, typography } from '../../../utils/theme';
import {
  ADD_PAPER_PAGE,
  PAPER_PAGES_DEMO_LINE,
  PAPER_PAGES_NOTE,
  PAPER_PAGES_TITLE,
  PAPER_PAGE_FROM_CAMERA,
  PAPER_PAGE_FROM_LIBRARY,
  PAPER_PAGE_NOT_ADDED,
  isPdfPage,
  openPaperPageLabel,
  paperPageLine,
  paperPageName,
  paperPageViewerName,
  paperPagesCountLine,
} from '../../../utils/anesthesia/paperPages';
import { BigButton } from './parts';

export interface PaperPagePanelProps {
  patientId: string;
  caseId: string;
  /** When the case was signed, to say that a page was added afterwards. */
  signedAt: string | null;
  /** The viewer's account may write to the record (the upload route checks again). */
  mayAdd: boolean;
}

/** The gate: with the anesthesia record off, nothing below is mounted. */
export const PaperPagePanel: React.FC<PaperPagePanelProps> = (props) => {
  const { enabled } = useAnesthesiaFeature();
  return enabled ? <PaperPages {...props} /> : null;
};

type Viewer = typeof import('../../ui/FullScreenMediaViewer');

const PaperPages: React.FC<PaperPagePanelProps> = ({ patientId, caseId, signedAt, mayAdd }) => {
  const colors = useThemeColors();
  const isDemo = useOrgProfile().isDemo === true;
  const { pages, addresses, queued, waitingUris, adding, error, add, discardRefused, refresh } = useCasePaperPages(caseId, patientId);
  const [open, setOpen] = useState<number | null>(null);
  // At a large text size two pages side by side leave a few letters per line: one to a row then.
  const oneToARow = stacksAtFontScale(useWindowDimensions().fontScale);

  const text = [styles.text, { color: colors.text }];
  const muted = [styles.text, { color: colors.textSecondary }];

  const choose = () =>
    Alert.alert(said(ADD_PAPER_PAGE), undefined, [
      { text: said(PAPER_PAGE_FROM_CAMERA), onPress: () => void add('camera') },
      { text: said(PAPER_PAGE_FROM_LIBRARY), onPress: () => void add('library') },
      { text: 'Cancel', style: 'cancel' },
    ]);

  // The pages that can be opened, in the list's order, and where each page sits among them.
  const shown = pages.map((page, index) => ({ page, index, address: addresses.get(page.url) })).filter((x) => x.address !== undefined);
  const viewerItems = shown.map((x) => ({
    id: x.page.id,
    uri: x.address!.uri,
    type: isPdfPage(x.page) ? ('pdf' as const) : ('image' as const),
    fileName: paperPageViewerName(x.index),
    mimeType: x.page.contentType ?? undefined,
    originalUrl: x.page.url,
  }));

  // The viewer brings the PDF, video and gesture libraries: loaded when a page is opened.
  const FullScreenMediaViewer = open !== null ? (require('../../ui/FullScreenMediaViewer') as Viewer).FullScreenMediaViewer : null;

  return (
    <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="anesthesia-paper-pages">
      <Text style={[styles.heading, { color: colors.text }]} accessibilityRole="header">{said(PAPER_PAGES_TITLE)}</Text>
      <Text style={text} testID="anesthesia-paper-count">{paperPagesCountLine(pages.length)}</Text>

      {pages.length > 0 ? (
        <View style={styles.grid} testID="anesthesia-paper-list">
          {pages.map((page, index) => {
            const address = addresses.get(page.url);
            const place = shown.findIndex((x) => x.page.id === page.id);
            return (
              <View key={page.id} style={oneToARow ? styles.itemAlone : styles.item} testID={`anesthesia-paper-page-${page.id}`}>
                <TouchableOpacity
                  onPress={() => setOpen(place)}
                  disabled={!address}
                  accessibilityRole="button"
                  accessibilityLabel={openPaperPageLabel(index, pages.length)}
                  accessibilityState={{ disabled: !address }}
                  style={[styles.picture, { borderColor: colors.border, backgroundColor: colors.surfaceSecondary }]}
                >
                  {address && !isPdfPage(page) ? (
                    <Image source={{ uri: address.thumb }} style={styles.image} resizeMode="cover" accessibilityIgnoresInvertColors />
                  ) : (
                    <FileText size={32} color={colors.textSecondary} />
                  )}
                </TouchableOpacity>
                <Text style={text}>{paperPageName(index)}</Text>
                <Text style={[styles.small, { color: colors.textSecondary }]}>{paperPageLine(page, signedAt)}</Text>
              </View>
            );
          })}
        </View>
      ) : null}

      {queued.waitingLine ? (
        <View style={styles.queued} testID="anesthesia-paper-waiting">
          <Text style={text}>{queued.waitingLine}</Text>
          <View style={styles.waitingRow}>
            {queued.waiting.map((page) => {
              const uri = waitingUris.get(page.id);
              return uri ? (
                <Image
                  key={page.id}
                  source={{ uri }}
                  style={[styles.waitingPicture, { borderColor: colors.border }]}
                  resizeMode="cover"
                  accessibilityIgnoresInvertColors
                />
              ) : null;
            })}
          </View>
        </View>
      ) : null}

      {queued.refusedLine ? (
        <View style={[styles.refused, { borderColor: colors.borderStrong }]} accessibilityRole="alert" testID="anesthesia-paper-refused">
          <Text style={text}>{queued.refusedLine}</Text>
          <BigButton
            label="Discard"
            spokenLabel={t("Discard the pages that couldn't be uploaded")}
            variant="outline"
            compact
            onPress={() => void discardRefused()}
            testID="anesthesia-paper-discard"
          />
        </View>
      ) : null}

      {isDemo ? (
        <Text style={muted} testID="anesthesia-paper-demo">{said(PAPER_PAGES_DEMO_LINE)}</Text>
      ) : mayAdd ? (
        <BigButton
          label={adding ? 'Adding…' : said(ADD_PAPER_PAGE)}
          variant="outline"
          compact
          disabled={adding}
          onPress={choose}
          testID="anesthesia-paper-add"
        />
      ) : null}

      {error ? (
        // The server's sentence is drawn as it came; only the phone's own sentence has a translation.
        <Text style={text} accessibilityRole="alert" testID="anesthesia-paper-error">
          {error === PAPER_PAGE_NOT_ADDED ? said(PAPER_PAGE_NOT_ADDED) : error}
        </Text>
      ) : null}
      <Text style={[styles.small, { color: colors.textSecondary }]}>{said(PAPER_PAGES_NOTE)}</Text>

      {FullScreenMediaViewer && open !== null && viewerItems.length > 0 ? (
        <FullScreenMediaViewer
          visible
          items={viewerItems}
          initialIndex={Math.min(open, viewerItems.length - 1)}
          onClose={() => setOpen(null)}
          onRequestRefresh={(item) => (item.originalUrl ? refresh(item.originalUrl) : Promise.resolve(null))}
          renderFooter={(_item, index) => {
            const at = shown[index];
            if (!at) return null;
            // Two lines made in the reader's language already; the dot between them is no word.
            const name = paperPageName(at.index);
            const added = paperPageLine(at.page, signedAt);
            return <Text style={[styles.text, styles.viewerLine]}>{[name, added].join(' · ')}</Text>;
          }}
        />
      ) : null}
    </View>
  );
};

const BODY_LINE = Math.round(typography.fontSize.md * 1.25);
const PICTURE_MAX_WIDTH = 220;

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  heading: {
    fontSize: typography.fontSize.md,
    lineHeight: BODY_LINE,
    fontWeight: typography.fontWeight.bold,
  },
  text: {
    fontSize: typography.fontSize.md,
    // A whole number of points per line (see SummaryView): a wrapped line is never cut short.
    lineHeight: BODY_LINE,
  },
  small: {
    fontSize: typography.fontSize.sm,
    lineHeight: Math.round(typography.fontSize.sm * 1.25),
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  item: {
    // Two to a row on a phone; the text under a picture wraps inside its own column.
    flexBasis: '45%',
    flexGrow: 1,
    minWidth: 130,
    gap: 2,
  },
  itemAlone: {
    flexBasis: '100%',
    gap: 2,
  },
  picture: {
    // A picture does not stretch over the whole panel when its page has a row to itself: the
    // list draws the server's reduced copy, which is small.
    // Both limits: the height comes from the row's width before the width is held back.
    width: '100%',
    maxWidth: PICTURE_MAX_WIDTH,
    maxHeight: (PICTURE_MAX_WIDTH * 3) / 4,
    aspectRatio: 4 / 3,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  queued: {
    gap: spacing.xs,
  },
  waitingRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  waitingPicture: {
    width: 64,
    height: 64,
    borderWidth: 1,
    borderRadius: borderRadius.sm,
  },
  refused: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  viewerLine: {
    // The viewer is black in both modes, so its text uses the theme's fixed white.
    color: lightColors.white,
  },
});
