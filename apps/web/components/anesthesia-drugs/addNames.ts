// apps/web/components/anesthesia-drugs/addNames.ts
//
// "Add names" on a mission's drugs sheet (phase DR4; the plan's D5): what the person ticked,
// and the saves that put those names on the sheet as needed. Pure: no state, no request.
//
// A tick is the person's. Nothing here ticks a name by itself, and no save built here carries
// a number: a ticked name goes onto the sheet as "needed" with its needed number empty, and a
// number a person typed on that row earlier is sent back exactly as it stands.
// Every save is the sheet's own (PUT /api/anesthesia/drug-sheet), one row at a time, so the
// server's one rule for who keeps the sheet answers each of them.
import { offerKey, rowOfOffer, type DrugNameOffer, type DrugSheetRowView } from "@firstline/shared/anesthesia";
import type { SheetSaveBody } from "./drugSheetApi";

/** The names a person ticked, by name and strength: the same name in two lists is one tick. */
export type Ticked = ReadonlyMap<string, DrugNameOffer>;

/** The ticks after the person ticked or unticked one name. A name from the drug list keeps its key. */
export function tickedAfter(ticked: Ticked, offer: DrugNameOffer, on: boolean): Ticked {
  const next = new Map(ticked);
  const key = offerKey(offer);
  if (!on) next.delete(key);
  else next.set(key, offer.drugKey === null ? (next.get(key) ?? offer) : offer);
  return next;
}

/**
 * The save that puts one ticked name on the sheet as needed, or null when the sheet already
 * says so. A name the sheet holds gets its Needed tick; a new name becomes a new row with the
 * tick. The needed number is never filled in, and the on-site part is not sent at all.
 */
export function tickedNameSave(offer: DrugNameOffer, rows: readonly DrugSheetRowView[], typedAt: string): SheetSaveBody | null {
  const row = rowOfOffer(rows, offer);
  if (!row) {
    return {
      rowId: null,
      add: { drugKey: offer.drugKey, name: offer.name, strength: offer.strength },
      needed: { needed: true, neededAmount: null, neededNote: null, typedAt, seen: null },
    };
  }
  if (row.needed) return null;
  return {
    rowId: row.id,
    add: null,
    // The row's own needed number and note go back as they stand; a row that is not needed has no number.
    needed: {
      needed: true,
      neededAmount: row.neededAmount,
      neededNote: row.neededNote,
      unit: row.amountUnit,
      typedAt,
      seen: { needed: row.needed, neededAmount: row.neededAmount, neededNote: row.neededNote },
    },
  };
}
