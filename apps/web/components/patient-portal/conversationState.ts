// apps/web/components/patient-portal/conversationState.ts
//
// Pure helpers of the portal conversation page: merging pages and polls by id, the day
// separators, the newest care-team message (the read marker), initials for avatars, and the
// order of pending sends. Unit-tested in conversationState.test.ts.

import type { PortalMessage } from "@firstline/shared/patient-portal";

/** Messages oldest first; a later copy of the same id replaces the earlier one. */
export function mergeMessages(current: readonly PortalMessage[], incoming: readonly PortalMessage[]): PortalMessage[] {
  const byId = new Map<string, PortalMessage>();
  for (const m of current) byId.set(m.id, m);
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => (a.at === b.at ? a.id.localeCompare(b.id) : a.at < b.at ? -1 : 1));
}

/** How many of `incoming` were not in `current` (an older page with none new is the end). */
export function countNew(current: readonly PortalMessage[], incoming: readonly PortalMessage[]): number {
  const ids = new Set(current.map((m) => m.id));
  return incoming.filter((m) => !ids.has(m.id)).length;
}

/** The calendar day of an instant in the viewer's own time zone, as YYYY-MM-DD. */
export function localDay(at: string | Date): string {
  const d = typeof at === "string" ? new Date(at) : at;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export type DayLabel = { kind: "today" } | { kind: "yesterday" } | { kind: "date"; date: Date };

/** What a day separator says, seen from `now`. */
export function dayLabel(day: string, now: Date = new Date()): DayLabel {
  const today = localDay(now);
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (day === today) return { kind: "today" };
  if (day === localDay(y)) return { kind: "yesterday" };
  const [yy, mm, dd] = day.split("-").map(Number);
  return { kind: "date", date: new Date(yy!, mm! - 1, dd!) };
}

/** The list with a day separator before the first message of each day. */
export function withDays(messages: readonly PortalMessage[]): ({ kind: "day"; day: string } | { kind: "message"; message: PortalMessage })[] {
  const out: ({ kind: "day"; day: string } | { kind: "message"; message: PortalMessage })[] = [];
  let last = "";
  for (const message of messages) {
    const day = localDay(message.at);
    if (day !== last) {
      out.push({ kind: "day", day });
      last = day;
    }
    out.push({ kind: "message", message });
  }
  return out;
}

/** The newest message from the care team, or null. */
export function newestFromCareTeam(messages: readonly PortalMessage[]): PortalMessage | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]!.from === "care_team") return messages[i]!;
  }
  return null;
}

/** True when `at` is after the read marker (or there is none). */
export function isUnread(at: string, readThrough: string | null): boolean {
  return !readThrough || new Date(at).getTime() > new Date(readThrough).getTime();
}

/** Up to two initials of a stored name ("Dr. Lena Brandt" → "LB"); "?" for none. */
export function initialsOf(name: string | null | undefined): string {
  const words = (name ?? "")
    .replace(/^(dr|dr\.|nurse|prof|prof\.)\s+/i, "")
    .split(/\s+/)
    .filter((w) => /[A-Za-z\u00C0-\uFFFF]/.test(w));
  if (words.length === 0) return "?";
  const first = [...words[0]!][0] ?? "";
  const last = words.length > 1 ? ([...words[words.length - 1]!][0] ?? "") : "";
  return (first + last).toUpperCase();
}

/** The newest instant of the list (the poll's `after`), or null. */
export function newestAt(messages: readonly PortalMessage[]): string | null {
  return messages.length ? messages[messages.length - 1]!.at : null;
}
