// Docs: https://docs.firstline.care/clinicians/anesthesia/asking-for-anesthesia/
// apps/mobile/src/components/patient-chart/anesthesia/AnesthesiaRequestSheet.tsx
// Asking for anesthesia from a chart on the phone (docs/features/anesthesia/round-2/phases/
// 10-phone-short-case.md, the request parts; plan D14, D26): the open request with how many
// people were told, who holds it and its history, the form that makes one, and the requests
// that are closed. The twin of the web's apps/web/components/patient-chart/anesthesia/
// RequestCard.tsx: the same words from @firstline/shared/anesthesia, in the same order.
//
// The phone decides no right. Whether this person may ask, and every button of a request, comes
// from the server's answer (`mayAsk`, `about.moves`); a refusal is shown in the server's words.
// A request is not an order: the form asks for a reason from a draft list and for now or later,
// proposes nothing and picks nothing. Nothing here blinks, sounds or is coloured by urgency.
//
// What the phone holds of the patient's requests is shown without a connection. Asking and
// every move need one: without it the button says so and sends nothing, and nothing is kept to
// send later. Everything in the sheet scrolls; nothing in it stays on screen.
//
// With the anesthesia record off this draws nothing and runs no query (useAnesthesiaFeature).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  ASK_BUTTON,
  ASK_CANCEL,
  ASK_DAY_LABEL,
  ASK_LATER_DOES,
  ASK_NOW_DOES,
  ASK_OTHER_HINT,
  ASK_OTHER_LABEL,
  ASK_REASON_LABEL,
  ASK_REASON_OPTIONS,
  ASK_SENDING,
  ASK_WHEN_LABEL,
  ASK_WHEN_OPTIONS,
  EARLIER_REQUESTS,
  GIVE_TO_TITLE,
  LOCAL_STAFF_NO_NOTICE,
  NOBODY_TOOK_IT_YET,
  NO_OPEN_REQUEST,
  NO_REQUEST_YET,
  REQUESTS_LOADING,
  REQUEST_CARD_TITLE,
  REQUEST_HISTORY_HIDE,
  REQUEST_HISTORY_SHOW,
  REQUEST_IS_NOT_AN_ORDER,
  REQUEST_LIMITS,
  REQUEST_REASONS_DRAFT_LINE,
  SEND_REQUEST_BUTTON,
  TAKING_OPENS_THE_CHART,
  WHO_CAN_TAKE,
  earlierRequestLine,
  emptyAskDraft,
  formatClock,
  formatDay,
  readAskDraft,
  requestEventLine,
  type AnesthesiaRequestEventRow,
  type AnesthesiaRequestRow,
  type AskDraft,
  type RequestAction,
  type RequestReason,
  type RequestUrgency,
} from '@firstline/shared/anesthesia';
import { useAnesthesiaFeature } from '../../../hooks/useAnesthesiaFeature';
import { useAnesthesiaRequests } from '../../../hooks/useAnesthesiaRequests';
import { askForAnesthesia, fetchRequest } from '../../../services/anesthesiaRequests';
import { recordWord, screenReader } from '../../../utils/anesthesia/reader';
import {
  REQUEST_NEEDS_CONNECTION_LINE,
  SHOWN_FROM_THIS_PHONE,
  askNeedsConnection,
  lineWordsOnPhone,
  patientRequestsOnPhone,
  requestButtons,
  requestSaid,
  requestSaidTogether,
  shownChoices,
  toldWordsOnPhone,
  type RequestOnPhone,
  type ServerPhase,
} from '../../../utils/anesthesia/requests';
import { spacing } from '../../../utils/theme';
import { RequestPeopleLines, RequestReasonLine } from '../../anesthesia-list/RequestLine';
import { GiveToPanel, RequestMoveButtons, useRequestMoves, type RequestMovesOnPhone } from '../../anesthesia-list/RequestMoves';
import { DatePickerField } from '../../form/DatePickerField';
import { PanelModal } from '../../my-cases/parts';
import { Button } from '../../ui/Button';
import { Input } from '../../ui/Input';
import { Text } from '../../ui/Text';
import { BetaLine, BigButton, ChoiceChips, Notes, SectionLabel } from './parts';

export interface AskFormState {
  open: boolean;
  draft: AskDraft;
  /** What the form still needs, in its own words. */
  missing: readonly string[];
  sending: boolean;
  /** The server's words when it refused. */
  problem: string | null;
}

