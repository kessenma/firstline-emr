// Docs: https://docs.firstline.care/clinicians/anesthesia/drugs-on-a-mission/
// lib/anesthesia/missionAskedFor.ts
// "Asked for" on a mission (docs/features/anesthesia/drugs-on-a-mission/README.md, D4; phase
// DR1): the medicines named in the requests for unavailable medicines (`med_orders`) of the
// patients on this mission, with how many requests name each.
//
// A name is counted as typed: trimmed, and compared without regard to capitals. Nothing is
// matched to a vocabulary, so two spellings are two lines. A request that names a medicine twice
// counts once for it. The dosage, the quantity, the patient and the prescriber stay where they
// are: only the name and a count leave this file. The lines are in the order of their names.
//
// `med_orders` has no mission of its own; the patient has one. A demo visitor reads the patients
// of their own space only (demoSpaceFilter).
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { medOrders, patients } from "@/db/schema";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import type { AskedForLine } from "./missionDrugsShape";

/** A request, as far as the count reads it. */
export interface AskedForSource {
  medications: ReadonlyArray<{ medication?: unknown } | null> | null;
}

/** The count itself, apart from the database. The first spelling met is the one shown. */
export function countAskedFor(orders: readonly AskedForSource[]): AskedForLine[] {
  const lines = new Map<string, AskedForLine>();
  for (const order of orders) {
    const named = new Set<string>();
    for (const item of Array.isArray(order.medications) ? order.medications : []) {
      const name = typeof item?.medication === "string" ? item.medication.trim() : "";
      if (name === "") continue;
      const key = name.toLowerCase();
      if (named.has(key)) continue;
      named.add(key);
      const line = lines.get(key);
      if (line) line.requests += 1;
      else lines.set(key, { name, requests: 1 });
    }
  }
  return [...lines.values()].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

export async function askedForOnMission(missionId: string, session: { demoSpace?: string | null }): Promise<AskedForLine[]> {
  const orders = await db
    .select({ medications: medOrders.medications })
    .from(medOrders)
    .innerJoin(patients, eq(patients.id, medOrders.patientId))
    .where(and(eq(patients.missionId, missionId), demoSpaceFilter(patients.demoSpace, session)))
    .orderBy(asc(medOrders.orderDate), asc(medOrders.id));
  return countAskedFor(orders);
}
