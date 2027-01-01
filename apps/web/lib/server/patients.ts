// apps/web/lib/server/patients.ts
// Server-side patient fetching for the dashboard's server component: the
// shared patient list fields only (lib/patient/listFields.ts), like the list
// routes, plus each patient's unread message count.

import { db } from "@/db";
import { patients, users } from "@/db/schema";
import { and, eq, type SQL } from "drizzle-orm";
import { archivedPatient, notArchivedPatient } from "@/lib/patient/archive";
import { verifySession } from "@/lib/dal";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { setupPatientFilter } from "@/lib/demo/setupPatients";
import { getBatchUnreadCounts } from "@/lib/telegram-db-helpers";
import { patientListSelectWithCoordinator } from "@/lib/patient/listFields";
import type { CareTeamMemberJSON } from "@firstline/shared/care-team";

/** A patient list row (the shared list fields) with its unread message count. */
export type ServerPatient = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  status: string | null;
  priority: string | null;
  hospital: string | null;
  specialties: string[] | null;
  missionId: string | null;
  careTeam: CareTeamMemberJSON[] | null;
  dashboardNotes: string | null;
  chiefComplaint: string | null;
  triagedBy: {
    firstName?: string;
    lastName?: string;
    email?: string;
  } | null;
  hasSpecialtyWithoutDoctors: boolean | null;
  coordinatorId: string | null;
  city: string | null;
  country: string | null;
  language: string | null;
  genderPreference: string | null;
  createdAt: Date;
  updatedAt: Date | null;
  /** Whether the patient has a Telegram chat (the chat opens with the chart). */
  hasTelegram: boolean;
  coordinator: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string | null;
    accountType: string | null;
  } | null;
  unreadMessages: number;
};

function cleanSpecialties(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  return value.filter((s): s is string => typeof s === "string");
}

async function fetchListWithMessages(where: SQL, label: string): Promise<ServerPatient[]> {
  try {
    // Account state from the database (lib/dal.ts): an account that is no
    // longer approved gets nothing.
    const session = await verifySession({ noRedirect: true });
    if (!session?.userId || !session.accountType) {
      console.error("[Server] No valid session found");
      return [];
    }

    // The chat id is read here only to count unread messages; it never leaves
    // the server with the list.
    const rows = await db
      .select({ ...patientListSelectWithCoordinator, chatId: patients.telegramChatId })
      .from(patients)
      .leftJoin(users, eq(patients.coordinatorId, users.id))
      // On a demo, a visitor's own copies only (lib/demo/spaceFilter.ts), without the surgical
      // seed copies for a telehealth visitor (lib/demo/setupPatients.ts).
      .where(and(where, demoSpaceFilter(patients.demoSpace, session), await setupPatientFilter(session)));

    const chatIds = rows.map((r) => r.chatId).filter((id): id is string => !!id);
    const unread = chatIds.length > 0 ? await getBatchUnreadCounts(chatIds) : {};

    return rows.map(({ chatId, ...patient }) => ({
      ...patient,
      triagedBy:
        patient.triagedBy && typeof patient.triagedBy === "object"
          ? (patient.triagedBy as ServerPatient["triagedBy"])
          : null,
      careTeam: Array.isArray(patient.careTeam)
        ? (patient.careTeam as unknown as CareTeamMemberJSON[])
        : null,
      specialties: cleanSpecialties(patient.specialties),
      hasTelegram: !!patient.hasTelegram,
      unreadMessages: chatId ? unread[chatId] || 0 : 0,
    })) as ServerPatient[];
  } catch (error) {
    console.error(`[Server] Error fetching ${label} patients with messages:`, error);
    // Return empty array on error to prevent server component failures
    return [];
  }
}

/** Active (not discharged or closed) patients with unread message counts. */
export function fetchActivePatientsWithMessages(): Promise<ServerPatient[]> {
  return fetchListWithMessages(notArchivedPatient(), "active");
}

/** Discharged and closed patients with unread message counts. */
export function fetchArchivedPatientsWithMessages(): Promise<ServerPatient[]> {
  return fetchListWithMessages(archivedPatient(), "archived");
}

/** Both lists, fetched in parallel. */
export async function fetchAllPatientsWithMessages(): Promise<{
  active: ServerPatient[];
  archived: ServerPatient[];
}> {
  const [active, archived] = await Promise.all([
    fetchActivePatientsWithMessages(),
    fetchArchivedPatientsWithMessages(),
  ]);
  return { active, archived };
}