export interface RequestSheetViewProps {
  /** The patient's open request, if the phone or the server knows one. */
  open: RequestOnPhone | null;
  /** The closed ones, newest first. */
  closed: readonly RequestOnPhone[];
  server: ServerPhase;
  /** What the server said: whether this person may ask now. Null before it has. */
  mayAsk: boolean | null;
  localStaff: boolean | null;
  now: Date;
  form: AskFormState;
  busy?: RequestMovesOnPhone['busy'];
  problem?: RequestMovesOnPhone['problem'];
  /** The open request's history, when it was asked for. */
  history?: { open: boolean; events: readonly AnesthesiaRequestEventRow[] | null };
  onOpenForm: () => void;
  onCancelForm: () => void;
  onDraft: (change: Partial<AskDraft>) => void;
  onSend: () => void;
  onMove: (row: AnesthesiaRequestRow, action: RequestAction) => void;
  onToggleHistory: () => void;
}

/** A moment as the record's other screens write it on this phone: "3 Mar 2026 14:05". */
const momentWords = (iso: string) => `${formatDay(iso)} ${formatClock(iso)}`;

const two = (n: number) => String(n).padStart(2, '0');
/** A day picked on this phone's calendar as the route takes it (YYYY-MM-DD). */
export const dayOfDate = (d: Date): string => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
/** The day the form holds, for the picker: noon, so no time zone moves it to its neighbour. */
export const dateOfDay = (day: string): Date | null => {
  const d = new Date(`${day}T12:00:00`);
  return day !== '' && !Number.isNaN(d.getTime()) ? d : null;
};

