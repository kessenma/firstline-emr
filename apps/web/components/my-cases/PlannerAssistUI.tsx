"use client";
// apps/web/components/my-cases/PlannerAssistUI.tsx
//
// What the planner tools of round 2 look like on the Theatre list (the logic is
// usePlannerAssist.ts): the tool buttons, the "N cases suggested · Undo" banner, a case's
// reasons and what it takes from its room team, the room team control with "Same team as
// yesterday", and Select several in the Waiting pool. TheatreListView only mounts these.

import { useEffect, useMemo, useState } from "react";
import { ArrowRightToLine, ListOrdered, Settings2, Sparkles, Users } from "lucide-react";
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
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { NO_ROOM, ROLE_WORDS } from "./caseListView";
import { personName, type DirectoryPerson } from "./CaseDialogs";
import { draftReasonsOf, suggestedLine } from "./suggestInput";
import { teamDrafted, teamFillOf, teamOf } from "./teamEdits";
import type { PlannerAssist } from "./usePlannerAssist";

export const TEAM_ROLE_WORDS: Record<RoomTeamRole, string> = { surgeon: "Surgeon", anesthesia: "Anesthesia", assistant: "Assistant" };

// ─── Tool buttons and banner ────────────────────────────────────────────────────────────────

export function PlannerToolbar({
  assist,
  view,
  day,
  today,
  dayCases,
  onOpenPanel,
  canArrange,
}: {
  assist: PlannerAssist;
  view: string;
  day: string;
  today: string;
  /** The cases shown on `day` (drafts laid over). */
  dayCases: readonly CaseListItem[];
  onOpenPanel: () => void;
  /** May the viewer arrange the day (planner in draft mode, or live arrange)? */
  canArrange: boolean;
}) {
  if (!assist.enabled) return null;
  const unstarted = assist.unstartedOn(day, dayCases);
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
      {view === "day" && canArrange && day <= today && unstarted > 0 && (
        <Button type="button" size="sm" intent="outline" leftIcon={<ArrowRightToLine className="h-4 w-4" />} onClick={() => void assist.moveToTomorrow(day)}>
          {`Move ${unstarted} not done to ${dayLabel(addDays(day, 1))}`}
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
        {`In the draft, nothing published. Each case says why it is there. ${left > 0 ? `${left} left waiting, with the reason on each.` : "Nobody left waiting."}`}
      </span>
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

/** The room's team in its header: names by role, and Set team for those who may. */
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
  if (room === NO_ROOM) return null;
  const team = teamOf(assist.byDay.get(day), room);
  const can = ROOM_TEAM_ROLES.some((r) => assist.canSetTeam(r));
  const named = ROOM_TEAM_ROLES.filter((r) => team[r]);
  if (named.length === 0 && !can) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-caption" data-room-team={room}>
      <Users className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
      {named.length === 0 ? (
        <span className="text-muted-foreground">No room team</span>
      ) : (
        named.map((r) => (
          <span key={r}>
            <span className="text-muted-foreground">{`${TEAM_ROLE_WORDS[r]}: `}</span>
            <span className="font-medium">{team[r]!.name}</span>
          </span>
        ))
      )}
      {teamDrafted(drafts, day, room) && <span className="rounded border border-border px-1 text-muted-foreground">draft</span>}
      {can && (
        <Button type="button" intent="link" size="sm" className="h-auto px-0 text-caption" onClick={() => setOpen(true)}>
          {named.length ? "Change team" : "Set team"}
        </Button>
      )}
      <RoomTeamDialog open={open} onOpenChange={setOpen} assist={assist} day={day} room={room} people={people} localStaff={localStaff} />
    </div>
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
          <DialogTitle>{`${room} team · ${dayLabel(day)}`}</DialogTitle>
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

/** "Same team as yesterday" for a day (copies the nearest earlier day's published teams). */
export function SameTeamButton({ assist, day }: { assist: PlannerAssist; day: string }) {
  if (!ROOM_TEAM_ROLES.some((r) => assist.canSetTeam(r))) return null;
  return (
    <Button type="button" size="sm" intent="ghost" leftIcon={<Users className="h-4 w-4" />} onClick={() => void assist.sameAsYesterday(day)}>
      Same team as yesterday
    </Button>
  );
}

// ─── Select several in the Waiting pool ─────────────────────────────────────────────────────

export function useWaitingSelection(waiting: readonly WaitingPatient[]) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  // Patients who left the pool (planned meanwhile) leave the selection.
  useEffect(() => {
    setPicked((p) => {
      const ids = new Set(waiting.map((w) => w.id));
      const next = new Set([...p].filter((id) => ids.has(id)));
      return next.size === p.size ? p : next;
    });
  }, [waiting]);
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  return { picked, toggle, clear: () => setPicked(new Set()), all: () => setPicked(new Set(waiting.map((w) => w.id))) };
}

export type WaitingSelection = ReturnType<typeof useWaitingSelection>;

export function WaitingCheck({ sel, w }: { sel: WaitingSelection; w: WaitingPatient }) {
  return <Checkbox checked={sel.picked.has(w.id)} onCheckedChange={() => sel.toggle(w.id)} aria-label={`Select ${w.initials}${w.mrn ? ` #${w.mrn}` : ""}`} />;
}

export function SelectSeveralBar({
  sel,
  assist,
  days,
  rooms,
  defaultDay,
  total,
}: {
  sel: WaitingSelection;
  assist: PlannerAssist;
  days: readonly string[];
  rooms: readonly string[];
  defaultDay: string;
  total: number;
}) {
  const [day, setDay] = useState(defaultDay);
  const [room, setRoom] = useState<string>(rooms[0] ?? NO_ROOM);
  useEffect(() => setDay(defaultDay), [defaultDay]);
  useEffect(() => setRoom((r) => (r === NO_ROOM || rooms.includes(r) ? r : (rooms[0] ?? NO_ROOM))), [rooms]);
  const n = sel.picked.size;
  return (
    <div className={cn("flex flex-wrap items-center gap-2 rounded-md border border-border p-2 text-sm", n > 0 && "border-foreground")} role="group" aria-label="Select several">
      {n === 0 ? (
        <>
          <span className="text-caption text-muted-foreground">Tick patients to put several on one day and room.</span>
          {total > 1 && (
            <Button type="button" intent="link" size="sm" className="h-auto px-0 text-caption" onClick={sel.all}>
              Select all
            </Button>
          )}
        </>
      ) : (
        <>
          <span className="font-medium">{`${n} selected`}</span>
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
            {`Put on ${dayLabel(day)}${room === NO_ROOM ? "" : ` · ${room}`}`}
          </Button>
          <Button type="button" size="sm" intent="ghost" onClick={sel.clear}>
            Clear
          </Button>
        </>
      )}
    </div>
  );
}
