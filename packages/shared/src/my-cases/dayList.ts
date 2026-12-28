// packages/shared/src/my-cases/dayList.ts
// The day's list for the wall and the mission chat (D12): room, order, time, patient initials,
// record number, operation, surgeon, assistant and anesthesia by name, standby at the end. Cancelled cases
// are left out. The same rows and text on web, phone, CLI and the server's chat post.

import type { AssignmentRole, DayListRow } from './api';
import { dayLabel, minutesOfClock } from './days';
import type { PlanTeamSlot } from './draft';
import { teamFillFor } from './roomTeams';

/** How a person a room team fills shows on the printed list and in the chat post. */
export const ROOM_TEAM_MARK = ' (room team)';

export interface DayListCase {
  id: string;
  room: string | null;
  listPosition: number | null;
  plannedMinutes: number | null;
  standby: boolean;
  cancelledAt: string | null;
  operation: string;
  createdAt: string;
  patient: { firstName: string; lastName: string; mrn: string | null };
  assignments: Array<{
    name: string;
    role: AssignmentRole;
    state: 'asked' | 'on';
    publishedAt: string | null;
    removedAt: string | null;
    userId?: string | null;
  }>;
  /** Planned (not started); only planned cases take a room team's people. */
  status?: string;
}

/** "Rania Barakat" → "R.B."; blanks give "?". */
export function initialsOf(firstName: string | null | undefined, lastName: string | null | undefined): string {
  const f = (firstName ?? '').trim();
  const l = (lastName ?? '').trim();
  const out = [f, l].filter(Boolean).map((s) => `${Array.from(s)[0]!.toUpperCase()}.`).join('');
  return out || '?';
}

const NO_ROOM = 'No room';

function hhmm(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Rows in list order: by room (the mission's room order first, then others by name), then
 * `listPosition`, then creation; standby cases after every room. `startTime` (HH:MM) gives each
 * room's first case that time and adds planned minutes for the next ones; null leaves times out.
 * `teams` (the day's published room teams) adds the people a room team fills on a planned case
 * with nobody in that role, marked " (room team)" as the board's "From the room team".
 */
export function dayListRows(
  cases: readonly DayListCase[],
  opts: { roomOrder?: readonly string[]; startTime?: string | null; teams?: readonly PlanTeamSlot[] } = {},
): DayListRow[] {
  const order = opts.roomOrder ?? [];
  const roomRank = (r: string | null) => {
    const i = r ? order.indexOf(r) : -1;
    return i === -1 ? order.length : i;
  };
  const live = cases.filter((c) => !c.cancelledAt);
  const sorted = [...live].sort((a, b) => {
    if (a.standby !== b.standby) return a.standby ? 1 : -1;
    const ra = roomRank(a.room);
    const rb = roomRank(b.room);
    if (ra !== rb) return ra - rb;
    const na = a.room ?? '\uffff';
    const nb = b.room ?? '\uffff';
    if (na !== nb) return na < nb ? -1 : 1;
    const pa = a.listPosition ?? Number.MAX_SAFE_INTEGER;
    const pb = b.listPosition ?? Number.MAX_SAFE_INTEGER;
    if (pa !== pb) return pa - pb;
    return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0;
  });
  const clock = new Map<string, number>();
  const start = opts.startTime ? minutesOfClock(opts.startTime) : null;
  return sorted.map((c) => {
    const room = c.room ?? NO_ROOM;
    let time: string | null = null;
    if (start !== null && !c.standby) {
      const at = clock.get(room) ?? start;
      time = hhmm(at);
      clock.set(room, at + (c.plannedMinutes ?? 0));
    }
    const people: Array<{ name: string; role: AssignmentRole }> = c.assignments.filter((a) => a.state === 'on' && a.publishedAt && !a.removedAt);
    const team = c.room && !c.standby && (c.status ?? 'planned') === 'planned' ? (opts.teams ?? []).filter((t) => t.room === c.room!.trim()) : [];
    if (team.length > 0) {
      const held = c.assignments.filter((a) => !a.removedAt).map((a) => ({ userId: a.userId ?? null, role: a.role }));
      for (const add of teamFillFor(held, team)) people.push({ name: `${add.name}${ROOM_TEAM_MARK}`, role: add.role });
    }
    return {
      room,
      position: c.listPosition,
      time,
      initials: initialsOf(c.patient.firstName, c.patient.lastName),
      mrn: c.patient.mrn ?? '',
      operation: c.operation,
      surgeons: people.filter((a) => a.role === 'surgeon').map((a) => a.name),
      assistants: people.filter((a) => a.role === 'assistant').map((a) => a.name),
      anesthesia: people
        .filter((a) => a.role === 'anesthesia_provider' || a.role === 'supervisor')
        .map((a) => a.name),
      standby: c.standby,
    };
  });
}

/** The list as plain text (the chat post, the CLI). */
export function dayListText(day: string, title: string, rows: readonly DayListRow[]): string {
  const lines: string[] = [`${title}: ${dayLabel(day)}`];
  if (rows.length === 0) {
    lines.push('No cases.');
    return lines.join('\n');
  }
  let room: string | null = null;
  let standbyHeader = false;
  for (const r of rows) {
    if (r.standby && !standbyHeader) {
      lines.push('', 'Standby');
      standbyHeader = true;
    } else if (!r.standby && r.room !== room) {
      lines.push('', r.room);
      room = r.room;
    }
    const pos = r.position != null ? `${r.position}.` : '-';
    const time = r.time ? ` ${r.time}` : '';
    const mrn = r.mrn ? ` #${r.mrn}` : '';
    const sur = r.surgeons.length ? ` · Surgeon: ${r.surgeons.join(', ')}` : ' · Surgeon: needed';
    const asst = r.assistants.length ? ` · Assistant: ${r.assistants.join(', ')}` : '';
    const an = r.anesthesia.length ? ` · Anesthesia: ${r.anesthesia.join(', ')}` : '';
    lines.push(`${pos}${time} ${r.initials}${mrn} · ${r.operation}${sur}${asst}${an}`);
  }
  return lines.join('\n');
}
