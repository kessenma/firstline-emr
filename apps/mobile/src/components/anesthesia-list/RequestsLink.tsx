// apps/mobile/src/components/anesthesia-list/RequestsLink.tsx
// The way from My cases to the requests for anesthesia. A notice about a request opens My
// cases; the queue itself is on the Theatre list, as on the web. So where a list this phone
// holds has an open request, My cases shows the queue's title with how many are open, and one
// button that opens that list's Theatre list.
//
// It counts the rows the phone holds and asks no server, so it shows without a connection. It
// names no patient and no request. Nothing is drawn, and no query runs, while the anesthesia
// record is off (useAnesthesiaFeature) or while no request is open. Part of the list that
// scrolls: nothing here stays on screen.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { ORG_SCOPE } from '@firstline/shared/my-cases';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useAnesthesiaFeature } from '../../hooks/useAnesthesiaFeature';
import { useOpenRequestCounts } from '../../hooks/useAnesthesiaRequests';
import { OPEN_THE_THEATRE_LIST, requestSaid, requestsLinkLabel, requestsLinkTitle } from '../../utils/anesthesia/requests';
import { borderRadius, spacing } from '../../utils/theme';
import { BetaBadge, BigButton } from '../patient-chart/anesthesia/parts';
import { Text } from '../ui/Text';

interface RequestsLinkProps {
  /** The missions this phone holds, for their names. */
  missions: readonly { id: string; name: string }[];
  /** Opens the Theatre list of a mission (`null`: the organization's own list). */
  onOpen: (missionId: string | null) => void;
}

const Link: React.FC<RequestsLinkProps> = ({ missions, onOpen }) => {
  const colors = useThemeColors();
  const counts = useOpenRequestCounts();
  // The lists in the order the phone holds its missions, the organization's own list last.
  const lists = [
    ...missions.filter((m) => counts.has(m.id)).map((m) => ({ key: m.id, missionId: m.id as string | null, name: m.name as string | null })),
    ...(counts.has(ORG_SCOPE) ? [{ key: ORG_SCOPE, missionId: null, name: null }] : []),
  ];
  if (lists.length === 0) return null;
  const several = lists.length > 1;
  return (
    <View style={styles.links} testID="requests-links">
      {lists.map((list) => {
        const open = counts.get(list.key) ?? 0;
        const name = several ? list.name : null;
        return (
          <View key={list.key} style={[styles.link, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`requests-link-${list.key}`}>
            <View style={styles.titleRow}>
              <Text role="cardTitle" style={styles.wraps}>
                {requestsLinkTitle(open, name)}
              </Text>
              <BetaBadge testID={`requests-link-beta-${list.key}`} />
            </View>
            <BigButton
              label={requestSaid(OPEN_THE_THEATRE_LIST)}
              spokenLabel={requestsLinkLabel(open, name)}
              variant="outline"
              compact
              onPress={() => onOpen(list.missionId)}
              testID={`requests-link-open-${list.key}`}
            />
          </View>
        );
      })}
    </View>
  );
};

/** The link on My cases. With the anesthesia record off it draws nothing and runs no query. */
export const RequestsLink: React.FC<RequestsLinkProps> = (props) => {
  const { enabled } = useAnesthesiaFeature();
  if (!enabled) return null;
  return <Link {...props} />;
};

const styles = StyleSheet.create({
  links: { gap: spacing.sm },
  link: { borderWidth: 1, borderRadius: borderRadius.lg, padding: spacing.md, gap: spacing.sm },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  wraps: { maxWidth: '100%', flexShrink: 1 },
});
