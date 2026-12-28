// apps/mobile/src/utils/myCases/faces.ts
// Faces on the phone's lists (next.md §1, Q31): who is on a case (surgeon, anesthesia,
// assistant, an empty dashed circle for a missing role), a room's team, the people a planner
// picks from (the people sheet), "Today with" on My cases, and who answered a call. Staff only:
// patients never get a face here, they keep their initials. Pure: no React Native imports.

import {
  ROOM_TEAM_ROLES,
  initialsOf,
  type AssignmentRole,
  type AssignmentRow,
  type LocalStaffRow,
  type PlanTeamSlot,
  type RoomTeamRole,
} from '@firstline/shared/my-cases';
import { isLive } from './list';

export interface FacePerson {
  /** userId, `local:<id>` for local staff, `name:<name>` for a typed name. */
  key: string;
  name: string;
  image: string | null;
  userId: string | null;
  localStaffId: string | null;
}

export const personKeyOf = (p: { userId?: string | null; localStaffId?: string | null; name?: string | null }): string =>
  p.userId ? p.userId : p.localStaffId ? `local:${p.localStaffId}` : `name:${(p.name ?? '').trim()}`;

/** Two letters for a name ("Amira Haddad" → "AH"), "?" for none. */
export function initialsForName(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  // Letters only ("SN", as the web's faces), so two fit a small circle.
  return initialsOf(parts[0]!, parts.length > 1 ? parts[parts.length - 1]! : '').replace(/[^\p{L}]/gu, '') || '?';
}

/**
 * A picture the phone can load as is: an http(s) address. A stored upload key (the account's
 * own photo before the server signs it) is not, so that person shows initials.
 */
export function faceSrc(image: string | null | undefined): string | null {
  return image && /^https?:\/\//i.test(image) ? image : null;
}

export type ImageOf = (userId: string | null | undefined) => string | null;

const faceOf = (a: Pick<AssignmentRow, 'userId' | 'localStaffId' | 'name'>, imageOf?: ImageOf): FacePerson => ({
  key: personKeyOf(a),
  name: a.name || 'Unnamed',
  image: faceSrc(imageOf?.(a.userId) ?? null),
  userId: a.userId,
  localStaffId: a.localStaffId,
});

/** The three places of a case's face stack, in this order. */
export const STACK_ROLES: ReadonlyArray<{ role: RoomTeamRole; word: string; holds: readonly AssignmentRole[] }> = [
  { role: 'surgeon', word: 'Surgeon', holds: ['surgeon'] },
  { role: 'anesthesia', word: 'Anesthesia', holds: ['anesthesia_provider', 'supervisor'] },
  { role: 'assistant', word: 'Assistant', holds: ['assistant'] },
];

export interface StackSlot {
  role: RoomTeamRole;
  word: string;
  /** Live people in that place (an empty list draws the dashed circle). */
  people: FacePerson[];
  /** True when only an ask (not yet accepted) fills it. */
  asked: boolean;
}

/** The face stack of a case: surgeon, anesthesia, assistant; live rows, asks marked. */
export function caseStack(item: { assignments: readonly AssignmentRow[] }, imageOf?: ImageOf): StackSlot[] {
  return STACK_ROLES.map(({ role, word, holds }) => {
    const rows = item.assignments.filter((a) => holds.includes(a.role) && !a.removedAt);
    const live = rows.filter(isLive);
    const asked = rows.filter((a) => a.state === 'asked');
    return {
      role,
      word,
      people: (live.length ? live : asked).map((a) => faceOf(a, imageOf)),
      asked: live.length === 0 && asked.length > 0,
    };
  });
}

/** "Surgeon: Amira Haddad, Anesthesia: none yet, …" for screen readers. */
export function stackLabel(slots: readonly StackSlot[]): string {
  return slots
    .map((s) => `${s.word}: ${s.people.length ? s.people.map((p) => p.name).join(' and ') + (s.asked ? ' (asked for)' : '') : 'none yet'}`)
    .join(', ');
}

/** A room's team for a day as faces, in surgeon, anesthesia, assistant order. */
export function teamFaces(slots: readonly PlanTeamSlot[], room: string, imageOf?: ImageOf): Array<FacePerson & { role: RoomTeamRole }> {
  const out: Array<FacePerson & { role: RoomTeamRole }> = [];
  for (const role of ROOM_TEAM_ROLES) {
    const s = slots.find((x) => x.room === room && x.role === role);
    if (s) out.push({ ...faceOf({ userId: s.userId, localStaffId: s.localStaffId, name: s.name }, imageOf), role });
  }
  return out;
}

/** The people on a room's cases that day (live), when no team is set: who you'd see there. */
export function roomFaces(items: ReadonlyArray<{ assignments: readonly AssignmentRow[]; cancelledAt: string | null }>, imageOf?: ImageOf): FacePerson[] {
  const seen = new Map<string, FacePerson>();
  for (const i of items) {
    if (i.cancelledAt) continue;
    for (const a of i.assignments) if (isLive(a) && a.role !== 'nurse' && !seen.has(personKeyOf(a))) seen.set(personKeyOf(a), faceOf(a, imageOf));
  }
  return [...seen.values()];
}

