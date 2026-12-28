// apps/web/components/my-cases/testing/fixtures.ts
// Made-up cases for the My cases view tests. No real people.
import type { AssignmentRow, CaseListItem } from "@firstline/shared/my-cases";

let seq = 0;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const nextId = () => uuid(++seq);

export const ME = uuid(900);
export const OTHER = uuid(901);

export function person(p: Partial<AssignmentRow> & Pick<AssignmentRow, "caseId" | "role">): AssignmentRow {
  return {
    id: nextId(),
    patientId: uuid(500),
    missionId: null,
    userId: null,
    name: "Made-up Person",
    localStaffId: null,
    state: "on",
    via: "planner",
    addedById: null,
    addedByName: null,
    publishedAt: "2026-12-27T10:00:00.000Z",
    removedAt: null,
    removedByName: null,
    createdAt: "2026-12-27T10:00:00.000Z",
    updatedAt: "2026-12-27T10:00:00.000Z",
    ...p,
  };
}

export function aCase(p: Partial<CaseListItem> = {}): CaseListItem {
  const id = p.id ?? nextId();
  return {
    id,
    patientId: uuid(500),
    missionId: null,
    operation: "Knee arthroscopy",
    hospital: null,
    status: "planned",
    plannedOn: "2026-12-29",
    room: "Room 1",
    listPosition: 1,
    plannedMinutes: 60,
    standby: false,
    confirmedAt: "2026-12-27T10:00:00.000Z",
    confirmedByName: null,
    cancelledAt: null,
    cancelledByName: null,
    cancelReason: null,
    createdAt: "2026-12-27T10:00:00.000Z",
    updatedAt: "2026-12-27T10:00:00.000Z",
    patient: { id: uuid(500), firstName: "Test", lastName: "Patient", initials: "T.P.", mrn: "1001", status: "Pre-Op / Cleared" },
    assignments: [],
    openCalls: [],
    gaps: ["surgeon", "anesthesia"],
    toConfirm: false,
    ...p,
  };
}
