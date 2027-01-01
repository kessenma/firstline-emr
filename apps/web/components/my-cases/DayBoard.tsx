// apps/web/components/my-cases/DayBoard.tsx
"use client";
//
// The Theatre list's Day view (next.md §2, Q33): rooms side by side down an hour scale. A
// case is a block as long as its planned minutes, starting "about" when the case before it
// ends, from the mission's day start. The order stays the source of truth: a planner who
// changes a case's time moves it to the place that time falls in its room (through the same
// draft or live edits as dragging), and can change its minutes there too.
//
// Times show the way the viewer likes (12/24 h, mission, device or home zone); a change here
// offers to become their default (TimeDisplayControl).

import Link from "next/link";
import type React from "react";
import { useMemo, useState } from "react";
import { Clock3, PencilLine } from "lucide-react";
import { dayLabel, type CaseListItem, type CaseSettings } from "@firstline/shared/my-cases";
import { Button, IconButton } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { dayWord, groupDay, rowStatus } from "./caseListView";
import { StatusChip } from "./CaseRow";
import { FaceStack } from "./Faces";
import { TimeDisplayControl } from "./TimeDisplayControl";
import { RoomHeader, type BoardSlots, type DropFn, type RowFn } from "./WeekBoard";
import {
  DEFAULT_DAY_END,
  DEFAULT_DAY_START,
  clockToMinutes,
  deviceZone,
  indexForStart,
  instantToWall,
  isZone,
  missionToInput,
  roomSlots,
  showTime,
  typedToMission,
  type Slot,
  type TimePrefs,
} from "./dayTimes";
import { useTimePrefs } from "./useTimePrefs";
import { t as tr } from "@firstline/shared/i18n";

/** Pixels per minute down the hour scale (an hour is 120 px). */
const PPM = 2;
/** The shortest block, so a short case still shows its patient and time. */
const MIN_BLOCK = 60;
/** Blocks lower than this (about 30 minutes or less) use the one-line layout. */
export const TINY_BLOCK = 72;

export interface DayTiming {
  /** The mission's day start and end ("08:00"); unset = 08:00 to 16:00. */
  dayStart: string | null | undefined;
  dayEnd: string | null | undefined;
  missionZone: string | null | undefined;
  /** Minutes for a case without planned minutes (learned, or the specialty's default). */
  minutesFor?: (c: CaseListItem) => number | null | undefined;
}

/** The Day view's timing from a mission's Cases settings; minutes without a plan come from the
 * list's `expected` (learned from finished cases, else the specialty default, else 60). */
export function timingFrom(settings: Pick<CaseSettings, "timeZone" | "dayStart" | "dayEnd">): DayTiming {
  const clock = (v: unknown) => (typeof v === "string" && clockToMinutes(v) != null ? v : null);
  return { dayStart: clock(settings.dayStart), dayEnd: clock(settings.dayEnd), missionZone: settings.timeZone ?? null, minutesFor: expectedMinutesOf };
}

const expectedMinutesOf = (c: CaseListItem): number | null => c.expected?.minutes ?? null;

/** What a block needs from the page: the same pieces a case row gets. */
export interface CardKit {
  viewerId: string | null;
  drafted: ReadonlySet<string>;
  markToConfirm: boolean;
  dragFor: (c: CaseListItem) => (React.HTMLAttributes<HTMLDivElement> & { draggable?: boolean }) | undefined;
  personDrop?: (c: CaseListItem) => React.HTMLAttributes<HTMLDivElement> | undefined;
  actionsFor: (c: CaseListItem) => React.ReactNode;
  /** May this person change the case's time (order and minutes)? */
  canArrange: (c: CaseListItem) => boolean;
  /** Beside the status on a block: e.g. why Suggest a plan put the case there (package W2b). */
  caseExtra?: (c: CaseListItem) => React.ReactNode;
}

