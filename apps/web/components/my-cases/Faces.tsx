// apps/web/components/my-cases/Faces.tsx
"use client";
//
// Faces on the lists (docs/features/my-cases/next.md §1, Q31): staff photos where an account
// has one, initials otherwise, always through the shared Avatar. Patients never get a photo
// here: rows keep initials and record number.
//
//   FaceStack      the people on one case, surgeon, anesthesia, assistant, with a dashed empty
//                  circle for a missing role
//   FaceRow        a few faces then "+n" (room headers, a month's day, "Today with")
//   PeopleRail     the mission's people above the days, with their case count; drag a face onto
//                  a case to put them on it (planners, through the draft)

import type React from "react";
import { initialsOf, type AssignmentRole, type AssignmentRow } from "@firstline/shared/my-cases";
import { Avatar } from "@/components/ui/avatar";
import { LeadLabel } from "@/components/ui/lead-label";
import { cn } from "@/lib/utils";
import { ROLE_WORDS, isLive } from "./caseListView";
import { t, plural } from "@firstline/shared/i18n";

export interface FacePerson {
  key: string;
  name: string;
  image?: string | null;
  userId?: string | null;
  localStaffId?: string | null;
}

const SIZE = {
  sm: "!h-7 !w-7 [&>span]:text-overline",
  md: "!h-8 !w-8 [&>span]:text-caption",
  lg: "!h-10 !w-10 [&>span]:text-label",
} as const;

export type FaceSize = keyof typeof SIZE;

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/);
  return initialsOf(parts[0] ?? "", parts.length > 1 ? parts[parts.length - 1]! : "").replace(/[^\p{L}]/gu, "") || "?";
}

/** A picture a browser can load as is (signed URL or a site path); a bare storage key is not. */
export function faceSrc(image: string | null | undefined): string | undefined {
  if (!image) return undefined;
  return /^https?:\/\//i.test(image) || (image.startsWith("/") && !image.startsWith("//")) ? image : undefined;
}

/** One face: the account's photo, else initials on the muted circle. */
export function Face({ person, size = "sm", className, ring = true }: { person: Pick<FacePerson, "name" | "image">; size?: FaceSize; className?: string; ring?: boolean }) {
  return (
    <Avatar
      src={faceSrc(person.image)}
      alt={person.name}
      initials={initialsFor(person.name)}
      aria-hidden
      className={cn(
        SIZE[size],
        "shrink-0 border border-[hsl(var(--border-strong))] [&>span]:font-semibold [&>span]:tracking-tight [&>span]:text-foreground",
        ring && "ring-2 ring-card",
        className,
      )}
    />
  );
}

/** A dashed empty circle where a role has nobody yet. */
export function EmptyFace({ size = "sm", label }: { size?: FaceSize; label: string }) {
  return <span aria-hidden title={label} className={cn(SIZE[size], "inline-block shrink-0 rounded-full border-2 border-dashed border-[hsl(var(--border-strong))] bg-card")} />;
}

/** The account's picture on a case row (the list API sends it for staff, never patients). */
export function imageOf(a: object): string | null {
  const image = (a as { image?: unknown }).image;
  return typeof image === "string" && image ? image : null;
}

/** People who answered a call for help on the case (live rows that came through a call). */
export function callAnswerers(c: { assignments: readonly AssignmentRow[] }): FacePerson[] {
  return c.assignments
    .filter((a) => isLive(a) && a.via === "call")
    .map((a) => ({ key: personKeyOf(a), name: a.name, image: imageOf(a), userId: a.userId, localStaffId: a.localStaffId }));
}

export const personKeyOf = (a: Pick<AssignmentRow, "userId" | "name" | "localStaffId">): string =>
  a.userId ?? (a.localStaffId ? `local:${a.localStaffId}` : `name:${a.name}`);

const SLOTS: Array<{ label: string; roles: AssignmentRole[]; needed: boolean }> = [
  { label: "Surgeon", roles: ["surgeon"], needed: true },
  { label: "Anesthesia", roles: ["anesthesia_provider", "supervisor"], needed: true },
  { label: "Assistant", roles: ["assistant"], needed: false },
];

/** Who fills each slot of a case (live rows only), in the stack's order. */
export function caseSlots(c: { assignments: readonly AssignmentRow[] }) {
  const live = c.assignments.filter(isLive);
  return SLOTS.map((s) => ({ ...s, people: live.filter((a) => s.roles.includes(a.role)) }));
}

/** "Surgeon: Omar Khalil · Anesthesia: needed · Assistant: none" (the stack's tooltip). */
export function stackLabel(c: { assignments: readonly AssignmentRow[] }, anesthesiaWord = "needed"): string {
  return caseSlots(c)
    .map((s) => `${s.label}: ${s.people.length ? s.people.map((p) => p.name).join(", ") : s.needed ? (s.label === "Anesthesia" ? anesthesiaWord : "needed") : "none"}`)
    .join(" · ");
}

