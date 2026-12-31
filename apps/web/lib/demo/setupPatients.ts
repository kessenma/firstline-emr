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
// Which answer leaves them out is the shared rule (@firstline/shared/demo, setupPatients.ts).
//
// Used by the web's patient lists (lib/patient/listPage.ts, lib/server/patients.ts, the patient
// search). A chart opened by its address still opens. The phone's lists come from sync, which
// sends the space's rows: the profile a visitor's phone reads carries the same ids as
// `demo.leftOutPatients` (withLeftOutPatients, from lib/org/index.ts), and the phone leaves them out.

import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { patients } from "@/db/schema";
import { setupLeavesOutSeedCopies, type DemoInfo } from "@firstline/shared/demo";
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
  if (!setupLeavesOutSeedCopies(setup)) return undefined;
  return seededCopiesLeftOut(space);
}

/** The ids of `space`'s copies of the seeded patients, one column, for a subquery. */
function seededCopyIds(space: string): SQL {
  return sql`SELECT demo_copy_id(${space}::uuid, seeded.id) FROM patients seeded WHERE seeded.demo_space IS NULL`;
}

/** "Not one of `space`'s copies of the seeded patients". */
export function seededCopiesLeftOut(space: string): SQL {
  return sql`${patients.id} NOT IN (
    ${seededCopyIds(space)}
  )`;
}

/**
 * `demo` with `leftOutPatients` for the phone (the profile a visitor's own session reads): the
 * ids the web's lists leave out, while the visitor's answer (`demo.setup`) leaves them out.
 * Unchanged for anyone without a space, a surgical visitor, no answer, and when the read fails.
 */
export async function withLeftOutPatients(demo: DemoInfo, viewer: SetupScope | null | undefined): Promise<DemoInfo> {
  const space = viewer?.demoSpace ?? null;
  if (!space || !setupLeavesOutSeedCopies(demo.setup)) return demo;
  try {
    const result = await db.execute(sql`SELECT ids.copy::text AS id FROM (${seededCopyIds(space)}) AS ids(copy)`);
    const rows = ((result as { rows?: unknown[] }).rows ?? (result as unknown as unknown[])) as Array<{ id?: unknown }>;
    const ids = rows.map((r) => r.id).filter((id): id is string => typeof id === "string");
    return { ...demo, leftOutPatients: ids };
  } catch (error) {
    console.error("[demo] could not read the seed copies a telehealth visitor's lists leave out:", error);
    return demo;
  }
}
