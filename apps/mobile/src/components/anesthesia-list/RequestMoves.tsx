// apps/mobile/src/components/anesthesia-list/RequestMoves.tsx
// The buttons of a request for anesthesia on the phone, for the chart's sheet and the Theatre
// list's queue. The twin of the web's apps/web/components/anesthesia-list/RequestMoves.tsx,
// with the same words from @firstline/shared/anesthesia.
//
// The phone decides no right here. A button is drawn only for a move the server's answer lists
// for this person (`about.moves`), and a refusal is shown in the server's own words. "Give it
// to" offers the people the server names (`giveTo`), and nobody else. Without a connection a
// request shows one button that says a connection is needed: it sends nothing, and nothing is
// kept to send later.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, TouchableOpacity, View } from 'react-native';
import {
  ASK_CANCEL,
  GIVE_BUTTON,
  GIVE_TO_HINT,
  GIVE_TO_LOADING,
  GIVE_TO_TITLE,
  NOBODY_ELSE_COULD_TAKE,
  REQUESTS_LOADING,
  REQUEST_KEEP_IT,
  REQUEST_MOVE_CONFIRMS,
  REQUEST_MOVE_LABELS,
  leadLabelOfMarkers,
  type AnesthesiaRequestResponse,
  type RequestAction,
  type RequestCandidate,
} from '@firstline/shared/anesthesia';
import { useThemeColors } from '../../contexts/ThemeContext';
import { fetchRequestWithPeople, moveRequest } from '../../services/anesthesiaRequests';
import { REQUEST_NEEDS_CONNECTION, moveLabel, moveSpokenLabel, requestSaid, type RequestButtons } from '../../utils/anesthesia/requests';
import { borderRadius, spacing } from '../../utils/theme';
import { BigButton, Notes } from '../patient-chart/anesthesia/parts';
import { LEAD_NAME_ROW, LeadLabel } from '../ui/LeadLabel';
import { Text } from '../ui/Text';

// ── The buttons ────────────────────────────────────────────────────────────────────────────

export interface RequestMoveButtonsProps {
  /** What to draw: the server's list, the one "needs a connection" button, or nothing yet. */
  buttons: RequestButtons;
  /** The move being sent, if one is. */
  busy?: RequestAction | null;
  /** Who the request is for, added to each button's spoken name ("… for Z.M."). */
  forWhom?: string;
  onMove: (action: RequestAction) => void;
  testID?: string;
}

export const RequestMoveButtons: React.FC<RequestMoveButtonsProps> = ({ buttons, busy = null, forWhom, onMove, testID = 'request' }) => {
  if (buttons.kind === 'none') return null;
  if (buttons.kind === 'waiting') {
    return (
      <Text role="body" color="secondary" testID={`${testID}-waiting`}>
        {requestSaid(REQUESTS_LOADING)}
      </Text>
    );
  }
  if (buttons.kind === 'needs_connection') {
    // One button, and it cannot be pressed: the phone does not know which moves the server
    // would list, and sends nothing without it.
    return (
      <View style={styles.buttons} testID={`${testID}-moves`}>
        <BigButton label={requestSaid(REQUEST_NEEDS_CONNECTION)} variant="outline" compact disabled onPress={NOTHING} testID={`${testID}-needs-connection`} />
      </View>
    );
  }
  if (buttons.moves.length === 0) return null;
  return (
    <View style={styles.buttons} testID={`${testID}-moves`}>
      {buttons.moves.map((action) => (
        <BigButton
          key={action}
          label={moveLabel(action, busy === action)}
          spokenLabel={forWhom ? moveSpokenLabel(action, forWhom) : undefined}
          variant={action === 'take' ? 'primary' : 'outline'}
          compact
          disabled={busy !== null}
          onPress={() => onMove(action)}
          testID={`${testID}-move-${action}`}
        />
      ))}
    </View>
  );
};

const NOTHING = () => undefined;

// ── "Give it to": the people the server named ──────────────────────────────────────────────

export interface GivingState {
  id: string;
  /** Null while the server is asked. */
  people: RequestCandidate[] | null;
  picked: string;
  /** The server's words when it refused, here. */
  problem: string | null;
}

export interface GiveToPanelProps {
  giving: GivingState;
  sending: boolean;
  onPick: (userId: string) => void;
  onGive: () => void;
  onCancel: () => void;
}