/** The sheet's content as it is drawn. Holds no state and asks nobody anything. */
export const RequestSheetView: React.FC<RequestSheetViewProps> = ({
  open,
  closed,
  server,
  mayAsk,
  localStaff,
  now,
  form,
  busy = null,
  problem = null,
  history = { open: false, events: null },
  onOpenForm,
  onCancelForm,
  onDraft,
  onSend,
  onMove,
  onToggleHistory,
}) => {
  const answered = server.phase === 'ready';
  const noConnection = server.phase === 'no_connection';
  const words = open ? lineWordsOnPhone(open, now) : null;
  const told = open ? toldWordsOnPhone(open) : null;
  // The server says who may ask; the form is offered to nobody else.
  const asking = form.open && mayAsk === true;
  return (
    <View style={styles.content} testID="request-sheet-content">
      <BetaLine />

      {mayAsk === true && !form.open ? <BigButton label={requestSaid(ASK_BUTTON)} onPress={onOpenForm} testID="request-ask" /> : null}
      {/* Without a connection the asking button says so and cannot be pressed. It is not offered
          beside an open request: a patient has one request at a time. */}
      {noConnection && !open ? <BigButton label={askNeedsConnection()} variant="outline" disabled onPress={NOTHING} testID="request-ask-needs-connection" /> : null}
      {noConnection ? (
        <Text role="body" testID="request-no-connection">
          {open || closed.length > 0 ? requestSaidTogether(REQUEST_NEEDS_CONNECTION_LINE, SHOWN_FROM_THIS_PHONE) : requestSaid(REQUEST_NEEDS_CONNECTION_LINE)}
        </Text>
      ) : null}

      {server.phase === 'loading' && !open ? (
        <Text role="body" color="secondary" testID="request-loading">
          {requestSaid(REQUESTS_LOADING)}
        </Text>
      ) : null}
      {server.phase === 'refused' ? <Notes lines={[server.message]} tone="error" testID="request-load-failed" /> : null}

      {open && words ? (
        <View style={styles.block} testID={`request-${open.row.id}`}>
          <RequestReasonLine words={words} testID="request-reason" />
          <RequestPeopleLines words={words} testID="request" />
          {!words.takenBy && !words.notTaken ? (
            <Text role="body" color="secondary" testID="request-nobody-took-it">
              {requestSaid(NOBODY_TOOK_IT_YET)}
            </Text>
          ) : null}
          {told ? (
            <Text role="reading" testID="request-told">
              {told}
            </Text>
          ) : null}
          <RequestMoveButtons
            buttons={requestButtons(open, server)}
            busy={busy?.id === open.row.id ? busy.action : null}
            onMove={(action) => onMove(open.row, action)}
            testID="request"
          />
          <Notes lines={problem?.id === open.row.id ? [problem.message] : []} tone="error" testID="request-problem" />
          {/* The history stays on the server: it is offered only while the server answers. */}
          {answered ? (
            <View style={styles.history}>
              <Button variant="link" size="sm" onPress={onToggleHistory} style={styles.historyToggle} testID="request-history-toggle">
                {history.open ? requestSaid(REQUEST_HISTORY_HIDE) : requestSaid(REQUEST_HISTORY_SHOW)}
              </Button>
              {history.open && history.events === null ? (
                <Text role="body" color="secondary">
                  {requestSaid(REQUESTS_LOADING)}
                </Text>
              ) : null}
              {history.open && history.events !== null
                ? history.events.map((event) => (
                    <Text key={event.id} role="body" color="secondary" testID={`request-event-${event.id}`}>
                      {requestEventLine(event, momentWords(event.at), screenReader())}
                    </Text>
                  ))
                : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Whether anybody asked is the server's to say: this phone may not hold the patient's requests. */}
      {answered && !open && !form.open ? (
        <Text role="reading" color="secondary" testID="request-none">
          {closed.length === 0 ? requestSaid(NO_REQUEST_YET) : requestSaid(NO_OPEN_REQUEST)}
        </Text>
      ) : null}

      {asking ? (
        <View style={styles.block} testID="request-form">
          <Text role="body" color="secondary">
            {requestSaid(REQUEST_IS_NOT_AN_ORDER)}
          </Text>
          <View style={styles.field}>
            <SectionLabel>{requestSaid(ASK_REASON_LABEL)}</SectionLabel>
            {/* The labels are drawn in the screen's language; the values, which are sent, are the list's own. */}
            <ChoiceChips<RequestReason>
              options={shownChoices(ASK_REASON_OPTIONS)}
              value={form.draft.reason}
              onChange={(reason) => onDraft({ reason })}
              labelPrefix={requestSaid(ASK_REASON_LABEL)}
            />
            <Text role="body" color="secondary" testID="request-reasons-draft">
              {recordWord(REQUEST_REASONS_DRAFT_LINE)}
            </Text>
          </View>
          {form.draft.reason === 'other' ? (
            <View style={styles.field}>
              <SectionLabel>{requestSaid(ASK_OTHER_LABEL)}</SectionLabel>
              <Input
                value={form.draft.reasonOther}
                maxLength={REQUEST_LIMITS.reasonOtherMax}
                onChangeText={(reasonOther) => onDraft({ reasonOther })}
                accessibilityLabel={requestSaid(ASK_OTHER_LABEL)}
                // Return puts the keyboard away, so the buttons under the form can be reached.
                returnKeyType="done"
                submitBehavior="blurAndSubmit"
                testID="request-other"
              />
              <Text role="body" color="secondary">
                {requestSaid(ASK_OTHER_HINT)}
              </Text>
            </View>
          ) : null}
          <View style={styles.field}>
            <SectionLabel>{requestSaid(ASK_WHEN_LABEL)}</SectionLabel>
            <ChoiceChips<RequestUrgency>
              options={shownChoices(ASK_WHEN_OPTIONS)}
              value={form.draft.urgency}
              onChange={(urgency) => onDraft({ urgency })}
              labelPrefix={requestSaid(ASK_WHEN_LABEL)}
            />
          </View>
          {form.draft.urgency === 'now' ? (
            <Text role="body" color="secondary" testID="request-when-does">
              {localStaff ? requestSaid(LOCAL_STAFF_NO_NOTICE) : requestSaid(ASK_NOW_DOES)}
            </Text>
          ) : null}
          {form.draft.urgency === 'later' ? (
            <Text role="body" color="secondary" testID="request-when-does">
              {requestSaid(ASK_LATER_DOES)}
            </Text>
          ) : null}
          {form.draft.urgency === 'later' ? (
            <DatePickerField
              label={requestSaid(ASK_DAY_LABEL)}
              value={dateOfDay(form.draft.wantedOn)}
              onChange={(date) => onDraft({ wantedOn: dayOfDate(date) })}
              onClear={() => onDraft({ wantedOn: '' })}
            />
          ) : null}
          <Text role="body" color="secondary">
            {requestSaidTogether(TAKING_OPENS_THE_CHART, WHO_CAN_TAKE)}
          </Text>
          {/* What the form still needs is the form's own words. The server's sentence under it is drawn as it came. */}
          <Notes lines={form.missing.map(requestSaid)} tone="error" testID="request-form-missing" />
          <Notes lines={form.problem ? [form.problem] : []} tone="error" testID="request-form-problem" />
          <View style={styles.buttons}>
            <BigButton label={form.sending ? requestSaid(ASK_SENDING) : requestSaid(SEND_REQUEST_BUTTON)} disabled={form.sending} onPress={onSend} testID="request-send" />
            <BigButton label={requestSaid(ASK_CANCEL)} variant="outline" disabled={form.sending} onPress={onCancelForm} testID="request-form-cancel" />
          </View>
        </View>
      ) : null}

      {closed.length > 0 ? (
        <View style={styles.block} testID="request-earlier">
          <Text role="cardTitle" accessibilityRole="header">
            {requestSaid(EARLIER_REQUESTS)}
          </Text>
          {closed.map(({ row }) => (
            <Text key={row.id} role="body" color="secondary" testID={`request-earlier-${row.id}`}>
              {earlierRequestLine(row, momentWords(row.askedAt), screenReader())}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
};

const NOTHING = () => undefined;
const CLOSED_FORM: AskFormState = { open: false, draft: emptyAskDraft(), missing: [], sending: false, problem: null };

interface SheetProps {
  visible: boolean;
  patientId: string;
  onClose: () => void;
}

const Sheet: React.FC<SheetProps> = ({ visible, patientId, onClose }) => {
  const requests = useAnesthesiaRequests({ kind: 'patient', patientId }, visible);
  const { open, closed } = patientRequestsOnPhone(requests.items);
  const [form, setForm] = useState<AskFormState>(CLOSED_FORM);
  const [history, setHistory] = useState<{ open: boolean; events: AnesthesiaRequestEventRow[] | null }>({ open: false, events: null });
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const { reload, apply } = requests;
  const moves = useRequestMoves({
    onMoved: apply,
    onChanged: useCallback(() => {
      void reload();
      // An open history is read again after every change of the request.
      setHistory((h) => (h.open ? { open: true, events: null } : h));
    }, [reload]),
  });

  const openId = open?.row.id ?? null;
  const answered = requests.server.phase === 'ready';
  useEffect(() => {
    if (!history.open || history.events !== null || !openId || !answered) return;
    let current = true;
    void fetchRequest(openId).then((res) => {
      if (current && live.current) setHistory((h) => (h.open ? { open: true, events: res.ok ? res.data.events : [] } : h));
    });
    return () => {
      current = false;
    };
  }, [history, openId, answered]);

  const send = async () => {
    const read = readAskDraft(form.draft, patientId);
    if (!read.ok) {
      setForm((f) => ({ ...f, missing: read.errors, problem: null }));
      return;
    }
    setForm((f) => ({ ...f, missing: [], problem: null, sending: true }));
    const res = await askForAnesthesia(read.value);
    if (!live.current) return;
    if (res.ok) apply(res.data);
    // Someone asked meanwhile: the open request is on the server, and reading again shows it.
    const done = res.ok || res.code === 'request_open';
    // The server's sentence as it came.
    if (!done) setForm((f) => ({ ...f, sending: false, problem: res.message }));
    await reload();
    if (done && live.current) setForm(CLOSED_FORM);
  };

  const giving = moves.giving;
  return (
    <PanelModal visible={visible} title={giving ? requestSaid(GIVE_TO_TITLE) : requestSaid(REQUEST_CARD_TITLE)} onClose={onClose} testID="request-sheet">
      {giving ? (
        // iOS shows no second sheet over an open one: "Give it to" takes this sheet's place.
        <GiveToPanel giving={giving} sending={moves.busy !== null} onPick={moves.pick} onGive={moves.give} onCancel={moves.cancelGiving} />
      ) : (
        <RequestSheetView
          open={open}
          closed={closed}
          server={requests.server}
          mayAsk={requests.mayAsk}
          localStaff={requests.localStaff}
          now={requests.now}
          form={form}
          busy={moves.busy}
          problem={moves.problem}
          history={history}
          onOpenForm={() => setForm({ ...CLOSED_FORM, open: true })}
          onCancelForm={() => setForm(CLOSED_FORM)}
          onDraft={(change) => setForm((f) => ({ ...f, draft: { ...f.draft, ...change }, missing: [] }))}
          onSend={() => void send()}
          onMove={(row, action) => moves.start(row, action)}
          onToggleHistory={() => setHistory((h) => (h.open ? { open: false, events: null } : { open: true, events: null }))}
        />
      )}
    </PanelModal>
  );
};

/** The sheet on a chart. With the anesthesia record off it draws nothing and runs no query. */
export const AnesthesiaRequestSheet: React.FC<SheetProps> = (props) => {
  const { enabled } = useAnesthesiaFeature();
  if (!enabled || !props.patientId) return null;
  return <Sheet {...props} />;
};

const styles = StyleSheet.create({
  content: { gap: spacing.md },
  block: { gap: spacing.sm },
  field: { gap: spacing.xs },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  history: { gap: spacing.xs, alignItems: 'flex-start' },
  historyToggle: { paddingHorizontal: 0 },
});
