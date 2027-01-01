// apps/web/components/anesthesia-list/RequestMoves.tsx
//
// The buttons of a request for anesthesia, for the chart's card and the Theatre list's queue
// (docs/features/anesthesia/round-2/phases/9-web-request-and-list.md).
//
// The browser decides no right here. A button is drawn only for a move the server's answer
// lists for this person (`about.moves`, worked out by the same rules PATCH decides by), and a
// refusal is shown in the server's own words. "Give it to" offers the people the server names
// (`giveTo`), and nobody else.
"use client";

import React, { useCallback, useState } from "react";
import {
  NOBODY_ELSE_COULD_TAKE,
  REQUEST_MOVE_LABELS,
  leadLabelOfMarkers,
  type AnesthesiaRequestResponse,
  type AnesthesiaRequestRow,
  type RequestAbout,
  type RequestAction,
  type RequestCandidate,
} from "@firstline/shared/anesthesia";
import { fetchRequest, moveRequest } from "@/components/patient-chart/anesthesia/anesthesiaApi";
import { Alert, AlertDescription } from "@/components/ui/Alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { LeadLabel } from "@/components/ui/lead-label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

/** The two moves that end a request ask once more before they are sent. */
const CONFIRMED: Partial<Record<RequestAction, { title: string; description: string }>> = {
  withdraw: {
    title: "Withdraw this request?",
    description: "The request closes. Whoever took it is told and stays on the patient's care team until they leave it. A new request can be made afterwards.",
  },
  close: {
    title: "Close this request as done?",
    description: "The request closes and the person who asked is told. A new request can be made afterwards.",
  },
};

export const GIVE_TO_TITLE = "Give this request to";
export const GIVE_TO_HINT = "The people who could take it. The person you pick joins the patient's care team and is told; they can give it back.";
export const GIVE_TO_LOADING = "Loading who could take it…";
export const GIVE_BUTTON = "Give it";

// ── The buttons ────────────────────────────────────────────────────────────────────────────

export interface RequestMoveButtonsProps {
  /** The moves the server listed for this person, in its order. Nothing else is drawn. */
  moves: readonly RequestAction[];
  /** The move being sent, if one is. */
  busy?: RequestAction | null;
  /** Who the request is for, added to each button's name for a screen reader ("… for Z.M."). */
  forWhom?: string;
  onMove: (action: RequestAction) => void;
}

export function RequestMoveButtons({ moves, busy = null, forWhom, onMove }: RequestMoveButtonsProps) {
  if (moves.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" data-request-moves>
      {moves.map((action) => (
        <Button
          key={action}
          type="button"
          size="sm"
          intent={action === "take" ? "primary" : "outline"}
          disabled={busy !== null}
          onClick={() => onMove(action)}
          data-request-move={action}
          {...(forWhom ? { "aria-label": `${REQUEST_MOVE_LABELS[action]}: request for ${forWhom}` } : {})}
        >
          {busy === action ? `${REQUEST_MOVE_LABELS[action]}…` : REQUEST_MOVE_LABELS[action]}
        </Button>
      ))}
    </div>
  );
}

// ── "Give it to": the people the server named ──────────────────────────────────────────────

export interface GiveToChoicesProps {
  /** Null while the server is asked. */
  people: readonly RequestCandidate[] | null;
  picked: string;
  onPick: (userId: string) => void;
  problem?: string | null;
}

/** The inside of the "Give it to" dialog, drawn without the dialog so a test can read it. */
export function GiveToChoices({ people, picked, onPick, problem }: GiveToChoicesProps) {
  return (
    <div className="flex flex-col gap-3" data-give-to>
      {problem && (
        <Alert variant="destructive" data-give-to-problem>
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      )}
      {people === null && !problem && <p className="text-sm text-muted-foreground">{GIVE_TO_LOADING}</p>}
      {people !== null && people.length === 0 && !problem && <p className="text-sm text-muted-foreground">{NOBODY_ELSE_COULD_TAKE}</p>}
      {people !== null && people.length > 0 && (
        <RadioGroup value={picked} onValueChange={onPick} aria-label={GIVE_TO_TITLE} className="max-h-72 overflow-y-auto">
          {people.map((person) => (
            <div key={person.userId} className="flex min-h-9 flex-wrap items-center gap-x-2 gap-y-1" data-give-to-person={person.userId}>
              <RadioGroupItem value={person.userId} id={`give-to-${person.userId}`} />
              <Label htmlFor={`give-to-${person.userId}`} className="text-sm font-normal">
                {person.name}
              </Label>
              <LeadLabel label={leadLabelOfMarkers(person.leads)} />
            </div>
          ))}
        </RadioGroup>
      )}
    </div>
  );
}

// ── Sending a move ─────────────────────────────────────────────────────────────────────────

