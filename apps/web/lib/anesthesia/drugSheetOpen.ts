// lib/anesthesia/drugSheetOpen.ts
// Opening a mission's drugs sheet page (app/anesthesia-drugs/[missionId]): what the server
// component needs before it draws anything.
//
// The page exists for whoever may read the sheet, as the sheet's one rule says (sheetAccess,
// lib/anesthesia/drugSheet.ts). For anyone else, for an address that names no mission, and
// while the anesthesia record is off, the answer is null and the page is the app's own
// not-found page: the same for a mission that is not there and for one the caller may not see.
//
// Nothing here says whether the caller may CHANGE the sheet. That is the sheet route's answer
// (`may`, GET /api/anesthesia/drug-sheet), asked by the page when it loads.
import { isUuid } from "@firstline/shared/anesthesia";
import { db } from "@/db";
import { ANESTHESIA_RECORD_MODULE, isModuleEnabled } from "@/lib/modules";
import { sheetAccess } from "./drugSheet";
import type { Caller } from "./leadStanding";

export interface OpenedDrugSheetPage {
  mission: {
    /** Null for an organization that keeps no missions. */
    id: string | null;
    name: string;
  };
}

export async function openDrugSheetPage(param: string, session: Caller): Promise<OpenedDrugSheetPage | null> {
  if (!(await isModuleEnabled(ANESTHESIA_RECORD_MODULE))) return null;
  const missionId = param === "org" ? null : isUuid(param) ? param.toLowerCase() : undefined;
  if (missionId === undefined) return null;
  const access = await sheetAccess(db, missionId, session);
  if (!access) return null;
  return { mission: { id: access.scope.missionId, name: access.scope.missionName } };
}
