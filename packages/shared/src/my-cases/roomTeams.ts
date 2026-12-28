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

// ── One person, one role (S2d) ─────────────────────────────────────────────────────────────

/** A person as a room team names them. */
export interface TeamPersonRef {
  userId?: string | null;
  localStaffId?: string | null;
  name: string;
}

/** The same person: the same account, the same local staff, or (neither) the same written name. */
export function samePerson(a: TeamPersonRef, b: TeamPersonRef): boolean {
  if (a.userId || b.userId) return !!a.userId && a.userId === b.userId;
  if (a.localStaffId || b.localStaffId) return !!a.localStaffId && a.localStaffId === b.localStaffId;
  return a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
}

/** One room's team on one day, by role (a role left out or null is empty). */
export type TeamByRole = Partial<Record<RoomTeamRole, TeamPersonRef | null>>;

/** A person in a second role of one room's team: `role` names someone `heldAs` already holds. */
export interface TeamDuplicate {
  role: RoomTeamRole;
  heldAs: RoomTeamRole;
  name: string;
}

/** Everyone a room's team names twice (in role order: surgeon, anesthesia, assistant). */
export function teamDuplicates(team: TeamByRole): TeamDuplicate[] {
  const out: TeamDuplicate[] = [];
  ROOM_TEAM_ROLES.forEach((role, i) => {
    const p = team[role];
    if (!p) return;
    const heldAs = ROOM_TEAM_ROLES.slice(0, i).find((r) => {
      const q = team[r];
      return !!q && samePerson(p, q);
    });
    if (heldAs) out.push({ role, heldAs, name: p.name });
  });
  return out;
}

/**
 * Applies changes to a room's team, skipping each change that would put someone in a second role
 * ("Same team as yesterday" copies onto a team that already has them). The team keeps the person
 * where they already are; `skipped` says who and where.
 */
export function applyTeamChanges<P extends TeamPersonRef>(
  current: TeamByRole,
  changes: Partial<Record<RoomTeamRole, P | null>>,
): { kept: Partial<Record<RoomTeamRole, P | null>>; team: TeamByRole; skipped: TeamDuplicate[] } {
  const team: TeamByRole = { ...current };
  const kept: Partial<Record<RoomTeamRole, P | null>> = {};
  // Clearing first: a person moved between roles in one change isn't held twice.
  for (const role of ROOM_TEAM_ROLES) {
    if (role in changes && changes[role] === null) {
      team[role] = null;
      kept[role] = null;
    }
  }
  const skipped: TeamDuplicate[] = [];
  for (const role of ROOM_TEAM_ROLES) {
    const p = changes[role];
    if (!p) continue;
    // Held elsewhere: by someone this change keeps, or by someone it doesn't replace.
    const heldAs = ROOM_TEAM_ROLES.find((r) => {
      if (r === role) return false;
      const q = r in kept ? kept[r] : changes[r] ? undefined : team[r];
      return !!q && samePerson(p, q);
    });
    if (heldAs) {
      skipped.push({ role, heldAs, name: p.name });
      continue;
    }
    team[role] = p;
    kept[role] = p;
  }
  // A replacement that was itself skipped can leave someone twice: undo the change that did it.
  // (A team that already named someone twice before the change is left to the caller.)
  for (let dup = teamDuplicates(team).find((d) => kept[d.role] || kept[d.heldAs]); dup; dup = teamDuplicates(team).find((d) => kept[d.role] || kept[d.heldAs])) {
    const undo = kept[dup.role] ? dup.role : dup.heldAs;
    skipped.push({ role: undo, heldAs: undo === dup.role ? dup.heldAs : dup.role, name: dup.name });
    delete kept[undo];
    team[undo] = current[undo] ?? null;
  }
  return { kept, team, skipped };
}
