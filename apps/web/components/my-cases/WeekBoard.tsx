// apps/web/components/my-cases/WeekBoard.tsx
"use client";
//
// Week (and Mission, the quick jump over the mission's dates) on the Theatre list: days as
// columns, rooms inside each day, faces on each case, the Waiting pool on the left
// (next.md §2, Q32). Room headers carry the room's team as faces and a slot for the planner
// tools (Order this day, room teams).

import type React from "react";
import { useEffect, useRef } from "react";
import { dayLabel, type CaseListItem, type WaitingPatient } from "@firstline/shared/my-cases";
import { cn } from "@/lib/utils";
import { dayWord, groupDay } from "./caseListView";
import { FaceRow, peopleOn } from "./Faces";
import { WaitingList, type WaitingSlots } from "./WaitingList";

export type RowFn = (
  c: CaseListItem,
  opts?: { time?: string | null; index?: number; place?: boolean; day?: string | null; room?: string; showDay?: boolean; compact?: boolean },
) => React.ReactNode;
export type DropFn = (day: string, room: string | null, index: number) => React.HTMLAttributes<HTMLElement>;

/** Planner tools mounted on the boards without editing them (package W2b). */
export interface BoardSlots extends WaitingSlots {
  /** In a room's header: e.g. Order this day, the room's team. */
  roomExtra?: (day: string, room: string, cases: readonly CaseListItem[]) => React.ReactNode;
  /** In a day's header: e.g. Move what didn't happen to tomorrow. */
  dayExtra?: (day: string, cases: readonly CaseListItem[]) => React.ReactNode;
}

export function RoomHeader({
  room,
  day,
  cases,
  small,
  note,
  slots,
}: {
  room: string;
  day: string;
  cases: CaseListItem[];
  small?: boolean;
  /** A short line under the name ("Runs about 40 min past the day's end"). */
  note?: string | null;
  slots?: BoardSlots;
}) {
  const team = peopleOn(cases);
  return (
    <div className="flex flex-col gap-0.5 px-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className={cn("font-semibold", small ? "text-caption text-muted-foreground" : "text-sm")}>{`${room} · ${cases.length}`}</h3>
        <span className="flex items-center gap-2">
          <FaceRow people={team} max={small ? 3 : 4} label={`${room} team`} />
          {slots?.roomExtra?.(day, room, cases)}
        </span>
      </div>
      {note && <p className="text-caption text-amber-800 dark:text-amber-300">{note}</p>}
    </div>
  );
}

export function WeekBoard({
  days,
  today,
  cases,
  waiting,
  rooms,
  canPlan,
  row,
  dropOn,
  onPlan,
  slots,
}: {
  days: string[];
  today: string;
  cases: CaseListItem[];
  waiting: readonly WaitingPatient[];
  rooms: readonly string[];
  canPlan: boolean;
  row: RowFn;
  dropOn: DropFn;
  onPlan: (w: WaitingPatient, day: string) => void;
  slots?: BoardSlots;
}) {
  // A range under way opens on today's column, not its first day; Plan defaults to the first
  // day not yet past. The Waiting pool sits outside the scrolling strip, so the day columns
  // start right of it and never slide under it.
  const strip = useRef<HTMLDivElement | null>(null);
  const firstOpen = days.find((d) => d >= today) ?? days[0] ?? today;
  useEffect(() => {
    const el = strip.current?.querySelector<HTMLElement>(`[data-day="${firstOpen}"]`);
    if (strip.current && el) strip.current.scrollLeft = Math.max(0, el.offsetLeft);
  }, [firstOpen, days.length]);
  return (
    <section aria-label="Days" className="flex gap-3">
      <div className="mb-2 flex w-56 shrink-0 flex-col gap-2 self-start rounded-lg border border-border bg-background p-2">
        <WaitingList waiting={waiting} canPlan={canPlan} onPlan={(w) => onPlan(w, firstOpen)} hint="Cleared patients with no case. Drag one onto a day." dense slots={slots} />
      </div>
      <div ref={strip} className="relative flex min-w-0 flex-1 gap-3 overflow-x-auto pb-2">
        {days.map((d) => {
          const dayCases = cases.filter((c) => c.plannedOn === d);
          const g = groupDay(dayCases, { missionRooms: rooms });
          const live = dayCases.filter((c) => !c.cancelledAt);
          return (
            <div key={d} data-day={d} className={cn("flex w-72 shrink-0 flex-col gap-2 rounded-lg border border-border p-2", d === today && "border-foreground")} {...dropOn(d, null, 999)}>
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <h2 className="text-sm font-semibold">{`${dayWord(d, today)}${dayWord(d, today) !== dayLabel(d) ? ` · ${dayLabel(d)}` : ""} · ${live.length}`}</h2>
                {slots?.dayExtra?.(d, dayCases)}
              </div>
              {g.rooms.map((r) => (
                <div key={r.room} className="flex flex-col gap-1.5" {...dropOn(d, r.room, r.cases.length)}>
                  <RoomHeader room={r.room} day={d} cases={r.cases} small slots={slots} />
                  {r.cases.map((c, i) => row(c, { index: i, place: true, day: d, room: r.room, compact: true }))}
                </div>
              ))}
              {g.standby.length > 0 && <h3 className="px-1 text-caption font-semibold text-muted-foreground">Standby</h3>}
              {g.standby.map((c) => row(c, { compact: true }))}
              {g.cancelled.length > 0 && <p className="px-1 text-caption text-muted-foreground">{`${g.cancelled.length} cancelled`}</p>}
              {dayCases.length === 0 && <p className="px-1 text-caption text-muted-foreground">No cases yet.</p>}
            </div>
          );
        })}
      </div>
    </section>
  );
}
