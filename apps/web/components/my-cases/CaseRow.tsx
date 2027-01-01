// apps/web/components/my-cases/CaseRow.tsx
"use client";
//
// One case on a list: order and time, room, patient (initials and record number), operation,
// the viewer's role, who else is on it, status, and the lines that keep a moved or lost case
// from vanishing ("Moved to Room 2", "Taken off by Amira").

import type React from "react";
import Link from "next/link";
import { AlertTriangle, GripVertical, Megaphone, PencilLine, Sparkles } from "lucide-react";
import type { CaseListItem } from "@firstline/shared/my-cases";
import { cn } from "@/lib/utils";
import {
  GAP_WORDS,
  ROLE_WORDS,
  ROW_STATUS_TONE,
  ROW_STATUS_WORDS,
  askedAssignments,
  liveAssignments,
  minutesWord,
  myRoles,
  rowStatus,
  type RowStatus,
} from "./caseListView";
import { FaceRow, FaceStack, callAnswerers } from "./Faces";
import { t } from "@firstline/shared/i18n";
import { shown } from "@/lib/i18n/labels";

const TONE_CLASS: Record<(typeof ROW_STATUS_TONE)[RowStatus], string> = {
  neutral: "border-border bg-muted text-foreground",
  go: "border-green-700/30 bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-300",
  caution: "border-amber-600/40 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  stop: "border-red-700/30 bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-300",
  muted: "border-border bg-background text-muted-foreground",
};

export function StatusChip({ status }: { status: RowStatus }) {
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-caption font-medium whitespace-nowrap", TONE_CLASS[ROW_STATUS_TONE[status]])}>
      {ROW_STATUS_WORDS[status]}
    </span>
  );
}

export interface CaseRowProps {
  c: CaseListItem;
  viewerId: string | null;
  /** Planned start time, when the room's first case has one. */
  time?: string | null;
  /** Place in the room's order as shown (the full room list); else the stored position. */
  place?: number | null;
  showRoom?: boolean;
  showDay?: string | null;
  /** "Moved to Room 2", "Taken off by Amira". */
  note?: string | null;
  /** The draft changes this case (not published yet). */
  drafted?: boolean;
  /** Before-arrival missions mark unconfirmed cases (D17). */
  markToConfirm?: boolean;
  actions?: React.ReactNode;
  /** Drag to order (planners). */
  dragProps?: React.HTMLAttributes<HTMLDivElement> & { draggable?: boolean };
  compact?: boolean;
  /** Why Suggest a plan or Order this day put the case here (next.md §4). */
  reasons?: readonly string[] | null;
  /** Drop a face from the people rail onto the case (planners). */
  dropProps?: React.HTMLAttributes<HTMLDivElement>;
  /** A line under the case from the anesthesia record, when it has one (components/anesthesia-list). */
  facts?: React.ReactNode;
}

