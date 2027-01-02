// Docs: https://docs.firstline.care/clinicians/anesthesia/asking-for-anesthesia/
// apps/mobile/src/components/anesthesia-list/RequestsQueue.tsx
// "Asked for, no case yet": the open requests for anesthesia of one list, on the phone's
// Theatre list (docs/features/anesthesia/round-2/phases/10-phone-short-case.md, the request
// parts; plan D14, D26). The twin of the web's apps/web/components/anesthesia-list/
// RequestsQueue.tsx: the same words in the same order.
//
// The lines come from the rows this phone holds, so the queue shows without a connection. All
// a line says of a patient is what a queue line may say (Kyle, Q71: take it first, then read):
// initials and record number, the reason, now or later with the day, who asked and how long
// ago, who holds it. Every button comes from the server's list of moves for this person; the
// phone decides none. Without a connection a line has one button that says a connection is
// needed, and nothing is sent or kept to send later.
//
// Nothing blinks, sounds or is coloured by urgency or age. "Now" comes before "later"; "not
// taken" is said in words. Nothing is drawn, and no query runs, while the anesthesia record is
// off (useAnesthesiaFeature) or while no request is open. Part of the list that scrolls:
// nothing here stays on screen.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import {
  GIVE_TO_TITLE,
  LOCAL_STAFF_NO_NOTICE,
  OPEN_CHART_LINK,
  TAKING_OPENS_THE_CHART,
  WHO_CAN_TAKE,
  type AnesthesiaRequestRow,
  type RequestAction,
} from '@firstline/shared/anesthesia';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useAnesthesiaFeature } from '../../hooks/useAnesthesiaFeature';
import { useAnesthesiaRequests } from '../../hooks/useAnesthesiaRequests';
import { BETA_LINE } from '../../utils/anesthesia/feature';
import { said } from '../../utils/anesthesia/reader';
import {
  REQUEST_NEEDS_CONNECTION_LINE,
  chartLinkSpokenLabel,
  lineWordsOnPhone,
  queueOnPhone,
  queueTitle,
  requestButtons,
  requestSaid,
  requestSaidTogether,
  type RequestOnPhone,
  type ServerPhase,
} from '../../utils/anesthesia/requests';
import { borderRadius, spacing } from '../../utils/theme';
import { PanelModal } from '../my-cases/parts';
import { BetaBadge, BigButton } from '../patient-chart/anesthesia/parts';
import { Text } from '../ui/Text';
import { RequestHeadLine, RequestPeopleLines } from './RequestLine';
import { GiveToPanel, RequestMoveButtons, useRequestMoves, type RequestMovesOnPhone } from './RequestMoves';

export interface RequestsQueueViewProps {
  /** The list's requests; closed ones are left out here. */
  items: readonly RequestOnPhone[];
  server: ServerPhase;
  now: Date;
  /** Initials by patient from the phone's own list, for a line the server has not answered about. */
  initials?: ReadonlyMap<string, string>;
  /** The move being sent, and the server's words for the last refusal, by request. */
  busy?: RequestMovesOnPhone['busy'];
  problem?: RequestMovesOnPhone['problem'];
  onMove: (row: AnesthesiaRequestRow, action: RequestAction) => void;
  /** Opens a patient's chart. The link is drawn only where the server said this person can open it. */
  onOpenChart?: (patientId: string) => void;
}

