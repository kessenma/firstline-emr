// apps/web/lib/demo/anesthesiaListHistorySample.ts
//
// The three lines a demo server's History of the drug list and the case templates starts with
// (anesthesia record, round 2, Phase 6C), so the History has something to show before anyone
// changes a list. On a demo nobody can: the two lists cannot be saved there, so these lines are
// the same for every visitor, and the History says they are samples.
//
// They are records of changes nobody made, not examples to follow:
//   - The rows they name are made up ("Sample drug (made-up)", "Sample template (made-up)") and
//     are not rows of the built-in lists. No real drug, no protocol.
//   - Each change is a name or a place in the list. None is a dose, a strength, a unit, a route
//     or a limit, and no line holds a number that could be read as one.
//   - One line was made as an admin, two as the mission's anesthesia lead (with the mission the
//     lead leads), so both capacities show.
//   - Their times are set when the seed runs: three, two and one day before.
//
// A line is written the way lib/anesthesia/service.ts writes one (recordListChange): the row
// before and after without its id and its "who and when", the name kept as text. Seed ids, so
// a reset writes the same rows again. The table has no demo space (lib/demo/spaces.ts). No
// imports from scripts/, no environment, no random ids (seed.test.ts).
import type * as t from "@/db/schema";

const DAY_MS = 86_400_000;

/** The made-up rows the lines are about. Neither key is one of a built-in list. */
export const SAMPLE_LIST_DRUG_KEY = "sample_drug_made_up";
export const SAMPLE_LIST_TEMPLATE_KEY = "sample_template_made_up";

export interface AnesthesiaListHistorySampleInput {
  /** seedIds() of the running seed: the same key gives the same id on every run. */
  id: (table: string, key: string) => string;
  now: Date;
  /** The seeded admin. */
  admin: { id: string; name: string };
  /** The seeded person marked to lead the mission's anesthesia. */
  lead: { id: string; name: string };
  /** The mission that person leads. */
  missionId: string;
}

export type AnesthesiaListHistoryLine = typeof t.anesthesiaListChanges.$inferInsert;

/** A made-up drug row as the history keeps one: no dose, no limit, and no strength listed. */
const drugRow = (name: string, position: number) => ({
  key: SAMPLE_LIST_DRUG_KEY,
  name,
  strengths: [] as string[],
  unit: "ml",
  route: "Other",
  drugClass: null,
  controlled: false,
  antibiotic: false,
  active: true,
  position,
});

/** A made-up template row as the history keeps one: two steps, no button, no reminder. */
const templateRow = (position: number) => ({
  key: SAMPLE_LIST_TEMPLATE_KEY,
  name: "Sample template (made-up)",
  technique: null,
  steps: ["anesthesia_start", "anesthesia_end"],
  drugButtons: [] as string[],
  reminders: [] as string[],
  active: true,
  position,
});

/** The three lines, oldest first. */
export function anesthesiaListHistorySample(input: AnesthesiaListHistorySampleInput): AnesthesiaListHistoryLine[] {
  const daysAgo = (days: number) => new Date(input.now.getTime() - days * DAY_MS);
  const asAdmin = { byId: input.admin.id, byName: input.admin.name, byAs: "admin" as const, missionId: null };
  const asLead = { byId: input.lead.id, byName: input.lead.name, byAs: "anesthesia_lead" as const, missionId: input.missionId };
  return [
    // An admin moved the sample drug to the top of the list.
    {
      id: input.id("anesthesia_list_changes", "sample-drug:moved"),
      list: "drug_list",
      rowKey: SAMPLE_LIST_DRUG_KEY,
      change: "changed",
      before: drugRow("Sample drug (made-up)", 2),
      after: drugRow("Sample drug (made-up)", 0),
      ...asAdmin,
      at: daysAgo(3),
    },
    // The lead gave it another name.
    {
      id: input.id("anesthesia_list_changes", "sample-drug:renamed"),
      list: "drug_list",
      rowKey: SAMPLE_LIST_DRUG_KEY,
      change: "changed",
      before: drugRow("Sample drug (made-up)", 0),
      after: drugRow("Sample drug, renamed (made-up)", 0),
      ...asLead,
      at: daysAgo(2),
    },
    // The lead moved the sample template up one place.
    {
      id: input.id("anesthesia_list_changes", "sample-template:moved"),
      list: "case_templates",
      rowKey: SAMPLE_LIST_TEMPLATE_KEY,
      change: "changed",
      before: templateRow(1),
      after: templateRow(0),
      ...asLead,
      at: daysAgo(1),
    },
  ];
}