export function DayBoard({
  day,
  today,
  cases,
  rooms,
  row,
  dropOn,
  kit,
  timing,
  onPlace,
  onMinutes,
  slots,
}: {
  day: string;
  today: string;
  cases: CaseListItem[];
  rooms: readonly string[];
  row: RowFn;
  dropOn: DropFn;
  kit: CardKit;
  timing: DayTiming;
  /** Move a case to a place in a room (the drag code). */
  onPlace: (caseId: string, day: string, room: string | null, index: number) => void;
  /** Change a case's planned minutes. */
  onMinutes: (c: CaseListItem, minutes: number) => void;
  slots?: BoardSlots;
}) {
  const t = useTimePrefs();
  const device = deviceZone();
  const missionZone = isZone(timing.missionZone) ? timing.missionZone : device;
  const g = groupDay(cases, { missionRooms: rooms });
  const roomNames = g.rooms.map((r) => r.room);
  const columns = [...g.rooms, ...rooms.filter((r) => !roomNames.includes(r)).map((room) => ({ room, cases: [] as CaseListItem[] }))];
  const startMin = clockToMinutes(timing.dayStart) ?? clockToMinutes(DEFAULT_DAY_START)!;
  const endMin = Math.max(startMin + 60, clockToMinutes(timing.dayEnd) ?? clockToMinutes(DEFAULT_DAY_END)!);
  const slotMaps = useMemo(
    () => new Map(columns.map((r) => [r.room, roomSlots(r.cases, timing.dayStart, timing.minutesFor)])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cases, rooms, timing.dayStart, timing.minutesFor],
  );
  const lastEnd = Math.max(endMin, ...[...slotMaps.values()].flatMap((m) => [...m.values()].map((s) => s.end)));
  const top = Math.floor(startMin / 60) * 60;
  const bottom = Math.ceil(lastEnd / 60) * 60;
  const height = (bottom - top) * PPM;
  const y = (min: number) => (min - top) * PPM;
  const show = (min: number) => showTime(day, min, { missionZone, prefs: t.prefs, device });
  const hours: number[] = [];
  for (let h = top; h <= bottom; h += 60) hours.push(h);
  const nowMin = day === today ? instantToWall(new Date(), missionZone).minutes : null;
  const [editing, setEditing] = useState<{ c: CaseListItem; room: string } | null>(null);
  const zoneNote = show(startMin).zoneLabel;

  return (
    <section aria-label={dayLabel(day)} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{`${dayWord(day, today)}${dayWord(day, today) !== dayLabel(day) ? ` · ${dayLabel(day)}` : ""}`}</h2>
        <div className="flex flex-wrap items-center gap-2">
          {slots?.dayExtra?.(day, cases)}
          <TimeDisplayControl t={t} missionZone={timing.missionZone} />
        </div>
      </div>
      <p className="text-caption text-muted-foreground">
        {zoneNote
          ? tr("Times are about: the day starts {time} {zone} and each case follows the one before it by its planned minutes.", { time: show(startMin).text, zone: zoneNote })
          : tr("Times are about: the day starts {time} and each case follows the one before it by its planned minutes.", { time: show(startMin).text })}
      </p>
      {cases.length === 0 && columns.length === 0 && <p className="text-sm text-muted-foreground">No cases on this day.</p>}
      {columns.length > 0 && (
        <div className="overflow-x-auto pb-2">
          <div className="grid gap-x-2" style={{ gridTemplateColumns: `4.5rem repeat(${columns.length}, minmax(13rem, 1fr))` }}>
            <div />
            {columns.map((r) => {
              const slotsHere = slotMaps.get(r.room)!;
              const over = Math.max(0, ...[...slotsHere.values()].map((s) => s.end)) - endMin;
              return (
                <div key={r.room} className="pb-2">
                  <RoomHeader
                    room={r.room}
                    day={day}
                    cases={r.cases}
                    note={r.cases.length === 0 ? "Empty: drop a case here." : over > 0 ? `Runs about ${over} min past the day's end.` : null}
                    slots={slots}
                  />
                </div>
              );
            })}
            {/* The hour scale. */}
            <div className="relative" style={{ height }} aria-hidden>
              {hours.map((h) => (
                <span key={h} className="absolute right-2 -translate-y-1/2 font-mono text-caption text-muted-foreground tabular-nums" style={{ top: y(h) }}>
                  {show(h).text}
                </span>
              ))}
            </div>
            {columns.map((r) => {
              const slotsHere = slotMaps.get(r.room)!;
              return (
                <div key={r.room} className="relative rounded-lg border border-border bg-muted/30" style={{ height }} {...dropOn(day, r.room, r.cases.length)}>
                  {hours.map((h) => (
                    <div key={h} className="pointer-events-none absolute inset-x-0 border-t border-border/70" style={{ top: y(h) }} />
                  ))}
                  <div className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-foreground/40" style={{ top: y(endMin) }} title="The day's end" />
                  {nowMin != null && nowMin >= top && nowMin <= bottom && (
                    <div className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-red-700 dark:border-red-400" style={{ top: y(nowMin) }} title="Now" />
                  )}
                  {r.cases.map((c, i) => {
                    const s = slotsHere.get(c.id)!;
                    return (
                      <TimeCard
                        key={c.id}
                        c={c}
                        place={i + 1}
                        slot={s}
                        top={y(s.start)}
                        height={Math.max(MIN_BLOCK, s.minutes * PPM) - 2}
                        shown={show(s.start)}
                        pastEnd={s.end > endMin}
                        kit={kit}
                        dropProps={dropOn(day, r.room, i)}
                        onEditTime={kit.canArrange(c) ? () => setEditing({ c, room: r.room }) : null}
                      />
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}
      {g.standby.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Standby</h3>
          {g.standby.map((c) => row(c))}
        </div>
      )}
      {g.cancelled.length > 0 && (
        <details className="flex flex-col gap-2">
          <summary className="cursor-pointer text-sm font-semibold text-muted-foreground">{`Cancelled (${g.cancelled.length})`}</summary>
          <div className="mt-2 flex flex-col gap-2">{g.cancelled.map((c) => row(c, { compact: true }))}</div>
        </details>
      )}
      <CaseTimeDialog
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
        c={editing?.c ?? null}
        day={day}
        roomCases={editing ? (columns.find((r) => r.room === editing.room)?.cases ?? []) : []}
        slot={editing ? (slotMaps.get(editing.room)?.get(editing.c.id) ?? null) : null}
        timing={timing}
        prefs={t.prefs}
        onSubmit={(index, minutes) => {
          if (!editing) return;
          const { c, room } = editing;
          const list = columns.find((r) => r.room === room)?.cases ?? [];
          if (index !== list.findIndex((x) => x.id === c.id)) onPlace(c.id, day, c.room ?? null, index);
          if (minutes != null && minutes !== c.plannedMinutes) onMinutes(c, minutes);
          setEditing(null);
        }}
      />
    </section>
  );
}

function TimeCard({
  c,
  place,
  slot,
  top,
  height,
  shown,
  pastEnd,
  kit,
  dropProps,
  onEditTime,
}: {
  c: CaseListItem;
  place: number;
  slot: Slot;
  top: number;
  height: number;
  shown: ReturnType<typeof showTime>;
  pastEnd: boolean;
  kit: CardKit;
  dropProps: React.HTMLAttributes<HTMLElement>;
  onEditTime: (() => void) | null;
}) {
  const status = rowStatus(c, kit.viewerId);
  const drafted = kit.drafted.has(c.id);
  const drag = kit.dragFor(c);
  const person = kit.personDrop?.(c);
  const toConfirm = c.toConfirm || (kit.markToConfirm && !c.confirmedAt && c.status === "planned");
  const source = c.expected?.source;
  const why = !slot.guessed ? "" : source === "operation" || source === "operation_surgeon" ? " (usual)" : source === "specialty" ? " (specialty default)" : " (not set)";
  const minutesText = `${slot.minutes} min${why}`;
  // A short block (under about 45 minutes) keeps two lines: faces go beside the patient. A
  // tiny one (about 30 minutes or less) is one line: place, time, patient and operation, with
  // the minutes in its title (a second line was cut off).
  const short = height < 92;
  const tiny = height < TINY_BLOCK;
  if (tiny)
    return (
      <div className="absolute inset-x-1" style={{ top: top + 1, height }} {...dropProps}>
        <div
          {...drag}
          {...person}
          data-case-id={c.id}
          data-block="tiny"
          title={tr("#{place} about {time}{shift} · {minutes} · {initials} · {operation}", { place, time: shown.text, shift: shown.dayShift ? ` (${shown.dayShift})` : "", minutes: minutesText, initials: c.patient.initials, operation: c.operation })}
          className={cn(
            "flex h-full items-center gap-1.5 overflow-hidden rounded-md border border-border bg-card px-1.5 text-card-foreground shadow-xs transition-shadow",
            drafted && "border-dashed border-foreground/50",
            pastEnd && "border-l-4 border-l-amber-600 dark:border-l-amber-400",
            drag?.draggable && "cursor-grab active:cursor-grabbing",
          )}
        >
          <span className="shrink-0 font-mono text-caption font-semibold tabular-nums">{`#${place}`}</span>
          <span className="shrink-0 text-caption">{shown.text}</span>
          <Link href={`/patient/${c.patientId}`} className="shrink-0 text-sm font-semibold hover:underline">
            {c.patient.initials}
          </Link>
          <span className="min-w-0 flex-1 truncate text-sm">{c.operation}</span>
          <span className="flex shrink-0 items-center gap-0.5">
            {kit.caseExtra?.(c)}
            <StatusChip status={status} />
            {onEditTime && <IconButton type="button" label={`Change the time of ${c.patient.initials}`} icon={<Clock3 />} size="icon-sm" onClick={onEditTime} />}
            {kit.actionsFor(c)}
          </span>
        </div>
      </div>
    );
  return (
    <div className="absolute inset-x-1" style={{ top: top + 1, height }} {...dropProps}>
      <div
        {...drag}
        {...person}
        data-case-id={c.id}
        className={cn(
          "flex h-full flex-col gap-0.5 overflow-hidden rounded-md border border-border bg-card p-1.5 text-card-foreground shadow-xs transition-shadow",
          drafted && "border-dashed border-foreground/50",
          pastEnd && "border-l-4 border-l-amber-600 dark:border-l-amber-400",
          drag?.draggable && "cursor-grab active:cursor-grabbing",
        )}
      >
        <div className="flex items-center justify-between gap-1">
          <span className="min-w-0 truncate text-caption text-foreground">
            <span className="font-mono font-semibold tabular-nums">{`#${place}`}</span>
            <span>{` about ${shown.text}`}</span>
            {shown.dayShift && <span className="text-muted-foreground">{` (${shown.dayShift})`}</span>}
            <span className="text-muted-foreground">{` · ${minutesText}`}</span>
          </span>
          <span className="flex shrink-0 items-center gap-0.5">
            {kit.caseExtra?.(c)}
            <StatusChip status={status} />
            {onEditTime && <IconButton type="button" label={`Change the time of ${c.patient.initials}`} icon={<Clock3 />} size="icon-sm" onClick={onEditTime} />}
            {kit.actionsFor(c)}
          </span>
        </div>
        <div className="flex min-w-0 items-center gap-1.5">
          <Link href={`/patient/${c.patientId}`} className="text-sm font-semibold hover:underline">
            {c.patient.initials}
          </Link>
          {c.patient.mrn && <span className="font-mono text-caption text-muted-foreground">{`#${c.patient.mrn}`}</span>}
          <span className="min-w-0 flex-1 truncate text-sm" title={c.operation}>
            {c.operation}
          </span>
          {short && <FaceStack c={c} />}
        </div>
        {!short && (
          <div className="flex flex-wrap items-center justify-between gap-1">
            <FaceStack c={c} />
            <span className="flex items-center gap-1">
              {drafted && (
                <span className="inline-flex items-center gap-0.5 text-caption text-muted-foreground" title="Changed in the draft, not published yet">
                  <PencilLine className="h-3 w-3" aria-hidden />
                  Draft
                </span>
              )}
              {toConfirm && status !== "to_confirm" && <span className="text-caption text-amber-800 dark:text-amber-300">To confirm</span>}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

/** Change a case's "about" start (its place in the room) and its planned minutes. */
function CaseTimeDialog({
  open,
  onOpenChange,
  c,
  day,
  roomCases,
  slot,
  timing,
  prefs,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  c: CaseListItem | null;
  day: string;
  roomCases: readonly CaseListItem[];
  slot: Slot | null;
  timing: DayTiming;
  prefs: TimePrefs;
  onSubmit: (index: number, minutes: number | null) => void;
}) {
  const zoneOpts = { missionZone: timing.missionZone, prefs };
  const initialTime = slot ? missionToInput(day, Math.round(slot.start / 5) * 5, zoneOpts) : "";
  const [time, setTime] = useState(initialTime);
  const [minutes, setMinutes] = useState<string>("");
  const [lastId, setLastId] = useState<string | null>(null);
  if (c && c.id !== lastId) {
    setLastId(c.id);
    setTime(initialTime);
    setMinutes(c.plannedMinutes != null ? String(c.plannedMinutes) : "");
  }
  const typed = typedToMission(day, time, zoneOpts);
  const mins = minutes.trim() === "" ? null : Number(minutes);
  const minsOk = mins == null || (Number.isInteger(mins) && mins >= 5 && mins <= 24 * 60);
  const index = c && typed != null ? indexForStart(roomCases, c.id, typed, timing.dayStart, timing.minutesFor) : -1;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{c ? `Time of ${c.patient.initials}, ${c.operation}` : "Time"}</DialogTitle>
          <DialogDescription>The case moves to the place this time falls in its room. Times then follow the order and the planned minutes.</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (index < 0 || !minsOk) return;
            onSubmit(index, mins);
          }}
        >
          <div className="flex flex-wrap gap-4">
            <div className="flex w-36 flex-col gap-1.5">
              <Label htmlFor="case-time-start">Starts about</Label>
              <Input id="case-time-start" type="time" step={300} value={time} onChange={(e) => setTime(e.target.value)} required />
            </div>
            <div className="flex w-36 flex-col gap-1.5">
              <Label htmlFor="case-time-minutes">Planned minutes</Label>
              <Input id="case-time-minutes" type="number" min={5} max={1440} step={5} value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="60" />
            </div>
          </div>
          {c && index >= 0 && (
            <p className="text-sm text-muted-foreground">{index === roomCases.findIndex((x) => x.id === c.id) ? "It keeps its place." : c.room ? tr("It becomes #{place} in {room}.", { place: index + 1, room: c.room }) : tr("It becomes #{place} in its room.", { place: index + 1 })}</p>
          )}
          {!minsOk && <p className="text-sm text-red-700 dark:text-red-400">Minutes are a whole number from 5 to 1440.</p>}
          <DialogFooter>
            <Button type="button" intent="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" intent="primary" disabled={index < 0 || !minsOk}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
