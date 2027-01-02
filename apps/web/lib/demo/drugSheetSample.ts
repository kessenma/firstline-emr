// apps/web/lib/demo/drugSheetSample.ts
//
// The six rows a demo server's drugs sheet of the Amman mission starts with (Drugs on a
// mission, phases DR2 and DR2A), so the page has something to show before anyone types.
// Mission-keyed: each visitor gets their own copy (lib/demo/spaces.ts), and the nightly reset
// puts these rows back, with their ages counted from the reset.
//
// They are made-up entries of a sheet, not a packing list to follow:
//   - Every name is a name of the built-in drug list (DRUG_LIST), with its key. The built-in
//     list holds no strength, so no row has one. Nothing here is a dose, a rate or a regimen.
//   - On site is yes, no and not known; two rows are ticked needed; one row has a short note
//     in plain words.
//   - "By" is the seeded person marked to lead the mission's anesthesia: the account that typed
//     the sheet's value. No patient, no case.
//
// A row's history is written the way lib/anesthesia/drugSheet.ts writes it: one line when the
// row was added, one per part that was typed. Seed ids, so a reset writes the same rows again.
// No imports from scripts/, no environment, no random ids (seed.test.ts).
import { DRUG_LIST } from "@firstline/shared/anesthesia";
import type * as t from "@/db/schema";

const DAY_MS = 86_400_000;

export interface DrugSheetSampleInput {
  /** seedIds() of the running seed: the same key gives the same id on every run. */
  id: (table: string, key: string) => string;
  now: Date;
  /** The seeded person marked to lead the mission's anesthesia. */
  lead: { id: string; name: string };
  missionId: string;
}

export type DrugSheetSampleRow = typeof t.missionDrugSheetRows.$inferInsert;
export type DrugSheetSampleLine = typeof t.missionDrugSheetChanges.$inferInsert;

interface Sample {
  /** A key of the built-in drug list. */
  key: string;
  onSite: "yes" | "no" | "not_known";
  /** Days before the seed ran that the on-site part was typed. */
  onSiteDaysAgo?: number;
  amountNote?: string;
  needed?: boolean;
  neededDaysAgo?: number;
  /**
   * Two rows count containers: the row's unit and two whole numbers (phase DR2A). They are
   * counts of vials or ampoules on a shelf, plainly made up, and never a dose.
   */
  unit?: string;
  onSiteCount?: number;
  neededCount?: number;
}

/** The six rows, in the order they were added. */
export const DRUG_SHEET_SAMPLE: readonly Sample[] = [
  // One row where the needed count is the larger, one where the two are the same.
  { key: "ketamine", onSite: "yes", onSiteDaysAgo: 6, needed: true, neededDaysAgo: 1, unit: "vials", onSiteCount: 20, neededCount: 40 },
  { key: "bupivacaine_heavy", onSite: "yes", onSiteDaysAgo: 6, needed: true, neededDaysAgo: 1, unit: "ampoules", onSiteCount: 30, neededCount: 30 },
  // A note and no number, beside them.
  { key: "lidocaine", onSite: "yes", onSiteDaysAgo: 2, amountNote: "in the theatre cupboard" },
  { key: "propofol", onSite: "no", onSiteDaysAgo: 6 },
  { key: "ondansetron", onSite: "not_known" },
  { key: "atropine", onSite: "not_known" },
];

/** The rows and their history lines, as the seed inserts them. */
export function drugSheetSample(input: DrugSheetSampleInput): { rows: DrugSheetSampleRow[]; changes: DrugSheetSampleLine[] } {
  const daysAgo = (days: number) => new Date(input.now.getTime() - days * DAY_MS);
  const added = daysAgo(7);
  const rows: DrugSheetSampleRow[] = [];
  const changes: DrugSheetSampleLine[] = [];
  for (const sample of DRUG_SHEET_SAMPLE) {
    const drug = DRUG_LIST.find((d) => d.key === sample.key);
    if (!drug) throw new Error(`The drugs sheet sample names "${sample.key}", which is not in the built-in drug list.`);
    const rowId = input.id("mission_drug_sheet_rows", `amman:${sample.key}`);
    const onSiteAt = sample.onSiteDaysAgo === undefined ? null : daysAgo(sample.onSiteDaysAgo);
    const neededAt = sample.neededDaysAgo === undefined ? null : daysAgo(sample.neededDaysAgo);
    const last = [added, onSiteAt, neededAt].filter((d): d is Date => d !== null).sort((a, b) => b.getTime() - a.getTime())[0];
    rows.push({
      id: rowId,
      missionId: input.missionId,
      scopeKey: input.missionId,
      drugKey: drug.key,
      name: drug.name,
      strength: null,
      amountUnit: sample.unit ?? null,
      onSite: sample.onSite,
      amount: sample.onSiteCount ?? null,
      amountNote: sample.amountNote ?? null,
      onSiteByName: onSiteAt ? input.lead.name : null,
      onSiteAt,
      needed: sample.needed === true,
      neededAmount: sample.neededCount ?? null,
      neededByName: neededAt ? input.lead.name : null,
      neededAt,
      source: "team",
      updatedById: input.lead.id,
      updatedByName: input.lead.name,
      updatedAt: last,
      createdAt: added,
    });
    const line = (part: "on_site" | "needed" | "row", at: Date, before: Record<string, unknown> | null, after: Record<string, unknown>, what: string = part): DrugSheetSampleLine => ({
      id: input.id("mission_drug_sheet_changes", `amman:${sample.key}:${what}`),
      rowId,
      missionId: input.missionId,
      part,
      before,
      after,
      byId: input.lead.id,
      byName: input.lead.name,
      typedAt: at,
      at,
      via: "web",
      kept: true,
    });
    changes.push(line("row", added, null, { name: drug.name, strength: null, drugKey: drug.key, fromList: true }));
    // A number's line carries the unit it was typed in, as the server writes it.
    const unit = sample.unit ?? null;
    const counted = (n: number | undefined) => (n === undefined ? {} : { unit });
    if (unit && onSiteAt) {
      changes.push(line("row", onSiteAt, { amountUnit: null, note: null, byName: input.lead.name, at: added.toISOString() }, { amountUnit: unit, note: null }, "unit"));
    }
    if (onSiteAt) {
      changes.push(
        line(
          "on_site",
          onSiteAt,
          { onSite: "not_known", amount: null, amountNote: null, byName: null, at: null },
          { onSite: sample.onSite, amount: sample.onSiteCount ?? null, amountNote: sample.amountNote ?? null, ...counted(sample.onSiteCount) },
        ),
      );
    }
    if (neededAt) {
      changes.push(
        line("needed", neededAt, { needed: false, neededAmount: null, neededNote: null, byName: null, at: null }, { needed: true, neededAmount: sample.neededCount ?? null, neededNote: null, ...counted(sample.neededCount) }),
      );
    }
  }
  return { rows, changes };
}
