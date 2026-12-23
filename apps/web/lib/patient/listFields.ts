// apps/web/lib/patient/listFields.ts
//
// The patient list's columns for drizzle selects: the shared list set
// (PATIENT_LIST_FIELDS in @firstline/shared/patient-dashboard) and nothing else.
// Every list route and the server-rendered dashboard select through this, so
// contact details, date of birth and the clinical record never reach a list.
// listFields.test.ts checks the keys against the shared set.

import { sql } from "drizzle-orm";
import { patients, users } from "@/db/schema";
import type { PatientListField } from "@firstline/shared/patient-dashboard";
import { patientSpecialtyNames } from "@/lib/specialties/read";

const listColumns = {
  id: patients.id,
  firstName: patients.firstName,
  lastName: patients.lastName,
  status: patients.status,
  priority: patients.priority,
  hospital: patients.hospital,
  specialties: patientSpecialtyNames(),
  missionId: patients.missionId,
  careTeam: patients.careTeam,
  dashboardNotes: patients.dashboardNotes,
  chiefComplaint: patients.chiefComplaint,
  triagedBy: patients.triagedBy,
  hasSpecialtyWithoutDoctors: patients.hasSpecialtyWithoutDoctors,
  coordinatorId: patients.coordinatorId,
  city: patients.city,
  country: patients.country,
  language: patients.language,
  genderPreference: patients.genderPreference,
  createdAt: patients.createdAt,
  updatedAt: patients.updatedAt,
} satisfies Record<PatientListField, unknown>;

/** The list columns plus `hasTelegram` (whether the patient has a Telegram chat). */
export const patientListSelect = {
  ...listColumns,
  hasTelegram: sql<boolean>`(${patients.telegramChatId} IS NOT NULL AND ${patients.telegramChatId} <> '')`,
};

/**
 * patientListSelect plus the coordinator (a staff member, joined from users).
 * Use with `.leftJoin(users, eq(patients.coordinatorId, users.id))`.
 */
export const patientListSelectWithCoordinator = {
  ...patientListSelect,
  coordinator: {
    id: users.id,
    firstName: users.firstName,
    lastName: users.lastName,
    email: users.email,
    accountType: users.accountType,
  },
};
