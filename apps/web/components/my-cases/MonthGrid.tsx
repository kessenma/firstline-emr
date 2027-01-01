// apps/web/components/my-cases/MonthGrid.tsx
"use client";
//
// Month view (docs/features/my-cases/next.md §2, Q32): a calendar grid. Each day shows its
// number of cases, up to three faces then +n, a dot for a draft not published and one for a
// case that needs a surgeon. Days outside the mission (and outside the month) are dimmed. A
// tap on a day opens it in the Day view.

import type { CaseListItem } from "@firstline/shared/my-cases";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { inMission, monthGrid, type MissionDates } from "./caseListView";
import { FaceRow, peopleOn } from "./Faces";
import { t, plural } from "@firstline/shared/i18n";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function MonthGrid({
  day,
  today,
  cases,
  mission,
  draftDays,
  leaveOut,
  onPick,
}: {
  day: string;
  today: string;
  cases: readonly CaseListItem[];
  mission?: MissionDates | null;
  /** Days whose draft holds unpublished changes. */
  draftDays?: ReadonlySet<string>;
  /** The viewer, left out of the faces on My cases. */
  leaveOut?: string | null;
  onPick: (day: string) => void;
}) {
  const grid = monthGrid(day);
  const month = day.slice(0, 7);
  const byDay = new Map<string, CaseListItem[]>();
  for (const c of cases) if (c.plannedOn && !c.cancelledAt) byDay.set(c.plannedOn, [...(byDay.get(c.plannedOn) ?? []), c]);
  return (
    <section aria-label="Month" className="flex flex-col gap-2">
      <div className="grid grid-cols-7 gap-1">
        {WEEKDAYS.map((w) => (
          <div key={w} className="px-2 text-caption font-semibold text-muted-foreground">
            {w}
          </div>
        ))}
        {grid.map((d) => {
          const list = byDay.get(d) ?? [];
          const people = peopleOn(list, { leaveOut });
          const draft = !!draftDays?.has(d);
          const needsSurgeon = list.some((c) => c.status === "planned" && c.gaps.includes("surgeon"));
          const outside = d.slice(0, 7) !== month;
          const offMission = !inMission(d, mission);
          const isToday = d === today;
          const n = list.filter((c) => !c.standby).length;
          const label = `${d}: ${list.length === 0 ? "no cases" : list.length === 1 ? "1 case" : `${list.length} cases`}${draft ? ", draft not published" : ""}${needsSurgeon ? ", needs a surgeon" : ""}`;
          return (
            <Button
              key={d}
              type="button"
              intent="ghost"
              aria-label={label}
              onClick={() => onPick(d)}
              className={cn(
                "!h-28 !items-stretch !justify-start !whitespace-normal flex-col !gap-1 rounded-lg border border-border bg-card !p-2 text-left font-normal",
                (outside || offMission) && "bg-muted",
                isToday && "border-2 border-foreground",
              )}
            >
              <span className="flex items-center justify-between gap-1">
                <span className={cn("font-mono text-sm tabular-nums", (outside || offMission) ? "text-muted-foreground" : "font-semibold text-foreground")}>{String(Number(d.slice(8, 10)))}</span>
                <span className="flex items-center gap-1">
                  {draft && <span title="Draft not published" className="h-2 w-2 rounded-full border-2 border-foreground" />}
                  {needsSurgeon && <span title="Needs a surgeon" className="h-2 w-2 rounded-full bg-amber-600 dark:bg-amber-400" />}
                </span>
              </span>
              {list.length > 0 && (
                <span className="text-caption text-foreground">{n === list.length ? plural(n, { one: "# case", other: "# cases" }) : t("{n} + {standby} standby", { n, standby: list.length - n })}</span>
              )}
              {people.length > 0 && <FaceRow people={people} max={3} />}
            </Button>
          );
        })}
      </div>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-muted-foreground">
        {draftDays && (
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full border-2 border-foreground" aria-hidden />
            Draft not published
          </span>
        )}
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-amber-600 dark:bg-amber-400" aria-hidden />
          Needs a surgeon
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-3 w-4 rounded-sm border border-border bg-muted" aria-hidden />
          {mission ? "Outside the mission" : "Outside the month"}
        </span>
      </p>
    </section>
  );
}