/** The queue as it is drawn. Holds no state and asks nobody anything. Null with no open request. */
export const RequestsQueueView: React.FC<RequestsQueueViewProps> = ({ items, server, now, initials, busy = null, problem = null, onMove, onOpenChart }) => {
  const colors = useThemeColors();
  const open = queueOnPhone(items);
  if (open.length === 0) return null;
  const localStaff = open.some((item) => item.about?.localStaff);
  return (
    <View style={[styles.queue, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="requests-queue">
      <View style={styles.titleRow}>
        <Text role="cardTitle" accessibilityRole="header" style={styles.wraps} testID="requests-queue-title">
          {queueTitle(open.length)}
        </Text>
        <BetaBadge testID="requests-queue-beta" />
      </View>
      <Text role="body" color="secondary" testID="requests-queue-beta-line">
        {said(BETA_LINE)}
      </Text>
      <Text role="body" color="secondary" testID="requests-queue-hint">
        {requestSaidTogether(TAKING_OPENS_THE_CHART, WHO_CAN_TAKE)}
      </Text>
      {localStaff ? (
        <Text role="body" color="secondary" testID="requests-queue-local-staff">
          {requestSaid(LOCAL_STAFF_NO_NOTICE)}
        </Text>
      ) : null}
      {server.phase === 'no_connection' ? (
        <Text role="body" testID="requests-queue-no-connection">
          {requestSaid(REQUEST_NEEDS_CONNECTION_LINE)}
        </Text>
      ) : null}
      {open.map((item) => {
        const { row, about } = item;
        const words = lineWordsOnPhone(item, now, initials);
        const id = `request-${row.id}`;
        return (
          <View key={row.id} style={[styles.line, { borderTopColor: colors.border }]} testID={id}>
            <RequestHeadLine words={words} testID={`${id}-head`} />
            <RequestPeopleLines words={words} testID={id} />
            <View style={styles.actions}>
              <RequestMoveButtons
                buttons={requestButtons(item, server)}
                busy={busy?.id === row.id ? busy.action : null}
                forWhom={words.initials}
                onMove={(action) => onMove(row, action)}
                testID={id}
              />
              {about?.canOpenChart && onOpenChart ? (
                <BigButton
                  label={requestSaid(OPEN_CHART_LINK)}
                  spokenLabel={chartLinkSpokenLabel(words.initials)}
                  variant="link"
                  compact
                  onPress={() => onOpenChart(row.patientId)}
                  testID={`${id}-chart`}
                />
              ) : null}
            </View>
            {problem?.id === row.id ? (
              <Text role="body" accessibilityRole="alert" testID={`${id}-problem`}>
                {problem.message}
              </Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
};

interface RequestsQueueProps {
  /** The mission whose Theatre list is shown; null for the organization's own list. */
  missionId: string | null;
  onOpenChart?: (patientId: string) => void;
}

const Queue: React.FC<RequestsQueueProps> = ({ missionId, onOpenChart }) => {
  const requests = useAnesthesiaRequests({ kind: 'list', missionId });
  const moves = useRequestMoves({ onMoved: requests.apply, onChanged: () => void requests.reload() });
  return (
    <>
      <RequestsQueueView
        items={requests.items}
        server={requests.server}
        now={requests.now}
        initials={requests.initials}
        busy={moves.busy}
        problem={moves.problem}
        onMove={(row, action) => moves.start(row, action)}
        onOpenChart={onOpenChart}
      />
      <PanelModal visible={!!moves.giving} title={requestSaid(GIVE_TO_TITLE)} onClose={moves.cancelGiving} testID="give-to-sheet">
        {moves.giving ? (
          <GiveToPanel giving={moves.giving} sending={moves.busy !== null} onPick={moves.pick} onGive={moves.give} onCancel={moves.cancelGiving} />
        ) : null}
      </PanelModal>
    </>
  );
};

/**
 * The queue for the Theatre list of one mission (`null`: the organization's own list). With
 * the anesthesia record off it draws nothing and runs no query.
 */
export const RequestsQueue: React.FC<RequestsQueueProps> = (props) => {
  const { enabled } = useAnesthesiaFeature();
  if (!enabled) return null;
  return <Queue {...props} />;
};

const styles = StyleSheet.create({
  queue: { borderWidth: 1, borderRadius: borderRadius.lg, padding: spacing.md, gap: spacing.sm },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  line: { borderTopWidth: 1, paddingTop: spacing.sm, gap: spacing.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
  wraps: { maxWidth: '100%', flexShrink: 1 },
});
