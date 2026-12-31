// apps/web/lib/specialties/offered.ts
//
// `specialtyFields` of the organization profile (docs/features/org-modules/README.md, Phase 4,
// D7; the shape of the specialties plan's T2): the fields in use, each with its specialties
// that are not retired, in the catalogue's order. GET /api/org/profile and the root layout's
// `useOrg()` both carry it (lib/org/index.ts, app/layout.tsx), so every picker on the web, the
// phone and the signed-out sign-up page offers the same names. Pickers read it through
// `offeredSpecialtyNames` (@firstline/shared/org).
//
// The rule is the writer's (lib/specialties/assign.ts): a name not held yet is accepted when it
// is not retired and its field is in use (and, for a patient, when it goes on patients). The
// `unsorted` field is never in use, so its names are never offered.

import { asc, eq, isNull, and, inArray, notInArray, or, type SQL } from "drizzle-orm";
import type { ProfileSpecialtyField } from "@firstline/shared/org";
import { narrowedFieldKeys } from "@firstline/shared/demo";
import { setupOfScope, type SetupScope } from "@/lib/demo/visitorSetup";
import { db } from "@/db";
import { specialties, specialtyFields } from "@/db/schema";

type Reader = Pick<typeof db, "select">;

/**
 * The fields in use with their specialties. A database error throws. `narrowing` changes which
 * fields count as in use (a demo visitor's narrowing, org-modules D14): those it removes are left
 * out, those it adds are in whatever their own switch says.
 */
export async function readSpecialtyFieldsInUse(
  reader: Reader = db,
  narrowing: { add: readonly string[]; remove: readonly string[] } | null = null,
): Promise<ProfileSpecialtyField[]> {
  let inUse: SQL = eq(specialtyFields.inUse, true);
  if (narrowing) {
    const kept = narrowing.remove.length > 0 ? and(inUse, notInArray(specialtyFields.key, [...narrowing.remove]))! : inUse;
    inUse = narrowing.add.length > 0 ? or(kept, inArray(specialtyFields.key, [...narrowing.add]))! : kept;
  }
  const rows = await reader
    .select({
      fieldKey: specialtyFields.key,
      fieldName: specialtyFields.name,
      beta: specialtyFields.beta,
      id: specialties.id,
      key: specialties.key,
      name: specialties.name,
      onPatients: specialties.onPatients,
    })
    .from(specialtyFields)
    .innerJoin(specialties, eq(specialties.fieldId, specialtyFields.id))
    .where(and(inUse, isNull(specialties.retiredAt)))
    .orderBy(asc(specialtyFields.sort), asc(specialtyFields.key), asc(specialties.sort), asc(specialties.name));
  const fields: ProfileSpecialtyField[] = [];
  for (const r of rows) {
    let field = fields.find((f) => f.key === r.fieldKey);
    if (!field) {
      field = { key: r.fieldKey, name: r.fieldName, beta: r.beta, specialties: [] };
      fields.push(field);
    }
    field.specialties.push({ id: r.id, key: r.key, name: r.name, onPatients: r.onPatients });
  }
  return fields;
}

/**
 * `specialtyFields` for the organization profile, as a spread: `{ specialtyFields }`, or nothing
 * when the catalogue could not be read (clients then offer the eight orthopedic names, as
 * before; the writer still decides what is stored). With a demo visitor's session, narrowed by
 * their answer (org-modules D14). Never throws.
 */
export async function specialtyFieldsProfileField(viewer?: SetupScope | null): Promise<{ specialtyFields?: ProfileSpecialtyField[] }> {
  try {
    const setup = viewer?.demoSpace ? await setupOfScope(viewer).catch(() => null) : null;
    return { specialtyFields: await readSpecialtyFieldsInUse(db, narrowedFieldKeys(setup)) };
  } catch (error) {
    console.error("[specialties] could not read the specialty fields in use:", error);
    return {};
  }
}
