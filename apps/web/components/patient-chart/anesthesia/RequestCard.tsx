// Docs: https://docs.firstline.care/clinicians/anesthesia/asking-for-anesthesia/
// apps/web/components/patient-chart/anesthesia/RequestCard.tsx
//
// Asking for anesthesia from a chart (docs/features/anesthesia/round-2/phases/
// 9-web-request-and-list.md; plan D14, D26): the open request with how many people were told,
// who holds it and its history, the form that makes one, and the requests that are closed.
//
// The browser decides no right. Whether this person may ask, and every button of a request,
// comes from the server's answer (`mayAsk`, `about.moves`); a refusal is shown in the server's
// words. A request is not an order: the form asks for a reason from a draft list and for now or
// later, and proposes nothing. Nothing here blinks, sounds or is coloured by urgency.
"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  ASK_BUTTON,
  ASK_CANCEL,
  ASK_DAY_LABEL,
  ASK_LATER_DOES,
  ASK_NOT_SENT,
  ASK_NOW_DOES,
  ASK_OTHER_HINT,
  ASK_OTHER_LABEL,
  ASK_REASON_LABEL,
  ASK_REASON_OPTIONS,
  ASK_REASON_PLACEHOLDER,
  ASK_SENDING,
  ASK_WHEN_LABEL,
  ASK_WHEN_OPTIONS,
  EARLIER_REQUESTS,
  LOAD_REQUESTS_FAILED,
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
  isOpenRequest,
  readAskDraft,
  requestEventLine,
  requestLineWords,
  requestToldWords,
  type AnesthesiaRequestEventRow,
  type AnesthesiaRequestRow,
  type AnesthesiaRequestsResponse,
  type AskDraft,
  type RequestAction,
  type RequestReason,
  type RequestUrgency,
} from "@firstline/shared/anesthesia";
import { RequestPeopleLines } from "@/components/anesthesia-list/RequestLine";
import { RequestMoveButtons, movesOf, useRequestMoves } from "@/components/anesthesia-list/RequestMoves";
import { Alert, AlertDescription } from "@/components/ui/Alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AnesthesiaApiError, askForAnesthesia, fetchPatientRequests, fetchRequest } from "./anesthesiaApi";

const card = "flex flex-col gap-3 rounded-lg border border-border bg-card p-4 text-card-foreground";
const quiet = "text-sm text-muted-foreground";

// The card's own words live in @firstline/shared/anesthesia (requestViews.ts), where the phone
// reads them too. These names are kept for the files that import them from here.
export { EARLIER_REQUESTS, LOAD_REQUESTS_FAILED };
export const HISTORY_SHOW = REQUEST_HISTORY_SHOW;
export const HISTORY_HIDE = REQUEST_HISTORY_HIDE;

export type RequestsLoad = { phase: "loading" } | { phase: "failed"; message: string } | { phase: "ready"; data: AnesthesiaRequestsResponse };

export interface AskFormState {
  open: boolean;
  draft: AskDraft;
  /** What the form still needs, in its own words. */
  missing: readonly string[];
  sending: boolean;
  /** The server's words when it refused. */
  problem: string | null;
}

export interface RequestCardViewProps {
  load: RequestsLoad;
  now: Date;
  form: AskFormState;
  /** The move being sent and the server's words for the last refusal, by request. */
  busy?: { id: string; action: RequestAction } | null;
  problem?: { id: string; message: string } | null;
  /** The open request's history, when it was asked for. */
  history?: { open: boolean; events: readonly AnesthesiaRequestEventRow[] | null };
  formatTime?: (iso: string) => string;
  onOpenForm: () => void;
  onCancelForm: () => void;
  onDraft: (change: Partial<AskDraft>) => void;
  onSend: () => void;
  onMove: (row: AnesthesiaRequestRow, action: RequestAction) => void;
  onToggleHistory: () => void;
}

