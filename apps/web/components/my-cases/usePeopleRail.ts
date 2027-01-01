// apps/web/components/my-cases/usePeopleRail.ts
"use client";
//
// The planner's people rail (next.md §1, Q31): the mission's clinicians and local staff with
// their faces and how many cases they have in the range shown, and dropping a face onto a
// case to put that person on it (through the draft, or live when the mission plans live).

import type React from "react";
import { useCallback, useMemo } from "react";
import { leadLabelOf, type CaseListItem, type LocalStaffRow, type MissionRoleRow } from "@firstline/shared/my-cases";
import { isClinician } from "@firstline/shared/user";
import { useToast } from "@/components/hooks/useToast";
import { ROLE_WORDS, isLive } from "./caseListView";
import { personName, type DirectoryPerson } from "./CaseDialogs";
import { DRAG_PERSON, personKeyOf, roleForDrop, type RailPerson } from "./Faces";
import { useCaseSettings } from "./useCaseData";
import type { PersonChoice } from "./useCaseActions";
import { t } from "@firstline/shared/i18n";
import { shown } from "@/lib/i18n/labels";

/** The mission's clinicians: its members, or every approved clinician when nobody is a member. */
export function missionClinicians(people: readonly DirectoryPerson[], missionId: string | null): DirectoryPerson[] {
  const clinicians = people.filter((p) => isClinician(p.accountType));
  const members = clinicians.filter((p) => missionId && (p.missions ?? []).includes(missionId));
  return members.length ? members : clinicians;
}

/** Rail people, busiest first: role = the role they hold most in the range, else a guess.
 * `markers` (the mission's marker rows) puts a lead's label after the name. */
export function railPeople(
  cases: readonly CaseListItem[],
  clinicians: readonly DirectoryPerson[],
  localStaff: readonly LocalStaffRow[],
  markers: readonly MissionRoleRow[] = [],
): RailPerson[] {
  const counts = new Map<string, { n: number; roles: Map<string, number> }>();
  for (const c of cases)
    for (const a of c.assignments)
      if (isLive(a) && !c.cancelledAt) {
        const k = personKeyOf(a);
        const cur = counts.get(k) ?? { n: 0, roles: new Map() };
        cur.n += 1;
        cur.roles.set(ROLE_WORDS[a.role], (cur.roles.get(ROLE_WORDS[a.role]) ?? 0) + 1);
        counts.set(k, cur);
      }
  const roleOf = (k: string, fallback: string) => {
    const r = counts.get(k)?.roles;
    return r && r.size ? [...r.entries()].sort((a, b) => b[1] - a[1])[0]![0] : fallback;
  };
  const staff = clinicians.map((p) => {
    const anesthesia = (p.doctorSpecialty ?? []).some((x) => /anesth/i.test(x));
    return { key: p.id, userId: p.id, name: personName(p), image: p.image ?? null, role: roleOf(p.id, anesthesia ? "Anesthesia" : "Surgeon"), count: counts.get(p.id)?.n ?? 0, lead: leadLabelOf(markers, p.id) };
  });
  const local = localStaff
    .filter((x) => x.active)
    .map((x) => ({ key: `local:${x.id}`, localStaffId: x.id, name: x.name, image: null, role: roleOf(`local:${x.id}`, x.role?.trim() || "Local staff"), count: counts.get(`local:${x.id}`)?.n ?? 0 }));
  return [...staff, ...local].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function usePeopleRail(o: {
  enabled: boolean;
  missionId: string | null;
  cases: readonly CaseListItem[];
  people: readonly DirectoryPerson[] | undefined;
  localStaff: readonly LocalStaffRow[] | undefined;
  canPut: boolean;
  inDraft: boolean;
  addPerson: (c: CaseListItem, who: PersonChoice, role: ReturnType<typeof roleForDrop>) => unknown;
}) {
  const { setToast } = useToast();
  const { enabled, missionId, cases, people, localStaff, canPut, inDraft, addPerson } = o;
  // The mission's markers, from the settings the page already loads (the same query).
  const markers = useCaseSettings(missionId, enabled).data?.roles;
  const rail = useMemo(
    () => (enabled ? railPeople(cases, missionClinicians(people ?? [], missionId), localStaff ?? [], markers) : []),
    [enabled, cases, people, missionId, localStaff, markers],
  );

  /** Drop handlers for a case row or block (only planned, not cancelled cases take a face). */
  const personDrop = useCallback(
    (c: CaseListItem): React.HTMLAttributes<HTMLDivElement> | undefined =>
      canPut && c.status === "planned" && !c.cancelledAt
        ? {
            onDragOver: (e: React.DragEvent) => {
              if (e.dataTransfer.types.includes(DRAG_PERSON)) e.preventDefault();
            },
            onDrop: (e: React.DragEvent) => {
              const raw = e.dataTransfer.getData(DRAG_PERSON);
              if (!raw) return;
              e.preventDefault();
              e.stopPropagation();
              let who: PersonChoice & { role: string };
              try {
                who = JSON.parse(raw) as PersonChoice & { role: string };
              } catch {
                return; // Not a face from this page.
              }
              const key = personKeyOf({ userId: who.userId ?? null, name: who.name, localStaffId: who.localStaffId ?? null });
              if (c.assignments.some((a) => isLive(a) && personKeyOf(a) === key)) {
                setToast({ title: `${who.name} is already on this case` });
                return;
              }
              const role = roleForDrop(who, c);
              void addPerson(c, { userId: who.userId ?? null, localStaffId: who.localStaffId ?? null, name: who.name }, role);
              setToast({ title: t("{name} put on as {role}", { name: who.name, role: shown(ROLE_WORDS[role]).toLowerCase() }), description: inDraft ? "In the draft until you publish." : undefined });
            },
          }
        : undefined,
    [canPut, inDraft, addPerson, setToast],
  );

  return { rail, personDrop, canPut };
}