/** The inside of "Give it to": the hint, the people the server named, Give it and Cancel. */
export const GiveToPanel: React.FC<GiveToPanelProps> = ({ giving, sending, onPick, onGive, onCancel }) => {
  const colors = useThemeColors();
  const { people, picked, problem } = giving;
  return (
    <View style={styles.give} testID="give-to">
      <Text role="body" color="secondary">
        {requestSaid(GIVE_TO_HINT)}
      </Text>
      <Notes lines={problem ? [problem] : []} tone="error" testID="give-to-problem" />
      {people === null && !problem ? (
        <Text role="body" color="secondary" testID="give-to-loading">
          {requestSaid(GIVE_TO_LOADING)}
        </Text>
      ) : null}
      {people !== null && people.length === 0 && !problem ? (
        <Text role="body" color="secondary" testID="give-to-nobody">
          {requestSaid(NOBODY_ELSE_COULD_TAKE)}
        </Text>
      ) : null}
      {people !== null && people.length > 0 ? (
        <View accessibilityRole="radiogroup" accessibilityLabel={requestSaid(GIVE_TO_TITLE)} style={styles.people}>
          {people.map((person) => {
            const selected = person.userId === picked;
            const lead = leadLabelOfMarkers(person.leads);
            return (
              <TouchableOpacity
                key={person.userId}
                onPress={() => onPick(person.userId)}
                style={[styles.person, { borderColor: selected ? colors.text : colors.borderStrong, backgroundColor: selected ? colors.surfaceSecondary : 'transparent' }]}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={lead ? `${person.name}, ${lead}` : person.name}
                testID={`give-to-person-${person.userId}`}
              >
                <View style={[styles.dot, { borderColor: colors.text, backgroundColor: selected ? colors.text : 'transparent' }]} />
                <View style={[LEAD_NAME_ROW, styles.personName]}>
                  <Text role="reading" style={styles.wraps}>
                    {person.name}
                  </Text>
                  <LeadLabel label={lead} />
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}
      <View style={styles.buttons}>
        <BigButton label={requestSaid(GIVE_BUTTON)} compact disabled={!picked || sending} onPress={onGive} testID="give-to-send" />
        <BigButton label={requestSaid(ASK_CANCEL)} variant="outline" compact onPress={onCancel} testID="give-to-cancel" />
      </View>
    </View>
  );
};

// ── Sending a move ─────────────────────────────────────────────────────────────────────────

export interface RequestMovesOnPhone {
  /** The request and move being sent. */
  busy: { id: string; action: RequestAction } | null;
  /** The server's words for the last move it refused, by request. */
  problem: { id: string; message: string } | null;
  /** Starts a move: sends it, or asks first (withdraw, close), or opens "Give it to". */
  start: (row: { id: string }, action: RequestAction) => void;
  /** "Give it to" while it is open; the screen draws GiveToPanel from it. */
  giving: GivingState | null;
  pick: (userId: string) => void;
  give: () => void;
  cancelGiving: () => void;
}

export interface RequestMovesOptions {
  /** After an answer the server accepted: its word on the request, to show at once. */
  onMoved: (answer: AnesthesiaRequestResponse) => void;
  /** After every answer, a refusal included: what the screen shows is asked of the server again. */
  onChanged: () => void;
}

/**
 * Sends a request's moves. A refusal usually means the request changed meanwhile (someone else
 * took it), so the screen reads again after every answer. Nothing is sent without the server's
 * list naming the move: the buttons that call `start` are drawn from that list only.
 */
export function useRequestMoves({ onMoved, onChanged }: RequestMovesOptions): RequestMovesOnPhone {
  const [busy, setBusy] = useState<RequestMovesOnPhone['busy']>(null);
  const [problem, setProblem] = useState<RequestMovesOnPhone['problem']>(null);
  const [giving, setGiving] = useState<GivingState | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const send = useCallback(
    async (id: string, action: RequestAction) => {
      setBusy({ id, action });
      const res = await moveRequest(id, action);
      if (!live.current) return;
      setBusy(null);
      if (res.ok) {
        setProblem(null);
        onMoved(res.data);
      } else {
        // The server's sentence as it came.
        setProblem({ id, message: res.message });
      }
      onChanged();
    },
    [onMoved, onChanged],
  );

  const start = useCallback(
    (row: { id: string }, action: RequestAction) => {
      const asked = REQUEST_MOVE_CONFIRMS[action];
      if (asked) {
        // The shared words stay English (tests compare them); the question is drawn in the screen's language.
        Alert.alert(requestSaid(asked.title), requestSaid(asked.description), [
          { text: requestSaid(REQUEST_KEEP_IT), style: 'cancel' },
          { text: requestSaid(REQUEST_MOVE_LABELS[action]), onPress: () => void send(row.id, action) },
        ]);
        return;
      }
      if (action === 'give_to') {
        setGiving({ id: row.id, people: null, picked: '', problem: null });
        void fetchRequestWithPeople(row.id).then((res) => {
          if (!live.current) return;
          setGiving((g) => {
            if (!g || g.id !== row.id) return g;
            return res.ok ? { ...g, people: res.data.giveTo ?? [] } : { ...g, people: [], problem: res.message };
          });
        });
        return;
      }
      void send(row.id, action);
    },
    [send],
  );

  const pick = useCallback((userId: string) => setGiving((g) => (g ? { ...g, picked: userId } : g)), []);
  const cancelGiving = useCallback(() => setGiving(null), []);

  const give = useCallback(() => {
    const g = giving;
    if (!g?.picked) return;
    setBusy({ id: g.id, action: 'give_to' });
    void moveRequest(g.id, 'give_to', g.picked).then((res) => {
      if (!live.current) return;
      setBusy(null);
      if (res.ok) {
        // A success closes "Give it to"; a refusal stays in it, in the server's words.
        setProblem(null);
        setGiving(null);
        onMoved(res.data);
      } else {
        setGiving((now) => (now ? { ...now, problem: res.message } : now));
      }
      onChanged();
    });
  }, [giving, onMoved, onChanged]);

  return { busy, problem, start, giving, pick, give, cancelGiving };
}

const styles = StyleSheet.create({
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  give: { gap: spacing.md },
  people: { gap: spacing.sm },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 48,
  },
  personName: { flex: 1 },
  dot: { width: 18, height: 18, borderRadius: 9, borderWidth: 2 },
  wraps: { maxWidth: '100%', flexShrink: 1 },
});