export function CaseRow({ c, viewerId, time, place, showRoom, showDay, note, drafted, markToConfirm, actions, dragProps, compact, reasons, dropProps, facts }: CaseRowProps) {
  const status = rowStatus(c, viewerId);
  const mine = myRoles(c, viewerId);
  const people = liveAssignments(c);
  const asks = askedAssignments(c);
  const struck = !!c.cancelledAt || (!!note && note.startsWith("Taken off"));
  const answered = c.cancelledAt ? [] : callAnswerers(c);
  const chips = (
    <div className="flex flex-wrap items-center justify-end gap-1">
      {drafted && (
        <span className="inline-flex items-center gap-1 text-caption text-muted-foreground" title="Changed in the draft, not published yet">
          <PencilLine className="h-3 w-3" aria-hidden />
          Draft
        </span>
      )}
      {(c.toConfirm || (markToConfirm && !c.confirmedAt && !c.cancelledAt && c.status === "planned")) && status !== "to_confirm" && (
        <span className="inline-flex items-center gap-1 text-caption text-amber-800 dark:text-amber-300">
          <AlertTriangle className="h-3 w-3" aria-hidden />
          To confirm
        </span>
      )}
      <StatusChip status={status} />
    </div>
  );
  return (
    <div
      {...dragProps}
      {...dropProps}
      data-case-id={c.id}
      className={cn(
        "group flex items-start gap-3 rounded-lg border border-border bg-card p-3 text-card-foreground",
        compact && "gap-2 p-2",
        drafted && "border-dashed border-foreground/40",
        dragProps?.draggable && "cursor-grab active:cursor-grabbing",
        dragProps?.className,
      )}
    >
      {dragProps?.draggable && !compact && <GripVertical className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />}
      {(c.standby || place != null || c.listPosition != null) && (
        <div className={cn("flex shrink-0 flex-col items-start font-mono text-sm tabular-nums", compact ? "w-8" : "w-10")}>
          <span className="font-semibold">{c.standby ? "SB" : place != null ? `#${place}` : c.listPosition != null ? `#${c.listPosition}` : ""}</span>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link href={`/patient/${c.patientId}`} className={cn("text-sm font-semibold hover:underline", struck && "line-through")}>
            {c.patient.initials}
          </Link>
          {c.patient.mrn && <span className="font-mono text-caption text-muted-foreground">{`#${c.patient.mrn}`}</span>}
          <span className={cn("text-sm", struck && "line-through text-muted-foreground")}>{c.operation}</span>
          {showRoom && <span className="text-caption text-muted-foreground">{c.room ?? "No room"}</span>}
          {showDay && <span className="text-caption text-muted-foreground">{showDay}</span>}
          {time && !c.cancelledAt && <span className="text-caption text-muted-foreground" title="An estimate from the day's start and the planned minutes">{`about ${time}`}</span>}
          {minutesWord(c.plannedMinutes) && !compact && (
            <span className="font-mono text-caption text-muted-foreground">{minutesWord(c.plannedMinutes)}</span>
          )}
        </div>
        {!compact && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-muted-foreground">
            {mine.length > 0 && <span className="font-medium text-foreground">{t("You: {roles}", { roles: mine.map((r) => shown(ROLE_WORDS[r])).join(", ") })}</span>}
            {people
              .filter((a) => a.userId !== viewerId)
              .map((a) => (
                <span key={a.id}>{t("{name} ({role})", { name: a.name, role: shown(ROLE_WORDS[a.role]) })}</span>
              ))}
            {asks
              .filter((a) => a.userId !== viewerId)
              .map((a) => (
                <span key={a.id} className="italic">{t("{name} asked ({role})", { name: a.name, role: shown(ROLE_WORDS[a.role]) })}</span>
              ))}
            {c.status === "planned" && !c.cancelledAt && c.gaps.length > 0 && (
              <span>{t("Needs {gaps}", { gaps: c.gaps.map((g) => shown(GAP_WORDS[g])).join(", ") })}</span>
            )}
          </div>
        )}
        {c.cancelledAt && (
          <span className="text-caption text-red-700 dark:text-red-400">
            {c.cancelledByName
                ? c.cancelReason
                  ? t("Cancelled by {name}: {reason}", { name: c.cancelledByName, reason: c.cancelReason })
                  : t("Cancelled by {name}", { name: c.cancelledByName })
                : c.cancelReason
                  ? t("Cancelled: {reason}", { reason: c.cancelReason })
                  : t("Cancelled")}
          </span>
        )}
        {note && <span className="text-caption font-medium text-amber-800 dark:text-amber-300">{note}</span>}
        {reasons && reasons.length > 0 && (
          <span className="flex items-start gap-1 text-caption text-muted-foreground">
            <Sparkles className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
            <span>{t("Suggested: {reasons}", { reasons: reasons.join(" · ") })}</span>
          </span>
        )}
        {compact && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {!c.cancelledAt ? <FaceStack c={c} /> : <span />}
            {chips}
          </div>
        )}
        {c.openCalls.length > 0 && !compact && (
          <span className="inline-flex items-center gap-1 text-caption text-muted-foreground">
            <Megaphone className="h-3 w-3" aria-hidden />
            {t("Asked who can take {gaps}", { gaps: c.openCalls.map((k) => shown(GAP_WORDS[k.gap])).join(", ") })}
          </span>
        )}
        {answered.length > 0 && !compact && (
          <span className="inline-flex flex-wrap items-center gap-1.5 text-caption text-muted-foreground">
            <Megaphone className="h-3 w-3" aria-hidden />
            <FaceRow people={answered} max={3} label="Answered the call" />
            {t("{names} answered the call", { names: answered.map((p) => (viewerId && p.userId === viewerId ? t("You") : p.name)).join(", ") })}
          </span>
        )}
        {facts}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {!compact && !c.cancelledAt && <FaceStack c={c} />}
        {!compact && chips}
        {actions}
      </div>
    </div>
  );
}
