// apps/web/components/my-cases/teamEdits.ts
//
// Room teams on the web (Q37; contract: Round 2, Room teams): a planner's team changes as draft
// changes, the day's teams after the draft, and what each planned case of a room takes from its
// team once the day is published (the server's `teamFillFor`, shown while the draft is open).
// Pure.

import {
  ROOM_TEAM_ROLES,
  applyDraftTeams,
  emptyDraft,
  teamFillFor,
  type CaseListItem,
  type DayRoomTeam,
  type DraftData,
  type DraftStamp,
  type DraftTeamSlot,
  type PlanTeamSlot,
  type RoomTeamRole,
  type TeamFillAdd,
} from "@firstline/shared/my-cases";
import { isLive } from "./caseListView";

/** Set or clear one role of a room's team in the day's draft (the later stamp wins on merge). */
export function setTeamSlot(draft: DraftData | null | undefined, room: string, role: RoomTeamRole, slot: DraftTeamSlot | null, stamp: DraftStamp): DraftData {
  const d = draft ?? emptyDraft(stamp.at);
  const teams = { ...(d.roomTeams ?? {}) };
  const cur = teams[room] ?? { slots: {}, stamps: {} };
  teams[room] = { slots: { ...cur.slots, [role]: slot }, stamps: { ...cur.stamps, [role]: stamp } };
  return { ...d, roomTeams: teams };
}

/** Published teams as slots (one per room and role with a person). */
export function slotsOf(teams: readonly DayRoomTeam[]): Array<PlanTeamSlot & { day: string }> {
  const out: Array<PlanTeamSlot & { day: string }> = [];
  for (const t of teams)
    for (const role of ROOM_TEAM_ROLES) {
      const m = t[role];
      if (m) out.push({ day: t.day, room: t.room, role, userId: m.userId, localStaffId: m.localStaffId, name: m.name });
    }
  return out;
}

/** Each day's teams after its draft, by day. */
export function teamsByDay(
  published: readonly DayRoomTeam[],
  drafts: ReadonlyArray<{ day: string; data: DraftData }>,
  days: readonly string[],
): Map<string, PlanTeamSlot[]> {
  const live = slotsOf(published);
  const out = new Map<string, PlanTeamSlot[]>();
  for (const day of days) {
    const draft = drafts.find((d) => d.day === day)?.data ?? null;
    out.set(
      day,
      applyDraftTeams(
        live.filter((s) => s.day === day).map(({ day: _d, ...s }) => s),
        draft,
      ),
    );
  }
  return out;
}

/** The team of one room as a role → slot map. */
export function teamOf(slots: readonly PlanTeamSlot[] | undefined, room: string): Partial<Record<RoomTeamRole, PlanTeamSlot>> {
  const out: Partial<Record<RoomTeamRole, PlanTeamSlot>> = {};
  for (const s of slots ?? []) if (s.room === room) out[s.role] = s;
  return out;
}

/** True when the draft changes this room's team on that day. */
export function teamDrafted(drafts: ReadonlyArray<{ day: string; data: DraftData }>, day: string, room: string): boolean {
  const t = drafts.find((d) => d.day === day)?.data.roomTeams?.[room];
  return !!t && Object.keys(t.slots).length > 0;
}

/**
 * What a case will take from its room's team when the day is published (or at once, live):
 * for a planned, not cancelled case with a day and a room, one person per team role it has
 * nobody in. Shown on the row while a draft is open; nothing is written here.
 */
export function teamFillOf(c: CaseListItem, byDay: ReadonlyMap<string, readonly PlanTeamSlot[]>): TeamFillAdd[] {
  if (c.status !== "planned" || c.cancelledAt || !c.plannedOn || !c.room) return [];
  const team = (byDay.get(c.plannedOn) ?? []).filter((s) => s.room === c.room!.trim());
  if (team.length === 0) return [];
  const people = c.assignments.filter((a) => isLive(a) || (a.state === "asked" && !a.removedAt)).map((a) => ({ userId: a.userId, role: a.role }));
  return teamFillFor(people, team);
}
