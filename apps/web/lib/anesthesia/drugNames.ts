// lib/anesthesia/drugNames.ts
// Names to tick for a mission's drugs sheet (docs/features/anesthesia/drugs-on-a-mission, D5;
// phase DR4): three lists of names, each with where it came from.
//
//   list       the organization's drug list in use, one line per drug and strength: its active
//              rows, else the built-in list. A drug switched off is left out.
//   templates  the templates in use, each with its drug buttons as names of that list. The
//              person picks the templates they expect to use; a template holds no dose.
//   earlier    drugs the records of earlier, completed missions name, with the number of those
//              missions. It reads part 1's one "used" function (missionUse.ts) mission by
//              mission and keeps the NAMES: no sum, no unit and no case count leaves this file.
//
// A read for the people who keep the sheet, and for nobody else: only they can put a name on
// it, and the third list carries names as typed in the records of missions the caller may not
// be on. It asks the sheet's one rule (`sheetAccess`, drugSheet.ts): a caller that rule answers
// null for gets "not found", like a mission that does not exist; a caller who may read the
// sheet and does not hold its move `keep` gets "not allowed", as the sheet's own save says to
// such a person. It stores nothing and ticks nothing: a name goes onto the sheet only through
// the sheet's own save.
//
// One server is one organization, so "earlier missions" are this server's completed missions.
// A demo visitor reads the records of their own space only (usedOnMission filters on it).
// The answer names no patient, no case and no person. Names come in the order of their names,
// never of a number.
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import {
  DRUG_LIST,
  DRUG_SHEET_LIMITS,
  EARLIER_MISSIONS_LIMIT,
  TEMPLATES,
  type DrugNameOffer,
  type DrugNamesResponse,
  type EarlierName,
  type TemplateNames,
} from "@firstline/shared/anesthesia";
import { db } from "@/db";
import { caseTemplates, drugList, missions } from "@/db/schema";
import { sheetAccess } from "./drugSheet";
import type { Caller } from "./leadStanding";
import { usedOnMission } from "./missionUse";

const byName = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" }) || (a < b ? -1 : a > b ? 1 : 0);

interface ListedDrug {
  key: string;
  name: string;
  strengths: (string | null)[];
}

/** The drug list in use, as "Start from the drug list" reads it: the organization's active rows, else the built-in list. */
async function listInUse(): Promise<ListedDrug[]> {
  const own = await db.select().from(drugList).orderBy(asc(drugList.position), asc(drugList.name));
  if (own.length === 0) return DRUG_LIST.map((d) => ({ key: d.key, name: d.name, strengths: [null] }));
  return own
    .filter((d) => d.active)
    .map((d) => {
      // A strength is text as typed, cut to what a row of the sheet holds, exactly as "Start from the drug list" writes it. Never parsed.
      const strengths = (d.strengths ?? []).map((s) => String(s).trim().slice(0, DRUG_SHEET_LIMITS.strength) || null);
      return { key: d.key, name: d.name, strengths: strengths.length > 0 ? [...new Set(strengths)] : [null] };
    });
}

const offersOf = (drug: ListedDrug): DrugNameOffer[] => drug.strengths.map((strength) => ({ drugKey: drug.key, name: drug.name, strength }));

/** The templates in use: the organization's active rows, else the built-in starters. Their buttons are keys of the drug list. */
async function templatesInUse(): Promise<{ key: string; name: string; drugButtons: readonly string[] }[]> {
  const own = await db.select().from(caseTemplates).orderBy(asc(caseTemplates.position), asc(caseTemplates.name));
  if (own.length === 0) return TEMPLATES.map((t) => ({ key: t.key, name: t.name, drugButtons: t.drugButtons }));
  return own.filter((t) => t.active).map((t) => ({ key: t.key, name: t.name, drugButtons: t.drugButtons ?? [] }));
}

/**
 * The names the records of completed missions hold, and in how many of those missions each is
 * named. The mission the sheet belongs to is left out: it is not an earlier one.
 */
async function earlierNames(missionId: string | null, session: Caller, listed: Map<string, ListedDrug>): Promise<DrugNamesResponse["earlier"]> {
  const completed = await db
    .select({ id: missions.id })
    .from(missions)
    .where(and(eq(missions.status, "completed"), missionId ? ne(missions.id, missionId) : undefined))
    .orderBy(sql`${missions.endDate} desc nulls last`, desc(missions.createdAt))
    .limit(EARLIER_MISSIONS_LIMIT + 1);
  const read = completed.slice(0, EARLIER_MISSIONS_LIMIT);
  const found = new Map<string, EarlierName>();
  for (const mission of read) {
    const here = new Set<string>();
    for (const line of await usedOnMission(mission.id, session)) {
      // A dose picked from the list is its key; a typed one is its name as typed (two spellings are two names).
      const id = line.drugKey ? `key:${line.drugKey}` : `typed:${line.drug}`;
      // One drug in two units is two lines of "used" and one name here.
      if (here.has(id)) continue;
      here.add(id);
      const known = found.get(id);
      if (known) known.missions += 1;
      else found.set(id, { drugKey: line.drugKey, name: (line.drugKey ? listed.get(line.drugKey)?.name : undefined) ?? line.drug, strength: null, missions: 1 });
    }
  }
  return {
    missions: read.length,
    capped: completed.length > EARLIER_MISSIONS_LIMIT,
    names: [...found.values()].sort((a, b) => byName(a.name, b.name) || byName(a.drugKey ?? "", b.drugKey ?? "")),
  };
}

export type DrugNamesRead = { ok: true; names: DrugNamesResponse } | { ok: false; why: "not_found" | "not_allowed" };

/**
 * The three lists, for a caller who keeps the mission's sheet. Anyone the sheet's rule does not
 * answer is "not found"; someone who reads the sheet and does not keep it is "not allowed".
 */
export async function readDrugNames(missionId: string | null, session: Caller): Promise<DrugNamesRead> {
  const access = await sheetAccess(db, missionId, session);
  if (!access) return { ok: false, why: "not_found" };
  if (!access.may.includes("keep")) return { ok: false, why: "not_allowed" };
  const list = await listInUse();
  const listed = new Map(list.map((d) => [d.key, d]));
  const templates: TemplateNames[] = (await templatesInUse()).map((t) => ({
    key: t.key,
    name: t.name,
    // A button whose drug is not in the list in use (switched off, or a key the list never had) names nothing here.
    drugs: [...new Set(t.drugButtons)].flatMap((key) => {
      const drug = listed.get(key);
      return drug ? offersOf(drug) : [];
    }),
  }));
  return { ok: true, names: { list: list.flatMap(offersOf), templates, earlier: await earlierNames(access.scope.missionId, session, listed) } };
}
