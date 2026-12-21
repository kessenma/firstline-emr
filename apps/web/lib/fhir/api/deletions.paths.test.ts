// Every hard delete of a table the FHIR API serves goes through a deletion record (Phase 7, RD18).
// A new `.delete(<table>)` or `DELETE FROM <table>` elsewhere fails this test: route it through
// lib/fhir/api/deletions.ts, or add it here with the reason it isn't a deletion the API must report.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const WEB = join(import.meta.dir, "..", "..", "..");

const SERVED_TABLES = [
  ["patients", "patients"],
  ["notes", "notes"],
  ["missions", "missions"],
  ["patientListItems", "patient_list_items"],
  ["patientEncounters", "patient_encounters"],
  ["patientObservations", "patient_observations"],
  ["rxOrderItems", "rx_order_items"],
  ["rxOrders", "rx_orders"],
  ["medOrders", "med_orders"],
  ["patientCareTeam", "patient_care_team"],
  ["users", "users"],
  ["organizationProfile", "organization_profile"],
] as const;

const DRIZZLE = new RegExp(`\\.delete\\(\\s*(?:schema\\.)?(${SERVED_TABLES.map(([t]) => t).join("|")})\\b`);
const RAW = new RegExp(`DELETE\\s+FROM\\s+"?(${SERVED_TABLES.map(([, t]) => t).join("|")})\\b`, "i");

/** Files allowed to delete served rows, and why. */
const ALLOWED: Record<string, string> = {
  "lib/fhir/api/deletions.ts": "the helpers: record, then delete, in one transaction",
  "lib/clinical/listItems.ts": "deleteImportedListItems: snapshot, delete, recordFromSnapshot",
  "lib/rx/items.ts": "writeRxItems: records the lines that are gone before deleting them",
  "lib/fhir/import/undo.ts": "records visit rows and patients before deleting them",
  "lib/backup/restoreService.ts": "a restore, not a deletion: `_since` before it returns everything (RD10)",
  "lib/backup/testing/restoreInMemory.ts":
    "the frozen in-memory restore the streaming restore is compared with in tests (not used by the app)",
  "lib/demo/visitors.ts":
    "a demo server's reset: visitors' own accounts go with the rest of the made-up data (reset.ts " +
    "empties every table the same way), and a demo blocks every way to switch the FHIR API on",
};

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

describe("hard deletes of served rows (RD18)", () => {
  const files = [...walk(join(WEB, "app")), ...walk(join(WEB, "lib"))];
  const deleting = files
    .filter((f) => {
      const text = readFileSync(f, "utf8");
      return DRIZZLE.test(text) || RAW.test(text);
    })
    .map((f) => relative(WEB, f))
    .sort();

  test("only the allowed files delete served rows", () => {
    expect(deleting).toEqual(Object.keys(ALLOWED).sort());
  });

  test("the allowed files (except restore) use the deletion records", () => {
    for (const f of Object.keys(ALLOWED)) {
      if (f.endsWith("restoreService.ts") || f.endsWith("restoreInMemory.ts") || f.endsWith("deletions.ts")) continue;
      // The demo reset: a demo has no FHIR API to report deletions to (reason above).
      if (f === "lib/demo/visitors.ts") continue;
      expect(readFileSync(join(WEB, f), "utf8")).toMatch(/recordPatientDeletions|recordFromSnapshot/);
    }
  });

  test("the delete routes call the helpers", () => {
    const routes: Record<string, string> = {
      "app/api/admin/patients/delete/route.ts": "deletePatientRecorded",
      "app/api/patient/[id]/route.ts": "deletePatientRecorded",
      "app/api/patient/notes/[id]/route.ts": "deleteNoteRecorded",
      "app/api/patient/[id]/notes/doctor-notes/route.ts": "deleteNoteRecorded",
      "app/api/admin/POST/delete-mission/route.ts": "deleteMissionRecorded",
    };
    for (const [f, helper] of Object.entries(routes)) {
      expect(readFileSync(join(WEB, f), "utf8")).toContain(`await ${helper}(`);
    }
  });
});
