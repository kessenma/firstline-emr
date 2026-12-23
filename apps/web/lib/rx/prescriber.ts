// apps/web/lib/rx/prescriber.ts
//
// The prescriber named on a prescription or medicine request: always the
// signed-in person, read from their account row. Values the client sends for
// prescribingDr / drEmail / drId are ignored. Who may prescribe at all:
// canPrescribe in @firstline/shared/medications.

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import type { UserSession } from "@/lib/dal";

export interface Prescriber {
  drId: string;
  prescribingDr: string;
  drEmail: string;
}

export async function prescriberFor(session: UserSession): Promise<Prescriber> {
  const [row] = await db
    .select({ firstName: users.firstName, lastName: users.lastName, email: users.email })
    .from(users)
    .where(eq(users.id, session.userId))
    .limit(1);
  const first = row?.firstName ?? session.firstName ?? "";
  const last = row?.lastName ?? session.lastName ?? "";
  return {
    drId: session.userId,
    prescribingDr: `${first} ${last}`.trim(),
    drEmail: row?.email ?? session.email ?? "",
  };
}