/**
 * "Today with": the people you operate with today, from your own cases that day (live rows,
 * yourself left out), busiest first.
 */
export function todayWith(
  items: ReadonlyArray<{ assignments: readonly AssignmentRow[]; cancelledAt: string | null; plannedOn: string | null; missionId: string | null }>,
  userId: string,
  todayOf: (missionId: string | null) => string,
  imageOf?: ImageOf,
): FacePerson[] {
  const counts = new Map<string, { face: FacePerson; n: number }>();
  for (const i of items) {
    if (i.cancelledAt || i.plannedOn !== todayOf(i.missionId)) continue;
    if (!i.assignments.some((a) => a.userId === userId && isLive(a))) continue;
    for (const a of i.assignments) {
      if (!isLive(a) || a.userId === userId) continue;
      const k = personKeyOf(a);
      const cur = counts.get(k);
      if (cur) cur.n += 1;
      else counts.set(k, { face: faceOf(a, imageOf), n: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.n - a.n || a.face.name.localeCompare(b.face.name)).map((x) => x.face);
}

/** Who answered calls on a case ("I can take it"): the live rows that came by a call. */
export function answeredFaces(item: { assignments: readonly AssignmentRow[] }, imageOf?: ImageOf): FacePerson[] {
  return item.assignments.filter((a) => a.via === 'call' && !a.removedAt).map((a) => faceOf(a, imageOf));
}

// ─── The people sheet (planners: tap a face, then a case) ───────────────────────────────────

export interface SheetPerson extends FacePerson {
  /** The role they hold most in the day shown, else a guess from their specialty. */
  role: AssignmentRole;
  /** Their cases in the day shown (live, not cancelled). */
  count: number;
}

export interface DirectoryPerson {
  id: string;
  name: string;
  image: string | null;
  specialties: readonly string[];
  missions: readonly string[];
}

const isAnesthesia = (specialties: readonly string[]) => specialties.some((s) => /anesth/i.test(s));

/** The mission's people: its members, or everyone when nobody is a member. */
export function missionPeople(people: readonly DirectoryPerson[], missionId: string | null): DirectoryPerson[] {
  const members = people.filter((p) => missionId && p.missions.includes(missionId));
  return members.length ? members : [...people];
}

/** People for the sheet, busiest first; greyed by the screen when `count` is 0. */
export function sheetPeople(
  cases: ReadonlyArray<{ assignments: readonly AssignmentRow[]; cancelledAt: string | null }>,
  people: readonly DirectoryPerson[],
  localStaff: readonly LocalStaffRow[],
): SheetPerson[] {
  const counts = new Map<string, { n: number; roles: Map<AssignmentRole, number> }>();
  for (const c of cases) {
    if (c.cancelledAt) continue;
    for (const a of c.assignments) {
      if (!isLive(a)) continue;
      const k = personKeyOf(a);
      const cur = counts.get(k) ?? { n: 0, roles: new Map() };
      cur.n += 1;
      cur.roles.set(a.role, (cur.roles.get(a.role) ?? 0) + 1);
      counts.set(k, cur);
    }
  }
  const roleOf = (k: string, fallback: AssignmentRole): AssignmentRole => {
    const r = counts.get(k)?.roles;
    return r && r.size ? [...r.entries()].sort((a, b) => b[1] - a[1])[0]![0] : fallback;
  };
  const staff: SheetPerson[] = people.map((p) => ({
    key: p.id,
    userId: p.id,
    localStaffId: null,
    name: p.name,
    image: faceSrc(p.image),
    role: roleOf(p.id, isAnesthesia(p.specialties) ? 'anesthesia_provider' : 'surgeon'),
    count: counts.get(p.id)?.n ?? 0,
  }));
  const local: SheetPerson[] = localStaff
    .filter((x) => x.active)
    .map((x) => ({
      key: `local:${x.id}`,
      userId: null,
      localStaffId: x.id,
      name: x.name,
      image: null,
      role: roleOf(`local:${x.id}`, /anesth/i.test(x.role ?? '') ? 'anesthesia_provider' : 'nurse'),
      count: counts.get(`local:${x.id}`)?.n ?? 0,
    }));
  return [...staff, ...local].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/**
 * The role a picked person takes on a case: their usual role, unless the case already has it
 * filled and misses another (a surgeon on a case with a surgeon but no assistant assists).
 */
export function roleForPick(person: Pick<SheetPerson, 'role'>, item: { assignments: readonly AssignmentRow[] }): AssignmentRole {
  const held = new Set(item.assignments.filter(isLive).map((a) => a.role));
  if (!held.has(person.role)) return person.role;
  if (person.role === 'surgeon' && !held.has('assistant')) return 'assistant';
  return person.role;
}

export const alreadyOn = (person: Pick<FacePerson, 'key'>, item: { assignments: readonly AssignmentRow[] }): boolean =>
  item.assignments.some((a) => !a.removedAt && a.state === 'on' && personKeyOf(a) === person.key);