/** The faces on one case: surgeon first, then anesthesia, then assistant; dashed when missing. */
export function FaceStack({ c, size = "sm" }: { c: { assignments: readonly AssignmentRow[] }; size?: FaceSize }) {
  const slots = caseSlots(c);
  const label = stackLabel(c);
  return (
    <span role="img" aria-label={label} title={label} className="inline-flex shrink-0 items-center -space-x-0.5">
      {slots.map((s) =>
        s.people.length > 0 ? (
          s.people.slice(0, 2).map((p) => <Face key={p.id} person={{ name: p.name, image: imageOf(p) }} size={size} />)
        ) : (
          <EmptyFace key={s.label} size={size} label={s.needed ? t("{label}: needed", { label: s.label }) : t("{label}: none", { label: s.label })} />
        ),
      )}
    </span>
  );
}

/** Unique live people across cases, surgeons first, then by name. */
export function peopleOn(cases: ReadonlyArray<{ assignments: readonly AssignmentRow[] }>, opts: { leaveOut?: string | null } = {}): FacePerson[] {
  const order: Record<AssignmentRole, number> = { surgeon: 0, anesthesia_provider: 1, supervisor: 2, assistant: 3, nurse: 4 };
  const best = new Map<string, { p: FacePerson; rank: number }>();
  for (const c of cases)
    for (const a of c.assignments.filter(isLive)) {
      if (opts.leaveOut && a.userId === opts.leaveOut) continue;
      const key = personKeyOf(a);
      const rank = order[a.role];
      const cur = best.get(key);
      if (!cur || rank < cur.rank) best.set(key, { p: { key, name: a.name, image: imageOf(a), userId: a.userId, localStaffId: a.localStaffId }, rank });
    }
  return [...best.values()].sort((x, y) => x.rank - y.rank || x.p.name.localeCompare(y.p.name)).map((x) => x.p);
}

/** Up to `max` faces, then "+n". */
export function FaceRow({ people, max = 3, size = "sm", label }: { people: readonly FacePerson[]; max?: number; size?: FaceSize; label?: string }) {
  if (people.length === 0) return null;
  const shown = people.slice(0, max);
  const more = people.length - shown.length;
  const names = people.map((p) => p.name).join(", ");
  return (
    <span role="img" aria-label={label ? `${label}: ${names}` : names} title={names} className="inline-flex items-center -space-x-0.5">
      {shown.map((p) => (
        <Face key={p.key} person={p} size={size} />
      ))}
      {more > 0 && (
        <span className={cn(SIZE[size], "z-10 inline-flex items-center justify-center rounded-full bg-muted font-mono text-overline font-semibold text-foreground ring-2 ring-card")}>{`+${more}`}</span>
      )}
    </span>
  );
}

// ─── People rail (planners) ──────────────────────────────────────────────────────────────────

export const DRAG_PERSON = "application/x-firstline-person";

export interface RailPerson extends FacePerson {
  role: string;
  count: number;
  /** A lead's label after the name (the words: missionRoleLabels.ts). Absent for everyone else. */
  lead?: string | null;
}

export function PeopleRail({ people, canDrag, rangeWord }: { people: readonly RailPerson[]; canDrag: boolean; rangeWord: string }) {
  if (people.length === 0) return null;
  return (
    <section aria-label="People on this mission" className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">People</h2>
        <p className="text-caption text-muted-foreground">{canDrag ? `Cases ${rangeWord}. Drag a face onto a case to put them on it.` : `Cases ${rangeWord}.`}</p>
      </div>
      <ul className="flex flex-wrap gap-2">
        {people.map((p) => (
          <li
            key={p.key}
            draggable={canDrag}
            onDragStart={(e: React.DragEvent) => {
              e.dataTransfer.setData(DRAG_PERSON, JSON.stringify({ userId: p.userId ?? null, localStaffId: p.localStaffId ?? null, name: p.name, role: p.role }));
              e.dataTransfer.effectAllowed = "copy";
            }}
            className={cn(
              "flex items-center gap-2 rounded-full border border-border bg-background py-1 pr-3 pl-1",
              canDrag && "cursor-grab active:cursor-grabbing",
              p.count === 0 && "opacity-60",
            )}
          >
            <Face person={p} size="md" ring={false} />
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                <span className="text-sm font-medium">{p.name}</span>
                <LeadLabel label={p.lead} />
              </span>
              <span className="text-caption text-muted-foreground">{plural(p.count, { one: "{role} · # case", other: "{role} · # cases" }, { role: p.role })}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The role a dropped person takes on a case: anesthesia for anesthesia people, else the surgeon
 * place when it is free, else assistant. */
export function roleForDrop(person: { role: string }, c: { assignments: readonly AssignmentRow[] }): AssignmentRole {
  if (/anesth/i.test(person.role)) return "anesthesia_provider";
  const hasSurgeon = c.assignments.some((a) => isLive(a) && a.role === "surgeon");
  return hasSurgeon ? "assistant" : "surgeon";
}

export const roleWord = (r: AssignmentRole) => ROLE_WORDS[r];
