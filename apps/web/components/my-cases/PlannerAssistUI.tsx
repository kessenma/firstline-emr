"use client";
// apps/web/components/my-cases/PlannerAssistUI.tsx
//
// What the planner tools of round 2 look like on the Theatre list (the logic is
// usePlannerAssist.ts): the tool buttons, the "N cases suggested · Undo" banner with its
// one-sentence explanation, a case's reasons and what it takes from its room team, the room
// team control, "Same team as yesterday" and Move what didn't happen by each day, and Select
// several in the Waiting pool. TheatreListView mounts these through the boards' slots.

import { useEffect, useMemo, useState } from "react";
import { ArrowRightToLine, Info, ListOrdered, Settings2, Sparkles, Users } from "lucide-react";
import {
  ROOM_TEAM_ROLES,
  addDays,
  dayLabel,
  type CaseListItem,
  type DraftData,
  type LocalStaffRow,
  type RoomTeamMemberInput,
  type RoomTeamRole,
  type WaitingPatient,
} from "@firstline/shared/my-cases";
import { Button, IconButton } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { NO_ROOM, ROLE_WORDS } from "./caseListView";
import { personName, type DirectoryPerson } from "./CaseDialogs";
import { draftReasonsOf, suggestedLine } from "./suggestInput";
import { teamDrafted, teamFillOf, teamOf } from "./teamEdits";
import type { PlannerAssist } from "./usePlannerAssist";
import { t } from "@firstline/shared/i18n";

export const TEAM_ROLE_WORDS: Record<RoomTeamRole, string> = { surgeon: "Surgeon", anesthesia: "Anesthesia", assistant: "Assistant" };

// ─── Tool buttons and banner ────────────────────────────────────────────────────────────────

export function PlannerToolbar({
  assist,
  view,
  day,
  dayCases,
  onOpenPanel,
  canArrange,
}: {
  assist: PlannerAssist;
  view: string;
  day: string;
  /** The cases shown on `day` (drafts laid over). */
  dayCases: readonly CaseListItem[];
  onOpenPanel: () => void;
  /** May the viewer arrange the day (planner in draft mode, or live arrange)? */
  canArrange: boolean;
}) {
  if (!assist.enabled) return null;
  return (
    <>
      {assist.canSuggest && (
        <Button type="button" size="sm" intent="primary" leftIcon={<Sparkles className="h-4 w-4" />} loading={assist.loadingMission} onClick={assist.suggest}>
          Suggest a plan
        </Button>
      )}
      {view === "day" && canArrange && (
        <Button type="button" size="sm" intent="outline" leftIcon={<ListOrdered className="h-4 w-4" />} onClick={() => void assist.orderDay(day, dayCases)}>
          Order this day
        </Button>
      )}
      <Button type="button" size="sm" intent="outline" leftIcon={<Settings2 className="h-4 w-4" />} onClick={onOpenPanel}>
        Scheduling assistant
      </Button>
    </>
  );
}

export function SuggestBanner({ assist }: { assist: PlannerAssist }) {
  if (!assist.last || assist.suggestedCount === 0) return null;
  const left = assist.last.left;
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border-2 border-foreground bg-card p-3 text-sm">
      <Sparkles className="h-4 w-4 shrink-0" aria-hidden />
      <span className="font-semibold">{suggestedLine(assist.suggestedCount)}</span>
      <span aria-hidden>·</span>
      <Button type="button" intent="link" size="sm" className="h-auto px-0" onClick={assist.undo}>
        Undo
      </Button>
      <span className="text-muted-foreground">
        {left > 0
            ? t("In the draft, nothing published. Each case says why it is there. {left} left waiting, with the reason on each.", { left })
            : t("In the draft, nothing published. Each case says why it is there. Nobody left waiting.")}
      </span>
      {assist.last.explain && (
        // The plan in one sentence, built from the reasons (no model needed; MedGemma's
        // "Explain this plan" stays for the richer version).
        <p className="basis-full text-sm text-foreground" data-plan-explain>
          <span className="font-medium">This plan: </span>
          {assist.last.explain}
        </p>
      )}
    </div>
  );
}

// ─── Under a case row: reasons and room team ────────────────────────────────────────────────

export function CaseNotes({ c, assist, drafts }: { c: CaseListItem; assist: PlannerAssist; drafts: ReadonlyArray<{ day: string; data: DraftData }> }) {
  const reasons = draftReasonsOf(drafts, c.id);
  const fill = teamFillOf(c, assist.byDay);
  if (reasons.length === 0 && fill.length === 0) return null;
  return (
    <div className="ml-3 flex flex-col gap-0.5 border-l-2 border-border py-1 pl-2 text-caption text-muted-foreground" data-case-notes={c.id}>
      {reasons.length > 0 && (
        <p>
          <span className="font-medium text-foreground">Why here: </span>
          {reasons.join(" · ")}
        </p>
      )}
      {fill.length > 0 && (
        <p>
          <span className="font-medium text-foreground">From the room team: </span>
          {fill.map((a) => `${a.name} (${ROLE_WORDS[a.role].toLowerCase()})`).join(", ")}
        </p>
      )}
    </div>
  );
}