interface Target {
  id: string;
}

export interface RequestMovesState {
  /** The request and move being sent. */
  busy: { id: string; action: RequestAction } | null;
  /** The server's words for the last move it refused, by request. */
  problem: { id: string; message: string } | null;
  /** Starts a move: sends it, or asks first (withdraw, close), or opens "Give it to". */
  start: (row: Target, action: RequestAction) => void;
  dialogs: React.ReactNode;
}

/**
 * Sends a request's moves. `onChanged` is called after every answer, a refusal included: what
 * the page shows is read again from the server, since a refusal usually means the request
 * changed meanwhile (someone else took it).
 */
export function useRequestMoves(onChanged: (answer: AnesthesiaRequestResponse | null) => void): RequestMovesState {
  const [busy, setBusy] = useState<RequestMovesState["busy"]>(null);
  const [problem, setProblem] = useState<RequestMovesState["problem"]>(null);
  const [confirm, setConfirm] = useState<{ id: string; action: RequestAction } | null>(null);
  const [giving, setGiving] = useState<{ id: string; people: RequestCandidate[] | null; picked: string; problem: string | null } | null>(null);

  const send = useCallback(
    async (id: string, action: RequestAction, toUserId?: string) => {
      setBusy({ id, action });
      try {
        const answer = await moveRequest(id, action, toUserId);
        setProblem(null);
        onChanged(answer);
        return true;
      } catch (error) {
        setProblem({ id, message: error instanceof Error ? error.message : "The request could not be changed." });
        onChanged(null);
        return false;
      } finally {
        setBusy(null);
      }
    },
    [onChanged],
  );

  const start = useCallback(
    (row: Target, action: RequestAction) => {
      if (CONFIRMED[action]) {
        setConfirm({ id: row.id, action });
        return;
      }
      if (action === "give_to") {
        setGiving({ id: row.id, people: null, picked: "", problem: null });
        fetchRequest(row.id, true)
          .then((answer) => setGiving((g) => (g && g.id === row.id ? { ...g, people: answer.giveTo ?? [] } : g)))
          .catch((error) =>
            setGiving((g) => (g && g.id === row.id ? { ...g, people: [], problem: error instanceof Error ? error.message : "The list could not be loaded." } : g)),
          );
        return;
      }
      void send(row.id, action);
    },
    [send],
  );

  const asked = confirm ? CONFIRMED[confirm.action] : undefined;
  const dialogs = (
    <>
      <Dialog open={!!confirm} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{asked?.title ?? ""}</DialogTitle>
            <DialogDescription>{asked?.description ?? ""}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button type="button" intent="outline" onClick={() => setConfirm(null)}>
              Keep it
            </Button>
            <Button
              type="button"
              intent="primary"
              onClick={() => {
                const c = confirm;
                setConfirm(null);
                if (c) void send(c.id, c.action);
              }}
              data-request-confirm
            >
              {confirm ? REQUEST_MOVE_LABELS[confirm.action] : ""}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!giving} onOpenChange={(open) => !open && setGiving(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{GIVE_TO_TITLE}</DialogTitle>
            <DialogDescription>{GIVE_TO_HINT}</DialogDescription>
          </DialogHeader>
          <GiveToChoices
            people={giving?.people ?? null}
            picked={giving?.picked ?? ""}
            problem={giving?.problem}
            onPick={(userId) => setGiving((g) => (g ? { ...g, picked: userId } : g))}
          />
          <DialogFooter className="gap-2">
            <Button type="button" intent="outline" onClick={() => setGiving(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              intent="primary"
              disabled={!giving?.picked || busy !== null}
              onClick={async () => {
                const g = giving;
                if (!g?.picked) return;
                // A refusal stays in the dialog, in the server's words; a success closes it.
                setBusy({ id: g.id, action: "give_to" });
                try {
                  const answer = await moveRequest(g.id, "give_to", g.picked);
                  setProblem(null);
                  setGiving(null);
                  onChanged(answer);
                } catch (error) {
                  setGiving((now) => (now ? { ...now, problem: error instanceof Error ? error.message : "The request could not be given." } : now));
                  onChanged(null);
                } finally {
                  setBusy(null);
                }
              }}
              data-give-to-send
            >
              {GIVE_BUTTON}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );

  return { busy, problem, start, dialogs };
}

/** The moves of one request as its answer lists them, or none without an answer about it. */
export const movesOf = (about: RequestAbout | null | undefined): readonly RequestAction[] => about?.moves ?? [];

/** Whether a row is the one a move is being sent for. */
export const busyFor = (state: Pick<RequestMovesState, "busy">, row: Pick<AnesthesiaRequestRow, "id">): RequestAction | null =>
  state.busy?.id === row.id ? state.busy.action : null;
