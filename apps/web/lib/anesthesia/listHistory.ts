// lib/anesthesia/listHistory.ts
// The History of the organization's drug list and case templates, for whoever may change them
// (docs/features/anesthesia/round-2/contract.md, "anesthesia_list_changes"; plan D22, D23).
//
// Who gets it is decided by the rule the two lists' POST routes ask (listRights.ts
// listWriteDecision): an admin always; a person who leads a mission's anesthesia today only
// while the organization's switch is on; nobody else. So the answer's `mayChange` and a POST
// cannot disagree, and a caller who may change neither list is answered as if there were
// nothing here.
//
// The table has no demo space: the two lists cannot be saved on a demo, so it holds the seed's
// lines only, the same for every visitor. A line carries the name stored with it and no other
// fact about a person.
import { desc, eq } from "drizzle-orm";
import {
  LEAD_EDITABLE_LISTS,
  LIST_CHANGES_MAX,
  type AnesthesiaListChangeRow,
  type LeadEditableList,
  type ListChangeByAs,
  type ListChangesResponse,
} from "@firstline/shared/anesthesia";
import { db } from "@/db";
import { anesthesiaListChanges, type AnesthesiaListChangeDb } from "@/db/schema";
import type { Caller } from "./leadStanding";
import { leadsEditListsSwitch, listWriteDecision } from "./listRights";

function rowOf(row: AnesthesiaListChangeDb): AnesthesiaListChangeRow {
  return {
    id: row.id,
    list: row.list,
    rowKey: row.rowKey,
    change: row.change,
    before: row.before ?? null,
    after: row.after ?? null,
    byId: row.byId,
    byName: row.byName,
    byAs: row.byAs,
    missionId: row.missionId,
    at: row.at.toISOString(),
  };
}

/**
 * The newest lines of one list, or of both, with what the caller may change. Null for a caller
 * who may change neither list.
 */
export async function listChangesFor(session: Caller, list: LeadEditableList | null): Promise<ListChangesResponse | null> {
  const mayChange: LeadEditableList[] = [];
  let as: ListChangeByAs | null = null;
  for (const one of LEAD_EDITABLE_LISTS) {
    const decision = await listWriteDecision(one, session);
    if (!decision.allowed) continue;
    mayChange.push(one);
    as = decision.as;
  }
  if (as === null) return null;

  const rows = await db
    .select()
    .from(anesthesiaListChanges)
    .where(list ? eq(anesthesiaListChanges.list, list) : undefined)
    .orderBy(desc(anesthesiaListChanges.at), desc(anesthesiaListChanges.id))
    .limit(LIST_CHANGES_MAX);

  return {
    changes: rows.map(rowOf),
    about: { as, mayChange, leadsMayChange: await leadsEditListsSwitch() },
  };
}
