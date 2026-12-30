// Docs: https://docs.firstline.care/clinicians/anesthesia/asking-for-anesthesia/
// apps/web/components/anesthesia-list/RequestsQueue.tsx
//
// "Asked for, no case yet": the open requests for anesthesia of a mission, drawn under the
// Theatre list's Needs anesthesia line (docs/features/anesthesia/round-2/phases/
// 9-web-request-and-list.md; plan D14, D26).
//
// What a line shows is all anyone sees here who could not already open the chart (Kyle, Q71:
// take it first, then read): initials and record number, the reason, now or later with the day,
// who asked and how long ago, who holds it. A link to the chart is drawn only when the server
// said this person can open it today. Every button comes from the server's list of moves for
// this person; the browser decides none.
//
// Nothing blinks, sounds or is coloured by urgency or age. "Now" comes before "later"; "not
// taken" is said in words. Nothing is drawn while the Beta feature is off, for someone the
// server does not answer, or while there is no open request.
"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  LOCAL_STAFF_NO_NOTICE,
  OPEN_CHART_LINK,
  REQUESTS_QUEUE_TITLE,
  TAKING_OPENS_THE_CHART,
  WHO_CAN_TAKE,
  requestLineWords,
  requestQueueOrder,
  type AnesthesiaRequestRow,
  type AnesthesiaRequestsResponse,
  type RequestAbout,
  type RequestAction,
} from "@firstline/shared/anesthesia";
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import { useOrg } from "@/components/org/OrgProvider";
import { BetaBadge } from "@/components/patient-chart/anesthesia/BetaBadge";
import { fetchMissionRequests } from "@/components/patient-chart/anesthesia/anesthesiaApi";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RequestHeadLine, RequestPeopleLines } from "./RequestLine";
import { RequestMoveButtons, movesOf, useRequestMoves } from "./RequestMoves";

/** The path of a patient's chart. */
const chartHref = (patientId: string) => `/patient/${encodeURIComponent(patientId)}`;

export interface RequestsQueueViewProps {
  /** The mission's requests as the server sent them; closed ones are left out here. */
  requests: readonly AnesthesiaRequestRow[];
  about: Readonly<Record<string, RequestAbout>>;
  now: Date;
  /** The move being sent, and the server's words for the last refusal, by request. */
  busy?: { id: string; action: RequestAction } | null;
  problem?: { id: string; message: string } | null;
  onMove: (row: AnesthesiaRequestRow, action: RequestAction) => void;
}

/** The queue as it is drawn. Holds no state and asks the server nothing. Null with no open request. */
export function RequestsQueueView({ requests, about, now, busy = null, problem = null, onMove }: RequestsQueueViewProps) {
  const open = requestQueueOrder(requests);
  if (open.length === 0) return null;
  const localStaff = open.some((row) => about[row.id]?.localStaff);
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3" data-requests-queue>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-medium text-foreground">{`${REQUESTS_QUEUE_TITLE} (${open.length})`}</h3>
        <BetaBadge />
      </div>
      <p className="text-caption text-muted-foreground" data-requests-hint>
        {TAKING_OPENS_THE_CHART} {WHO_CAN_TAKE}
      </p>
      {localStaff && (
        <p className="text-caption text-muted-foreground" data-requests-local-staff>
          {LOCAL_STAFF_NO_NOTICE}
        </p>
      )}
      <ul className="flex flex-col">
        {open.map((row) => {
          const told = about[row.id];
          const words = requestLineWords(row, told, now);
          return (
            <li
              key={row.id}
              className="flex flex-col gap-1 border-b border-border py-2 last:border-b-0"
              data-request={row.id}
              data-request-state={words.takenBy ? "taken" : "open"}
            >
              <RequestHeadLine words={words} />
              <RequestPeopleLines words={words} />
              {(movesOf(told).length > 0 || told?.canOpenChart) && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <RequestMoveButtons
                    moves={movesOf(told)}
                    busy={busy?.id === row.id ? busy.action : null}
                    forWhom={words.initials}
                    onMove={(action) => onMove(row, action)}
                  />
                  {told?.canOpenChart && (
                    <Link
                      href={chartHref(row.patientId)}
                      className={cn(buttonVariants({ intent: "link", size: "sm" }), "h-auto px-0")}
                      aria-label={`${OPEN_CHART_LINK}: ${words.initials}`}
                      data-request-chart
                    >
                      {OPEN_CHART_LINK}
                    </Link>
                  )}
                </div>
              )}
              {problem?.id === row.id && (
                <p role="alert" className="text-caption text-foreground" data-request-problem>
                  {problem.message}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The time, read again every half minute, so "4 min ago" stays true while the page is open. */
function useNow(everyMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), everyMs);
    return () => window.clearInterval(timer);
  }, [everyMs]);
  return now;
}

const queueKey = (missionId: string | null) => ["anesthesia-requests", missionId ?? "org"] as const;

/**
 * The queue for a mission's Theatre list (`null`: the organization's own list), or `undefined`
 * when there is nothing to draw: the Beta feature is off, the server does not answer this
 * person about the mission, or no request is open. The list is read again every minute and
 * when the window is looked at again; nothing announces a new line.
 */
export function useRequestsQueue(missionId: string | null, enabled = true): React.ReactNode | undefined {
  const on = (useOrg().betaFeatures ?? []).includes(ANESTHESIA_RECORD_FEATURE);
  const client = useQueryClient();
  const now = useNow();
  const query = useQuery<AnesthesiaRequestsResponse>({
    queryKey: queueKey(missionId),
    queryFn: () => fetchMissionRequests(missionId),
    enabled: on && enabled,
    staleTime: 15_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const reload = useCallback(() => {
    void client.invalidateQueries({ queryKey: queueKey(missionId) });
  }, [client, missionId]);
  const moves = useRequestMoves(reload);

  if (!on || !enabled || !query.data) return undefined;
  if (requestQueueOrder(query.data.requests).length === 0) return undefined;
  return (
    <>
      <RequestsQueueView
        requests={query.data.requests}
        about={query.data.about}
        now={now}
        busy={moves.busy}
        problem={moves.problem}
        onMove={(row, action) => moves.start(row, action)}
      />
      {moves.dialogs}
    </>
  );
}
