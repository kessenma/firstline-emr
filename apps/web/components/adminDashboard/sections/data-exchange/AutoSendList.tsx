// apps/web/components/adminDashboard/sections/data-exchange/AutoSendList.tsx
// One queue list of automatic sending (opened from the card's counts): record number, name,
// since, reasons; Send by hand opens the usual send for that patient (overwrite can be chosen
// there, Q114) and Retry queues the row again. Names come from the list route (no log row).
"use client";

import React from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { QueueRow } from "@/lib/fhir/autosend/api";
import { reasonText } from "./connectionDisplay";
import { COUNT_ITEMS, dueText, LIST_HELP, sinceText } from "./autoSendDisplay";
import type { AutoSendViewModel } from "./useAutoSendViewModel";

const RETRY_STATES = new Set(["needs_attention", "failed", "not_ready"]);
const BY_HAND_STATES = new Set(["needs_attention", "failed", "from_file"]);

export function AutoSendList({ avm }: { avm: AutoSendViewModel }) {
  const state = avm.openList;
  if (!state) return null;
  const label = COUNT_ITEMS.find((c) => c.state === state)?.label ?? state;
  const rows = avm.listRows;
  // Retry needs sending on; Send by hand always works.
  const on = avm.status?.mode !== "off";
  const canRetryAll = on && (state === "needs_attention" || state === "failed") && rows.length > 1;
  return (
    <div className="flex flex-col gap-2" data-testid={`auto-send-list-${state}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h4 className="text-sm font-medium">{label}</h4>
          <p className="text-xs text-muted-foreground">{LIST_HELP[state]}</p>
        </div>
        {canRetryAll && (
          <Button type="button" size="sm" variant="outline" onClick={() => avm.retry.mutate(null)} disabled={avm.retry.isPending}>
            Retry all
          </Button>
        )}
      </div>
      {avm.listLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : avm.listError ? (
        <p className="text-sm text-destructive">{avm.listError.message}</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nobody here.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
          {rows.map((r) => (
            <Row key={r.patientId} row={r} avm={avm} />
          ))}
        </ul>
      )}
      {avm.hasMore && (
        <div>
          <Button type="button" size="sm" variant="ghost" onClick={avm.loadMore} disabled={avm.loadingMore}>
            {avm.loadingMore && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
            Show more
          </Button>
        </div>
      )}
    </div>
  );
}

function Row({ row, avm }: { row: QueueRow; avm: AutoSendViewModel }) {
  const canRetry = avm.status?.mode !== "off" && RETRY_STATES.has(row.state);
  const retrying = avm.retry.isPending && avm.retry.variables === row.patientId;
  return (
    <li className="flex flex-col gap-1.5 px-3 py-2 text-sm sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <a
            href={`/patient/${encodeURIComponent(row.patientId)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            {row.name}
          </a>
          {row.recordNumber && <span className="text-xs tabular-nums text-muted-foreground">{`No. ${row.recordNumber}`}</span>}
          <span className="text-xs tabular-nums text-muted-foreground">
            {row.state === "waiting"
              ? `changed ${sinceText(row.since, avm.now)} · ${dueText(row.dueAt, avm.now)}`
              : row.state === "sent" && row.lastSentAt
                ? `sent ${sinceText(row.lastSentAt, avm.now)}`
                : sinceText(row.since, avm.now)}
          </span>
        </div>
        {row.reasons.length > 0 && (
          <ul className="flex flex-col text-xs text-amber-700 dark:text-amber-300">
            {row.reasons.map((x) => (
              <li key={x}>{reasonText(x)}</li>
            ))}
          </ul>
        )}
      </div>
      {(BY_HAND_STATES.has(row.state) || canRetry) && (
        <div className="flex shrink-0 flex-wrap gap-2">
          {BY_HAND_STATES.has(row.state) && (
            <Button type="button" size="sm" variant="outline" onClick={() => avm.sendByHand(row)}>
              Send by hand
            </Button>
          )}
          {canRetry && (
            <Button type="button" size="sm" variant="ghost" onClick={() => avm.retry.mutate(row.patientId)} disabled={retrying}>
              {retrying && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              Retry
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
