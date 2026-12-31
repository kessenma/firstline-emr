// apps/web/lib/patient/archive.ts
//
// Which patients the dashboard's archive holds: those whose status is a closing value of either
// status set ('Post-Op / Discharged', 'Closed'; docs/features/org-modules/README.md, D5). The
// active list is everyone else. One place, so the list routes, the server prefetch and the
// unassigned-specialty list can't disagree. A patient with no status at all is in neither, as
// before (SQL compares NULL as unknown).

import { inArray, notInArray } from "drizzle-orm";
import { CLOSED_STATUSES } from "@firstline/shared/patient";
import { patients } from "@/db/schema";

/** Patients still in care (the active list). */
export const notArchivedPatient = () => notInArray(patients.status, [...CLOSED_STATUSES]);

/** Patients whose care has ended (the archive). */
export const archivedPatient = () => inArray(patients.status, [...CLOSED_STATUSES]);
