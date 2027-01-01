// apps/web/components/my-cases/DayQueues.tsx
"use client";
//
// Beside the Day view's rooms: the Waiting pool (patients with no case yet, so nowhere else on
// the page) and the day's gaps. Cases that need a surgeon or anesthesia are already in the
// rooms below, with a dashed face where the person is missing, so the gaps card names them
// in one line each and jumps to them instead of drawing every case a second time.

import type React from "react";
import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import type { CaseListItem, CaseSettings, WaitingPatient } from "@firstline/shared/my-cases";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { NO_ROOM, anesthesiaQueueHint, anesthesiaQueueTitle } from "./caseListView";
import { WaitingList, type WaitingSlots } from "./WaitingList";
import { t, plural } from "@firstline/shared/i18n";

/** Scroll to a case on the page and outline it for a moment. */
export function jumpToCase(id: string) {
  const el = document.querySelector<HTMLElement>(`[data-case-id="${CSS.escape(id)}"]`);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.add("ring-2", "ring-foreground");
  window.setTimeout(() => el.classList.remove("ring-2", "ring-foreground"), 1600);
}

/** "Room 1 #2 A.B." for a gap line. */
export function gapLabel(c: Pick<CaseListItem, "room" | "listPosition" | "standby" | "patient">): string {
  const where = c.standby ? "Standby" : `${c.room?.trim() || NO_ROOM}${c.listPosition != null ? ` #${c.listPosition}` : ""}`;
  return `${where} ${c.patient.initials}`;
}

/** "Tue 29" for a gap in a range of days. */
export function shortDay(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()]} ${d.getUTCDate()}`;
}

/** A range's gaps in day, room and place order (cases with no day last). */
export function gapOrder<T extends Pick<CaseListItem, "plannedOn" | "room" | "listPosition" | "standby">>(cases: readonly T[]): T[] {
  const key = (c: T) => [c.plannedOn ?? "9999", c.standby ? "~" : (c.room?.trim() ?? "~"), String(c.listPosition ?? 999).padStart(4, "0")].join("|");
  // Code-point order, so "~" (standby, no room) sorts after every room name.
  return [...cases].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}

/** At most this many gaps per kind before "+n more". */
export const GAP_LINE_MAX = 4;

function GapLine({ title, hint, cases, withDay }: { title: string; hint?: string; cases: readonly CaseListItem[]; withDay?: boolean }) {
  const [open, setOpen] = useState(false);
  if (cases.length === 0) return null;
  const ordered = gapOrder(cases);
  const shown = open ? ordered : ordered.slice(0, GAP_LINE_MAX);
  const more = ordered.length - shown.length;
  return (
    <div className="flex flex-col gap-1">
      <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden />
        {`${title} (${cases.length})`}
      </p>
      {hint && <p className="text-caption text-muted-foreground">{hint}</p>}
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {shown.map((c) => (
          <Button key={c.id} type="button" intent="link" size="sm" className="h-auto px-0" onClick={() => jumpToCase(c.id)}>
            {withDay && c.plannedOn ? `${shortDay(c.plannedOn)} · ${gapLabel(c)}` : gapLabel(c)}
          </Button>
        ))}
        {(more > 0 || open) && ordered.length > GAP_LINE_MAX && (
          <Button type="button" intent="link" size="sm" className="h-auto px-0 text-muted-foreground" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? "Show fewer" : `+${more} more`}
          </Button>
        )}
      </div>
    </div>
  );
}

export function DayQueues({
  waiting,
  showWaiting = true,
  missingSurgeon,
  missingAnesthesia,
  anesthesiaSource,
  canPlan,
  onPlan,
  slots,
  teamFilled = 0,
  underAnesthesia,
}: {
  waiting: readonly WaitingPatient[];
  /** Day view: the Waiting pool beside the gaps (Week and Mission show it on the board). */
  showWaiting?: boolean;
  missingSurgeon: readonly CaseListItem[];
  missingAnesthesia: readonly CaseListItem[];
  anesthesiaSource: CaseSettings["anesthesiaSource"];
  canPlan: boolean;
  onPlan: (w: WaitingPatient) => void;
  slots?: WaitingSlots;
  /** Places a room team will fill on publish (not counted as gaps). */
  teamFilled?: number;
  /**
   * A block drawn at the end of the gaps card, under the anesthesia line (the anesthesia
   * record's queue of requests, components/anesthesia-list). Leave it out when it has nothing
   * to draw: with it, the card shows in Week and Mission even when no case has a gap.
   */
  underAnesthesia?: React.ReactNode;
}) {
  const none = missingSurgeon.length === 0 && missingAnesthesia.length === 0;
  if (!showWaiting && none && !underAnesthesia) return null;
  return (
    <section aria-label={showWaiting ? "Waiting and gaps" : "Gaps"} className={cn("grid gap-3", showWaiting && "md:grid-cols-2")}>
      {showWaiting && (
        <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
          <WaitingList waiting={waiting} canPlan={canPlan} onPlan={onPlan} hint="Cleared patients with no case. Drag one onto a room." max={30} slots={slots} />
        </div>
      )}
      <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
        <h2 className="text-sm font-semibold">{showWaiting ? "Gaps on this day" : "Gaps in view"}</h2>
        {none ? (
          <p className="text-caption text-muted-foreground">{teamFilled > 0 ? "Every case has a surgeon and anesthesia, or gets them from its room team." : "Every case has a surgeon and anesthesia."}</p>
        ) : (
          <>
            <p className="text-caption text-muted-foreground">
              {teamFilled > 0
            ? plural(teamFilled, {
                one: "These cases are in the rooms below. Pick one to go to it. # more place the room teams fill aren't counted.",
                other: "These cases are in the rooms below. Pick one to go to it. # more places the room teams fill aren't counted.",
              })
            : t("These cases are in the rooms below. Pick one to go to it.")}
            </p>
            <GapLine title="Needs a surgeon" cases={missingSurgeon} withDay={!showWaiting} />
            <GapLine title={anesthesiaQueueTitle(anesthesiaSource)} hint={anesthesiaQueueHint(anesthesiaSource)} cases={missingAnesthesia} withDay={!showWaiting} />
          </>
        )}
        {underAnesthesia}
      </div>
    </section>
  );
}
