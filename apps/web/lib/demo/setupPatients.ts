// apps/web/lib/demo/setupPatients.ts
//
// A telehealth visitor's patient lists (Gxza Health demo, org-modules D14;
// docs/features/demo-per-visitor.md, "Surgical missions or telehealth"). Every visitor's space
// holds a copy of each seeded patient, and the seed is a surgical mission (orthopedic
// specialties, surgical statuses), so a visitor who answered "Telehealth" saw "Orthopedic
// Oncology" cards beside their telehealth patients.
//
// Of the two ways out (seed telehealth patients into such a space, or leave the surgical seed
// copies out of that visitor's lists) this is the second: smaller, and nothing changes for a
// surgical visitor or for anyone without a space. The copies stay in the space (switching back to
// surgical shows them again, as the visitor left them); only the lists leave them out. A seeded
// copy is a patient of the space whose id is demo_copy_id(space, id of a patient without a space)
// (migration 0090); the sample intake's patients and those the visitor adds are not copies.
//
// Used by the web's patient lists (lib/patient/listPage.ts, lib/server/patients.ts, the patient
// search). A chart opened by its address still opens. The phone's lists come from sync, which
// sends the space's rows; it can leave the same rows out with `demo.setup` (not done here).

import { sql, type SQL } from "drizzle-orm";
import { patients } from "@/db/schema";
import { setupOfScope, type SetupScope } from "./visitorSetup";

/**
 * The extra condition on `patients` for a viewer's lists: none (undefined) for a surgical
 * visitor, a visitor without an answer, and everyone without a space; for a telehealth visitor,
 * "not a copy of a seeded (surgical) patient". Never throws: a failed read leaves the list as it is.
 */
export async function setupPatientFilter(viewer: SetupScope | null | undefined): Promise<SQL | undefined> {
  const space = viewer?.demoSpace ?? null;
  if (!space) return undefined;
  const setup = await setupOfScope(viewer).catch(() => null);
  if (setup !== "telehealth") return undefined;
  return seededCopiesLeftOut(space);
}

/** "Not one of `space`'s copies of the seeded patients". */
export function seededCopiesLeftOut(space: string): SQL {
  return sql`${patients.id} NOT IN (
    SELECT demo_copy_id(${space}::uuid, seeded.id) FROM patients seeded WHERE seeded.demo_space IS NULL
  )`;
}