const defaultTime = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** The card as it is drawn. Holds no state and asks the server nothing. */
export function RequestCardView({
  load,
  now,
  form,
  busy = null,
  problem = null,
  history = { open: false, events: null },
  formatTime = defaultTime,
  onOpenForm,
  onCancelForm,
  onDraft,
  onSend,
  onMove,
  onToggleHistory,
}: RequestCardViewProps) {
  const data = load.phase === "ready" ? load.data : null;
  const open = data?.requests.find((r) => isOpenRequest(r)) ?? null;
  const closed = data?.requests.filter((r) => !isOpenRequest(r)) ?? [];
  const about = open ? data?.about[open.id] : undefined;
  const words = open ? requestLineWords(open, about, now) : null;
  // The server says who may ask; the form is offered to nobody else.
  const mayAsk = data?.mayAsk === true;

  return (
    <section className={card} data-anesthesia-request data-request-card={load.phase === "ready" ? (open ? (words?.takenBy ? "taken" : "open") : "none") : load.phase}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold text-foreground">{REQUEST_CARD_TITLE}</h3>
        {mayAsk && !form.open && (
          <Button type="button" intent="primary" size="sm" onClick={onOpenForm} data-request-ask>
            {ASK_BUTTON}
          </Button>
        )}
      </div>

      {load.phase === "loading" && (
        <div className={`flex items-center gap-2 ${quiet}`}>
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {REQUESTS_LOADING}
        </div>
      )}
      {load.phase === "failed" && (
        <Alert variant="destructive" data-request-load-failed>
          <AlertDescription>{load.message}</AlertDescription>
        </Alert>
      )}

      {open && words && (
        <div className="flex flex-col gap-2" data-request={open.id}>
          <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="min-w-0 break-words text-sm font-medium text-foreground">{words.reason}</span>
            <span className={quiet}>{words.when}</span>
          </p>
          <RequestPeopleLines words={words} />
          {!words.takenBy && !words.notTaken && <p className="text-caption text-muted-foreground">{NOBODY_TOOK_IT_YET}</p>}
          <p className="text-sm text-foreground" data-request-told>
            {requestToldWords(open, about)}
          </p>
          <RequestMoveButtons moves={movesOf(about)} busy={busy?.id === open.id ? busy.action : null} onMove={(action) => onMove(open, action)} />
          {problem?.id === open.id && (
            <Alert variant="destructive" data-request-problem>
              <AlertDescription>{problem.message}</AlertDescription>
            </Alert>
          )}
          <div className="flex flex-col gap-1">
            <Button
              type="button"
              intent="link"
              size="sm"
              className="h-auto w-fit px-0"
              aria-expanded={history.open}
              onClick={onToggleHistory}
              data-request-history-toggle
            >
              {history.open ? REQUEST_HISTORY_HIDE : REQUEST_HISTORY_SHOW}
            </Button>
            {history.open && history.events === null && <p className="text-caption text-muted-foreground">{REQUESTS_LOADING}</p>}
            {history.open && history.events !== null && (
              <ol className="flex flex-col gap-0.5" data-request-history>
                {history.events.map((event) => (
                  <li key={event.id} className="text-caption text-muted-foreground">
                    {requestEventLine(event, formatTime(event.at))}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}

      {data && !open && !form.open && (
        <p className={quiet} data-request-none>
          {closed.length === 0 ? NO_REQUEST_YET : NO_OPEN_REQUEST}
        </p>
      )}

      {data && form.open && mayAsk && (
        <form
          className="flex flex-col gap-3"
          data-request-form
          onSubmit={(event) => {
            event.preventDefault();
            onSend();
          }}
        >
          <p className={quiet}>{REQUEST_IS_NOT_AN_ORDER}</p>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="request-reason">{ASK_REASON_LABEL}</Label>
            <Select value={form.draft.reason} onValueChange={(value) => onDraft({ reason: value as RequestReason })}>
              <SelectTrigger id="request-reason" className="w-full sm:w-80">
                <SelectValue placeholder={ASK_REASON_PLACEHOLDER} />
              </SelectTrigger>
              <SelectContent>
                {ASK_REASON_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-caption text-muted-foreground" data-request-reasons-draft>
              {REQUEST_REASONS_DRAFT_LINE}
            </p>
          </div>
          {form.draft.reason === "other" && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="request-other">{ASK_OTHER_LABEL}</Label>
              <Input
                id="request-other"
                value={form.draft.reasonOther}
                maxLength={REQUEST_LIMITS.reasonOtherMax}
                onChange={(event) => onDraft({ reasonOther: event.target.value })}
                aria-describedby="request-other-hint"
              />
              <p id="request-other-hint" className="text-caption text-muted-foreground">
                {ASK_OTHER_HINT}
              </p>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <span id="request-when-label" className="text-sm font-medium text-foreground">
              {ASK_WHEN_LABEL}
            </span>
            <RadioGroup
              value={form.draft.urgency}
              onValueChange={(value) => onDraft({ urgency: value as RequestUrgency })}
              aria-labelledby="request-when-label"
              className="flex flex-wrap gap-x-6 gap-y-2"
            >
              {ASK_WHEN_OPTIONS.map((option) => (
                <div key={option.value} className="flex min-h-9 items-center gap-2">
                  <RadioGroupItem value={option.value} id={`request-${option.value}`} />
                  <Label htmlFor={`request-${option.value}`} className="font-normal">
                    {option.label}
                  </Label>
                </div>
              ))}
            </RadioGroup>
            {form.draft.urgency === "now" && (
              <p className="text-caption text-muted-foreground" data-request-when-does>
                {data.localStaff ? LOCAL_STAFF_NO_NOTICE : ASK_NOW_DOES}
              </p>
            )}
            {form.draft.urgency === "later" && (
              <p className="text-caption text-muted-foreground" data-request-when-does>
                {ASK_LATER_DOES}
              </p>
            )}
          </div>
          {form.draft.urgency === "later" && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="request-day">{ASK_DAY_LABEL}</Label>
              <Input id="request-day" type="date" className="w-full sm:w-52" value={form.draft.wantedOn} onChange={(event) => onDraft({ wantedOn: event.target.value })} />
            </div>
          )}
          <p className="text-caption text-muted-foreground">
            {TAKING_OPENS_THE_CHART} {WHO_CAN_TAKE}
          </p>
          {form.missing.length > 0 && (
            <Alert variant="destructive" data-request-form-missing>
              <AlertDescription>{form.missing.join(" ")}</AlertDescription>
            </Alert>
          )}
          {form.problem && (
            <Alert variant="destructive" data-request-form-problem>
              <AlertDescription>{form.problem}</AlertDescription>
            </Alert>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" intent="primary" size="sm" disabled={form.sending} data-request-send>
              {form.sending ? ASK_SENDING : SEND_REQUEST_BUTTON}
            </Button>
            <Button type="button" size="sm" intent="outline" disabled={form.sending} onClick={onCancelForm}>
              {ASK_CANCEL}
            </Button>
          </div>
        </form>
      )}

      {closed.length > 0 && (
        <div className="flex flex-col gap-1 border-t border-border pt-3" data-request-earlier>
          <h4 className="text-sm font-medium text-foreground">{EARLIER_REQUESTS}</h4>
          <ul className="flex flex-col gap-1">
            {closed.map((r) => (
              <li key={r.id} className="text-caption text-muted-foreground">
                {earlierRequestLine(r, formatTime(r.askedAt))}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

const CLOSED_FORM: AskFormState = { open: false, draft: emptyAskDraft(), missing: [], sending: false, problem: null };

/** The card on a chart: loads the patient's requests, sends a new one, and moves the open one. */
export function RequestCard({ patientId }: { patientId: string }) {
  const [load, setLoad] = useState<RequestsLoad>({ phase: "loading" });
  const [form, setForm] = useState<AskFormState>(CLOSED_FORM);
  const [history, setHistory] = useState<{ open: boolean; events: AnesthesiaRequestEventRow[] | null }>({ open: false, events: null });
  const [now, setNow] = useState(() => new Date());

  const reload = useCallback(async () => {
    if (!patientId) return;
    try {
      const data = await fetchPatientRequests(patientId);
      setLoad({ phase: "ready", data });
      setNow(new Date());
    } catch (error) {
      setLoad({ phase: "failed", message: error instanceof Error && error.message ? error.message : LOAD_REQUESTS_FAILED });
    }
  }, [patientId]);

  useEffect(() => {
    void reload();
  }, [reload]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const openId = load.phase === "ready" ? (load.data.requests.find((r) => isOpenRequest(r))?.id ?? null) : null;
  const readHistory = useCallback(async (id: string) => {
    try {
      setHistory({ open: true, events: (await fetchRequest(id)).events });
    } catch {
      setHistory({ open: true, events: [] });
    }
  }, []);

  const moves = useRequestMoves(
    useCallback(() => {
      void reload();
      setHistory((h) => (h.open ? { open: true, events: null } : h));
    }, [reload]),
  );
  // An open history is read again after every change of the request.
  useEffect(() => {
    if (history.open && history.events === null && openId) void readHistory(openId);
  }, [history, openId, readHistory]);

  const send = async () => {
    const read = readAskDraft(form.draft, patientId);
    if (!read.ok) {
      setForm((f) => ({ ...f, missing: read.errors, problem: null }));
      return;
    }
    setForm((f) => ({ ...f, missing: [], problem: null, sending: true }));
    try {
      await askForAnesthesia(read.value);
      setForm(CLOSED_FORM);
    } catch (error) {
      // Someone asked meanwhile: the open request is on the server, and reading again shows it.
      const already = error instanceof AnesthesiaApiError && error.code === "request_open";
      setForm((f) => (already ? CLOSED_FORM : { ...f, sending: false, problem: error instanceof Error ? error.message : ASK_NOT_SENT }));
    }
    await reload();
  };

  return (
    <>
      <RequestCardView
        load={load}
        now={now}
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
      {moves.dialogs}
    </>
  );
}

export default RequestCard;