/** On a small card (Week, Day blocks): an (i) that opens the same notes. */
export function CaseWhy({
  c,
  assist,
  drafts,
  line,
}: {
  c: CaseListItem;
  assist: PlannerAssist;
  drafts: ReadonlyArray<{ day: string; data: DraftData }>;
  /** Under a compact row: a "Why here" line instead of the bare (i). */
  line?: boolean;
}) {
  const reasons = draftReasonsOf(drafts, c.id);
  const fill = teamFillOf(c, assist.byDay);
  if (reasons.length === 0 && fill.length === 0) return null;
  const label = reasons.length > 0 ? "Why here" : "From the room team";
  return (
    <Popover>
      <PopoverTrigger asChild>
        {line ? (
          <Button type="button" intent="link" size="sm" className="h-auto self-end px-1 text-caption" leftIcon={<Info className="h-3.5 w-3.5" />} data-case-why={c.id}>
            {label}
          </Button>
        ) : (
          <IconButton type="button" size="icon-sm" label={`${label}: ${c.patient.initials}`} icon={<Info />} data-case-why={c.id} />
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 text-sm">
        {reasons.length > 0 && (
          <div className="flex flex-col gap-1">
            <p className="font-medium">Why here</p>
            <ul className="list-disc pl-4 text-caption text-muted-foreground">
              {reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </div>
        )}
        {fill.length > 0 && (
          <p className={cn("text-caption text-muted-foreground", reasons.length > 0 && "mt-2")}>
            <span className="font-medium text-foreground">From the room team: </span>
            {fill.map((a) => `${a.name} (${ROLE_WORDS[a.role].toLowerCase()})`).join(", ")}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** Why a waiting patient was left out of the last suggestion. */
export function WaitingReason({ assist, patientId }: { assist: PlannerAssist; patientId: string }) {
  const r = assist.waitingReasons[patientId];
  return r ? <span className="text-caption text-amber-800 dark:text-amber-300">{`Left waiting: ${r}`}</span> : null;
}

// ─── Room teams ─────────────────────────────────────────────────────────────────────────────

type Choice = { key: string; label: string; input: RoomTeamMemberInput };

function choicesOf(people: readonly DirectoryPerson[], localStaff: readonly LocalStaffRow[]): Choice[] {
  return [
    ...people.map((p) => ({ key: `u:${p.id}`, label: personName(p), input: { userId: p.id, name: personName(p) } })),
    ...localStaff.filter((x) => x.active).map((x) => ({ key: `l:${x.id}`, label: `${x.name} (local staff)`, input: { localStaffId: x.id, name: x.name } })),
  ];
}

/**
 * The room's team in its header (beside W2a's faces): "Team 2" opens who is on it and Change
 * team; "Set team" when nobody is set and the viewer may set one.
 */
export function RoomTeamControl({
  assist,
  day,
  room,
  people,
  localStaff,
  drafts,
}: {
  assist: PlannerAssist;
  day: string;
  room: string;
  people: readonly DirectoryPerson[];
  localStaff: readonly LocalStaffRow[];
  drafts: ReadonlyArray<{ day: string; data: DraftData }>;
}) {
  const [open, setOpen] = useState(false);
  if (!assist.enabled || room === NO_ROOM) return null;
  const team = teamOf(assist.byDay.get(day), room);
  const can = ROOM_TEAM_ROLES.some((r) => assist.canSetTeam(r));
  const named = ROOM_TEAM_ROLES.filter((r) => team[r]);
  if (named.length === 0 && !can) return null;
  const drafted = teamDrafted(drafts, day, room);
  const summary = named.length ? named.map((r) => `${TEAM_ROLE_WORDS[r]}: ${team[r]!.name}`).join("; ") : "no room team";
  return (
    <span className="flex items-center" data-room-team={room}>
      {named.length === 0 ? (
        <Button type="button" intent="ghost" size="sm" className="h-7 px-1.5 text-caption" leftIcon={<Users className="h-3.5 w-3.5" />} onClick={() => setOpen(true)}>
          Set team
        </Button>
      ) : (
        <Popover>
          <PopoverTrigger asChild>
            <Button type="button" intent="ghost" size="sm" className="h-7 px-1.5 text-caption" leftIcon={<Users className="h-3.5 w-3.5" />} aria-label={`${room} team: ${summary}`}>
              {drafted ? t("Team {count} · draft", { count: named.length }) : t("Team {count}", { count: named.length })}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="flex w-64 flex-col gap-2 text-sm">
            <p className="font-medium">{drafted ? t("{room} team · {day} (draft)", { room, day: dayLabel(day) }) : t("{room} team · {day}", { room, day: dayLabel(day) })}</p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-caption">
              {ROOM_TEAM_ROLES.map((r) => (
                <div key={r} className="contents">
                  <dt className="text-muted-foreground">{TEAM_ROLE_WORDS[r]}</dt>
                  <dd className={cn(team[r] ? "font-medium" : "text-muted-foreground")}>{team[r]?.name ?? "Nobody"}</dd>
                </div>
              ))}
            </dl>
            <p className="text-caption text-muted-foreground">Empty places on this room&apos;s cases take these people.</p>
            {can && (
              <Button type="button" intent="outline" size="sm" onClick={() => setOpen(true)}>
                Change team
              </Button>
            )}
          </PopoverContent>
        </Popover>
      )}
      <RoomTeamDialog open={open} onOpenChange={setOpen} assist={assist} day={day} room={room} people={people} localStaff={localStaff} />
    </span>
  );
}

function RoomTeamDialog({
  open,
  onOpenChange,
  assist,
  day,
  room,
  people,
  localStaff,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  assist: PlannerAssist;
  day: string;
  room: string;
  people: readonly DirectoryPerson[];
  localStaff: readonly LocalStaffRow[];
}) {
  const choices = useMemo(() => choicesOf(people, localStaff), [people, localStaff]);
  const team = teamOf(assist.byDay.get(day), room);
  const keyOfSlot = (r: RoomTeamRole) => {
    const s = team[r];
    if (!s) return "none";
    if (s.userId) return `u:${s.userId}`;
    if (s.localStaffId) return `l:${s.localStaffId}`;
    return "none";
  };
  const [picked, setPicked] = useState<Record<RoomTeamRole, string>>({ surgeon: "none", anesthesia: "none", assistant: "none" });
  useEffect(() => {
    if (open) setPicked({ surgeon: keyOfSlot("surgeon"), anesthesia: keyOfSlot("anesthesia"), assistant: keyOfSlot("assistant") });
    // Only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const save = () => {
    const changes: Partial<Record<RoomTeamRole, RoomTeamMemberInput | null>> = {};
    for (const r of ROOM_TEAM_ROLES) {
      if (!assist.canSetTeam(r) || picked[r] === keyOfSlot(r)) continue;
      changes[r] = picked[r] === "none" ? null : (choices.find((c) => c.key === picked[r])?.input ?? null);
    }
    void assist.setTeam(day, room, changes);
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("{room} team · {day}", { room, day: dayLabel(day) })}</DialogTitle>
          <DialogDescription>Cases in this room that day take these people for the places they have empty.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          {ROOM_TEAM_ROLES.map((r) => (
            <div key={r} className="flex flex-col gap-1.5">
              <Label htmlFor={`team-${r}`}>{TEAM_ROLE_WORDS[r]}</Label>
              <Select value={picked[r]} onValueChange={(v) => setPicked((p) => ({ ...p, [r]: v }))} disabled={!assist.canSetTeam(r)}>
                <SelectTrigger id={`team-${r}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nobody</SelectItem>
                  {choices.map((c) => (
                    <SelectItem key={c.key} value={c.key}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" intent="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" intent="primary" onClick={save}>
            Save team
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * By each day's heading: "Same team as yesterday" (copies the nearest earlier day's teams) and,
 * on today or a past day, Move what didn't happen to the next day.
 */
export function DayTools({
  assist,
  day,
  today,
  dayCases,
  canArrange,
}: {
  assist: PlannerAssist;
  day: string;
  today: string;
  dayCases: readonly CaseListItem[];
  canArrange: boolean;
}) {
  if (!assist.enabled) return null;
  const canTeam = ROOM_TEAM_ROLES.some((r) => assist.canSetTeam(r));
  const unstarted = canArrange && day <= today ? assist.unstartedOn(day, dayCases) : 0;
  if (!canTeam && unstarted === 0) return null;
  return (
    <span className="flex flex-wrap items-center gap-1">
      {unstarted > 0 && (
        <Button type="button" size="sm" intent="outline" className="h-7 px-2 text-caption" leftIcon={<ArrowRightToLine className="h-3.5 w-3.5" />} onClick={() => void assist.moveToTomorrow(day)}>
          {t("Move {unstarted} not done to {day}", { unstarted, day: dayLabel(addDays(day, 1)) })}
        </Button>
      )}
      {canTeam && (
        <Button type="button" size="sm" intent="ghost" className="h-7 px-2 text-caption" leftIcon={<Users className="h-3.5 w-3.5" />} onClick={() => void assist.sameAsYesterday(day)}>
          Same team as yesterday
        </Button>
      )}
    </span>
  );
}

// ─── Select several in the Waiting pool ─────────────────────────────────────────────────────

/**
 * The ticked patients still in the pool. Returns `chosen` itself when nobody left, so a render
 * that changes nothing changes nothing (no new Set, no update).
 */
export function pruneSelection(chosen: ReadonlySet<string>, waiting: readonly Pick<WaitingPatient, "id">[]): ReadonlySet<string> {
  if (chosen.size === 0) return chosen;
  const ids = new Set(waiting.map((w) => w.id));
  for (const id of chosen) if (!ids.has(id)) return new Set([...chosen].filter((x) => ids.has(x)));
  return chosen;
}

const NOBODY: ReadonlySet<string> = new Set();

export function useWaitingSelection(waiting: readonly WaitingPatient[]) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(NOBODY);
  // Patients who left the pool (planned meanwhile) leave the selection. Worked out while
  // rendering: an effect that set state from `waiting` ran again on every render while the
  // list loaded (a new empty array each time) and kept the page re-rendering, which pushed the
  // Theatre list into "Maximum update depth exceeded".
  const picked = useMemo(() => pruneSelection(chosen, waiting), [chosen, waiting]);
  const toggle = (id: string) => {
    const n = new Set(picked);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setChosen(n);
  };
  return { picked, toggle, clear: () => setChosen(NOBODY), all: () => setChosen(new Set(waiting.map((w) => w.id))) };
}

export type WaitingSelection = ReturnType<typeof useWaitingSelection>;

export function WaitingCheck({ sel, w }: { sel: WaitingSelection; w: WaitingPatient }) {
  return <Checkbox checked={sel.picked.has(w.id)} onCheckedChange={() => sel.toggle(w.id)} aria-label={w.mrn ? t("Select {initials} #{mrn}", { initials: w.initials, mrn: w.mrn }) : t("Select {initials}", { initials: w.initials })} />;
}

/** Beside Waiting's heading: Select all, or how many are ticked and Clear. */
export function SelectAllLink({ sel, total }: { sel: WaitingSelection; total: number }) {
  if (total === 0) return null;
  const n = sel.picked.size;
  return (
    <Button type="button" intent="link" size="sm" className="h-auto px-0 text-caption" onClick={n > 0 ? sel.clear : sel.all}>
      {n > 0 ? `Clear ${n} ticked` : "Select all"}
    </Button>
  );
}

/** Once patients are ticked in Waiting: put them all on one day and room. */
export function SelectSeveralBar({
  sel,
  assist,
  days,
  rooms,
  defaultDay,
}: {
  sel: WaitingSelection;
  assist: PlannerAssist;
  days: readonly string[];
  rooms: readonly string[];
  defaultDay: string;
}) {
  // What was picked here, else the defaults; checked while rendering (no effects to sync).
  const [dayPick, setDay] = useState<string | null>(null);
  const [roomPick, setRoom] = useState<string | null>(null);
  const day = dayPick && days.includes(dayPick) ? dayPick : defaultDay;
  const room = roomPick && (roomPick === NO_ROOM || rooms.includes(roomPick)) ? roomPick : (rooms[0] ?? NO_ROOM);
  const n = sel.picked.size;
  if (n === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border-2 border-foreground bg-card p-3 text-sm" role="group" aria-label="Select several">
      <span className="font-medium">{`${n} ticked in Waiting`}</span>
      <div className="w-40">
        <Select value={day} onValueChange={setDay}>
          <SelectTrigger aria-label="Day">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {days.map((d) => (
              <SelectItem key={d} value={d}>
                {dayLabel(d)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="w-32">
        <Select value={room} onValueChange={setRoom}>
          <SelectTrigger aria-label="Room">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {rooms.map((r) => (
              <SelectItem key={r} value={r}>
                {r}
              </SelectItem>
            ))}
            <SelectItem value={NO_ROOM}>No room yet</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <Button
        type="button"
        size="sm"
        intent="primary"
        onClick={() => {
          void assist.putSeveral([...sel.picked], day, room === NO_ROOM ? null : room);
          sel.clear();
        }}
      >
        {room === NO_ROOM ? t("Put on {day}", { day: dayLabel(day) }) : t("Put on {day} · {room}", { day: dayLabel(day), room })}
      </Button>
      <Button type="button" size="sm" intent="ghost" onClick={sel.clear}>
        Clear
      </Button>
    </div>
  );
}
