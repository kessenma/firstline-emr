// packages/shared/src/my-cases/roomTeams.ts
// Room teams (round 2, Q37; contract: Round 2, Room teams): per mission, day and room, a
// surgeon, anesthesia and an assistant. A case put in a room takes the room's team for the
// roles it has empty. Pure: the server fills live cases and published drafts with it, clients
// show the same result while a draft is open.

import { ROOM_TEAM_ASSIGNMENT_ROLE, ROOM_TEAM_ROLES, type AssignmentRole, type DayRoomTeam, type RoomTeamRole } from './api';
import type { PlanTeamSlot } from './draft';

export interface TeamFillAdd {
  role: AssignmentRole;
  teamRole: RoomTeamRole;
  userId: string | null;
  localStaffId: string | null;
  name: string;
}

/** The live people of a case, as the fill reads them (live or asked rows, not removed). */
export interface TeamFillPerson {
  userId: string | null;
  role: AssignmentRole;
}

/**
 * What a case takes from its room's team: one add per team role whose assignment role the case
 * has nobody in (anesthesia counts `anesthesia_provider` and `supervisor`), skipping a person
 * already on the case in any role.
 */
export function teamFillFor(people: readonly TeamFillPerson[], team: readonly PlanTeamSlot[]): TeamFillAdd[] {
  const held = new Set(people.map((p) => p.role));
  const onCase = new Set(people.map((p) => p.userId).filter((x): x is string => !!x));
  const out: TeamFillAdd[] = [];
  for (const teamRole of ROOM_TEAM_ROLES) {
    const slot = team.find((s) => s.role === teamRole);
    if (!slot) continue;
    const role = ROOM_TEAM_ASSIGNMENT_ROLE[teamRole];
    const filled = teamRole === 'anesthesia' ? held.has('anesthesia_provider') || held.has('supervisor') : held.has(role);
    if (filled) continue;
    if (slot.userId && onCase.has(slot.userId)) continue;
    out.push({ role, teamRole, userId: slot.userId, localStaffId: slot.localStaffId, name: slot.name });
    if (slot.userId) onCase.add(slot.userId);
  }
  return out;
}

/** Slots of one day grouped as `DayRoomTeam`s (rooms in first-seen order). */
export function teamsFromSlots(
  missionId: string | null,
  day: string,
  slots: ReadonlyArray<PlanTeamSlot & { image?: string | null; publishedAt?: string | null; publishedByName?: string | null }>,
): DayRoomTeam[] {
  const byRoom = new Map<string, DayRoomTeam>();
  for (const s of slots) {
    let t = byRoom.get(s.room);
    if (!t) {
      t = { missionId, day, room: s.room, surgeon: null, anesthesia: null, assistant: null, publishedAt: null, publishedByName: null };
      byRoom.set(s.room, t);
    }
    t[s.role] = {
      userId: s.userId,
      localStaffId: s.localStaffId,
      name: s.name,
      ...(s.image !== undefined ? { image: s.image } : {}),
    };
    if (s.publishedAt && (!t.publishedAt || Date.parse(s.publishedAt) > Date.parse(t.publishedAt))) {
      t.publishedAt = s.publishedAt;
      t.publishedByName = s.publishedByName ?? null;
    }
  }
  return [...byRoom.values()];
}
