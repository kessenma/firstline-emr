// src/components/whats-new/WhatsNewList.tsx
//
// What's new on the phone (docs/features/versions-and-whats-new/whats-new-in-the-apps.md, W5):
// the open releases first ("In testing" on test builds, then this version), lines grouped under
// their group's icon (no titles, Q5), "(beta)" as a Beta tag, the date under each version, and
// earlier versions folded below. "New" tags only where asked (the Profile list; in the launch
// sheet every line is new). At the bottom: the server's web page and the docs (Q6).
//
// The lines are the changelog's English sentences: never translated, and read left to right on
// a right-to-left screen (W9). The screen's own words go through the languages marker.

import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  CircleDot,
  ExternalLink,
  Globe,
  Hourglass,
  Minus,
  RefreshCw,
  Shield,
  Sparkles,
  Wrench,
} from 'lucide-react-native';
import { clinicalDate, msg, t, type MessageDescriptor } from '@firstline/shared/i18n';
import { Clinical } from '@firstline/shared/i18n/react';
import {
  groupLines,
  isNewLine,
  splitBeta,
  type ReleaseView,
  type WhatsNewGroupOrOther,
  type WhatsNewLine,
  type WhatsNewRelease,
} from '@firstline/shared/whatsNew';
import { useThemeColors } from '../../contexts/ThemeContext';
import { Text } from '../ui/Text';
import { Badge } from '../ui/Badge';
import { keepsLtr } from '../../i18n/neverMirrors';
import { Turned } from '../../i18n/Turned';
import { spacing, borderRadius } from '../../utils/theme';
import type { PhoneWhatsNew } from '../../whatsNew/rules';

type Icon = React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

/** Each group's icon (W5) and the word a screen reader says for it. */
export const GROUP_ICONS: Record<WhatsNewGroupOrOther, { icon: Icon; word: MessageDescriptor }> = {
  added: { icon: Sparkles, word: msg('Added') },
  changed: { icon: RefreshCw, word: msg('Changed') },
  deprecated: { icon: Hourglass, word: msg('Going away') },
  removed: { icon: Minus, word: msg('Removed') },
  fixed: { icon: Wrench, word: msg('Fixed') },
  security: { icon: Shield, word: msg('Security') },
  other: { icon: CircleDot, word: msg('Other changes') },
};

export interface WhatsNewListProps {
  view: PhoneWhatsNew;
  /** The seen set the "New" tags compare with. Leave out for no tags (the launch sheet). */
  tagsAgainst?: readonly string[] | null;
  /** The server's What's new page, or null when no server is known. */
  webUrl: string | null;
  /** The docs page (whatsNewDocsUrl). */
  docsUrl: string;
  /** Opens a link; the system browser by default. */
  onOpenLink?: (url: string) => void;
}

/** The version a release shipped as on the phone; the server's version when it has none. */
export function releaseName(release: WhatsNewRelease): string {
  return release.unreleased ? t('In testing') : t('Version {version}', { version: release.phoneVersion ?? release.version ?? '' });
}

function openLink(url: string): void {
  Linking.openURL(url).catch(() => {
    // No browser to open it with: nothing else to do.
  });
}

export function WhatsNewList({ view, tagsAgainst, webUrl, docsUrl, onOpenLink = openLink }: WhatsNewListProps) {
  const colors = useThemeColors();
  const showTags = tagsAgainst !== undefined;
  const nothing = view.open.length === 0 && view.earlier.length === 0;

  return (
    <View style={styles.container} testID="whats-new-list">
      {nothing ? (
        <Text color="secondary" testID="whats-new-empty">
          Nothing new for you in this version.
        </Text>
      ) : null}

      {view.open.map((v) => (
        <ReleaseBlock key={releaseKey(v.release)} view={v} tagsAgainst={showTags ? tagsAgainst ?? null : undefined} />
      ))}

      {view.earlier.length > 0 ? (
        <View style={styles.earlier}>
          <Text role="overline" color="secondary">
            Earlier versions
          </Text>
          {view.earlier.map((v) => (
            <FoldedRelease key={releaseKey(v.release)} view={v} />
          ))}
        </View>
      ) : null}

      <View style={[styles.links, { borderTopColor: colors.divider }]}>
        {webUrl ? (
          <LinkRow
            icon={Globe}
            label="Changes on the web"
            testID="whats-new-web-link"
            onPress={() => onOpenLink(webUrl)}
          />
        ) : null}
        <LinkRow
          icon={BookOpen}
          label="The full changelog"
          testID="whats-new-docs-link"
          onPress={() => onOpenLink(docsUrl)}
        />
      </View>
    </View>
  );
}

