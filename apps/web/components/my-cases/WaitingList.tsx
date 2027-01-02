// apps/web/components/my-cases/WaitingList.tsx
"use client";
//
// The Waiting pool (cleared patients with no case), shared by the Day view's side card and the
// Week board's left column. Patients show as initials and record number, never a photo.
// Slots let the planner tools add to it without copying it: a control beside the heading
// (`headerExtra`) and one on each patient (`itemExtra`).

import Link from "next/link";
import type React from "react";
import { Plus } from "lucide-react";
import type { WaitingPatient } from "@firstline/shared/my-cases";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { t } from "@firstline/shared/i18n";

export const DRAG_PATIENT = "application/x-firstline-patient";

export interface WaitingSlots {
  /** Beside the heading (e.g. select several). */
  headerExtra?: React.ReactNode;
  /** Left of each patient's initials (e.g. a tick for select several). */
  itemLead?: (w: WaitingPatient) => React.ReactNode;
  /** Under each patient (e.g. why Suggest a plan left them waiting). */
  itemExtra?: (w: WaitingPatient) => React.ReactNode;
}

export function WaitingList({
  waiting,
  canPlan,
  onPlan,
  hint,
  max,
  dense,
  slots,
}: {
  waiting: readonly WaitingPatient[];
  canPlan: boolean;
  onPlan: (w: WaitingPatient) => void;
  hint: string;
  /** Show at most this many (the rest as a count). */
  max?: number;
  /** The narrow Week column. */
  dense?: boolean;
  slots?: WaitingSlots;
}) {
  const shown = max ? waiting.slice(0, max) : waiting;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h2 className="text-sm font-semibold">{`Waiting (${waiting.length})`}</h2>
        {slots?.headerExtra}
      </div>
      <p className="px-1 text-caption text-muted-foreground">{waiting.length === 0 ? "Nobody waiting." : hint}</p>
      {shown.map((w) => (
        <div
          key={w.id}
          draggable={canPlan}
          onDragStart={(e) => {
            e.dataTransfer.setData(DRAG_PATIENT, w.id);
            e.dataTransfer.effectAllowed = "copy";
          }}
          className={cn("flex flex-col gap-0.5 rounded-md border border-border bg-card px-2 py-1.5 text-sm", canPlan && "cursor-grab")}
        >
          <span className="flex items-center justify-between gap-2">
            <span className={cn("flex min-w-0 items-center gap-2", dense && "gap-1.5")}>
              {slots?.itemLead?.(w)}
              <Link href={`/patient/${w.id}`} className="font-semibold hover:underline">
                {w.initials}
              </Link>
              {w.mrn && <span className="font-mono text-caption text-muted-foreground">{`#${w.mrn}`}</span>}
              {!dense && w.specialties.length > 0 && <span className="truncate text-caption text-muted-foreground">{w.specialties.join(", ")}</span>}
            </span>
            {canPlan &&
              (dense ? (
                <Button type="button" intent="link" size="sm" className="h-auto px-0" onClick={() => onPlan(w)}>
                  Plan
                </Button>
              ) : (
                <Button type="button" size="sm" intent="ghost" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => onPlan(w)}>
                  Plan a case
                </Button>
              ))}
          </span>
          {dense && w.specialties.length > 0 && <span className="text-caption text-muted-foreground">{w.specialties.join(", ")}</span>}
          {slots?.itemExtra?.(w)}
        </div>
      ))}
      {max && waiting.length > max && <p className="px-1 text-caption text-muted-foreground">{t("{count} more in the Week view.", { count: waiting.length - max })}</p>}
    </div>
  );
}
