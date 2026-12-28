// apps/web/components/my-cases/DayQueues.tsx
"use client";
//
// Beside the Day view's rooms: the Waiting pool (patients with no case yet, so nowhere else on
// the page) and the day's gaps. Cases that need a surgeon or anesthesia are already in the
// rooms below, with a dashed face where the person is missing, so the gaps card names them
// in one line each and jumps to them instead of drawing every case a second time.

import { AlertTriangle } from "lucide-react";
import type { CaseListItem, CaseSettings, WaitingPatient } from "@firstline/shared/my-cases";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { NO_ROOM, anesthesiaQueueHint, anesthesiaQueueTitle } from "./caseListView";
import { WaitingList, type WaitingSlots } from "./WaitingList";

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

function GapLine({ title, hint, cases }: { title: string; hint?: string; cases: readonly CaseListItem[] }) {
  if (cases.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden />
        {`${title} (${cases.length})`}
      </p>
      {hint && <p className="text-caption text-muted-foreground">{hint}</p>}
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {cases.map((c) => (
          <Button key={c.id} type="button" intent="link" size="sm" className="h-auto px-0" onClick={() => jumpToCase(c.id)}>
            {gapLabel(c)}
          </Button>
        ))}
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
}) {
  const none = missingSurgeon.length === 0 && missingAnesthesia.length === 0;
  if (!showWaiting && none) return null;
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
          <p className="text-caption text-muted-foreground">Every case has a surgeon and anesthesia.</p>
        ) : (
          <>
            <p className="text-caption text-muted-foreground">These cases are in the rooms below. Pick one to go to it.</p>
            <GapLine title="Needs a surgeon" cases={missingSurgeon} />
            <GapLine title={anesthesiaQueueTitle(anesthesiaSource)} hint={anesthesiaQueueHint(anesthesiaSource)} cases={missingAnesthesia} />
          </>
        )}
      </div>
    </section>
  );
}