function releaseKey(release: WhatsNewRelease): string {
  return release.unreleased ? 'unreleased' : `v${release.version}`;
}

function ReleaseBlock({ view, tagsAgainst }: { view: ReleaseView; tagsAgainst?: readonly string[] | null }) {
  const { release } = view;
  return (
    <View style={styles.release} testID={`whats-new-release-${releaseKey(release)}`}>
      <View>
        <Text role="cardTitle" accessibilityRole="header">
          {releaseName(release)}
        </Text>
        {release.date ? (
          <Text role="caption" color="secondary">
            <Clinical>{clinicalDate(release.date)}</Clinical>
          </Text>
        ) : null}
      </View>
      <Groups lines={view.lines} tagsAgainst={tagsAgainst} />
    </View>
  );
}

function FoldedRelease({ view }: { view: ReleaseView }) {
  const colors = useThemeColors();
  const [open, setOpen] = useState(false);
  const { release } = view;
  return (
    <View style={[styles.folded, { borderColor: colors.border }]}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={styles.foldedHeader}
        testID={`whats-new-fold-${releaseKey(release)}`}
      >
        <View style={styles.foldedTitle}>
          <Text role="bodyStrong">{releaseName(release)}</Text>
          {release.date ? (
            <Text role="caption" color="secondary">
              <Clinical>{clinicalDate(release.date)}</Clinical>
            </Text>
          ) : null}
        </View>
        {open ? (
          <ChevronDown size={18} color={colors.textSecondary} />
        ) : (
          <Turned>
            <ChevronRight size={18} color={colors.textSecondary} />
          </Turned>
        )}
      </Pressable>
      {open ? (
        <View style={styles.foldedBody}>
          <Groups lines={view.lines} />
        </View>
      ) : null}
    </View>
  );
}

function Groups({ lines, tagsAgainst }: { lines: readonly WhatsNewLine[]; tagsAgainst?: readonly string[] | null }) {
  const colors = useThemeColors();
  return (
    <View style={styles.groups}>
      {groupLines(lines).map(({ group, lines: groupLinesOf }) => {
        const { icon: GroupIcon, word } = GROUP_ICONS[group];
        return (
          <View key={group} style={styles.group} testID={`whats-new-group-${group}`}>
            <View
              style={[styles.groupIcon, { backgroundColor: colors.primary + '15' }]}
              accessible
              accessibilityLabel={t(word)}
            >
              <GroupIcon size={16} color={colors.primary} strokeWidth={2} />
            </View>
            <View style={styles.groupLines}>
              {groupLinesOf.map((line) => (
                <Line key={line.text} line={line} tagged={tagsAgainst !== undefined && isNewLine(line, tagsAgainst ?? null)} />
              ))}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function Line({ line, tagged }: { line: WhatsNewLine; tagged: boolean }) {
  const { text, beta } = splitBeta(line.text);
  return (
    // The changelog's sentence keeps its English order on a right-to-left screen (W9).
    <View style={[styles.line, keepsLtr()]} testID="whats-new-line">
      <Text style={styles.lineText}>
        <Clinical>{text}</Clinical>
      </Text>
      {beta || tagged ? (
        <View style={styles.tags}>
          {beta ? (
            <Badge variant="info" testID="whats-new-beta">
              Beta
            </Badge>
          ) : null}
          {tagged ? (
            <Badge variant="success" testID="whats-new-new">
              New
            </Badge>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function LinkRow({ icon: LinkIcon, label, onPress, testID }: { icon: Icon; label: string; onPress: () => void; testID: string }) {
  const colors = useThemeColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="link" style={styles.linkRow} testID={testID}>
      <LinkIcon size={18} color={colors.primary} />
      <Text color="primary" style={styles.linkText}>
        {label}
      </Text>
      <ExternalLink size={14} color={colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.lg,
  },
  release: {
    gap: spacing.md,
  },
  groups: {
    gap: spacing.md,
  },
  group: {
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'flex-start',
  },
  groupIcon: {
    width: 28,
    height: 28,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupLines: {
    flex: 1,
    gap: spacing.sm,
  },
  line: {
    gap: 4,
  },
  lineText: {
    writingDirection: 'ltr',
  },
  tags: {
    flexDirection: 'row',
    gap: 6,
  },
  earlier: {
    gap: spacing.sm,
  },
  folded: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
  },
  foldedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
  },
  foldedTitle: {
    flex: 1,
  },
  foldedBody: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
  },
  links: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  linkText: {
    flex: 1,
  },
});
