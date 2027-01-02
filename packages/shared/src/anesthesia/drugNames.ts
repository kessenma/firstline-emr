// packages/shared/src/anesthesia/drugNames.ts
// Names to tick for a mission's drugs sheet (docs/features/anesthesia/drugs-on-a-mission, D5;
// phase DR4). "Needed" is a tick a person gives. The page offers names to tick from three
// places and never a quantity: the organization's drug list, the drug buttons of templates
// the person picks, and drugs the records of earlier, completed missions name.
//
// Pure: the shape of the route's answer and how an offered name meets the rows of a sheet.
// Nothing here ticks a name, proposes a number or reads an amount: an offer is a name, a
// strength as typed, and where it came from. The one number in the answer counts MISSIONS.
import type { DrugSheetRow } from './drugSheet';

/** The route. A read, for the people who keep the mission's sheet (the move `keep`). */
export const DRUG_NAMES_PATH = '/api/anesthesia/drug-names';

/** A name the page offers: a drug of the list (with its key) or a name as typed. Never an amount. */
export interface DrugNameOffer {
  /** Key in the drug list; null for a name that is only typed text in the records. */
  drugKey: string | null;
  name: string;
  /** As typed in the drug list. Never parsed. Null where the source names no strength. */
  strength: string | null;
}

/** A template and its drug buttons, as names of the drug list in use. A template holds no dose. */
export interface TemplateNames {
  key: string;
  name: string;
  drugs: DrugNameOffer[];
}

/** A drug the records of earlier missions name, and in how many of those missions. */
export interface EarlierName extends DrugNameOffer {
  /** How many completed missions' records name it. A count of missions: never an amount of a drug. */
  missions: number;
}

export interface DrugNamesResponse {
  /** The organization's drug list in use, one line per drug and strength. A drug switched off is left out. */
  list: DrugNameOffer[];
  /** The templates in use. The person picks which ones they expect to use here. */
  templates: TemplateNames[];
  earlier: {
    /** How many completed missions were read. */
    missions: number;
    /** There are more completed missions than were read. */
    capped: boolean;
    /** By name. No amounts, no units, no cases. */
    names: EarlierName[];
  };
}

/** How many completed missions the third list reads at most (the newest first). */
export const EARLIER_MISSIONS_LIMIT = 50;

type Named = Pick<DrugNameOffer, 'name' | 'strength'>;

/** One name and strength is one row of a sheet: what the table holds unique. */
export function offerKey(offer: Named): string {
  return JSON.stringify([offer.name, offer.strength ?? null]);
}

/** The row of the sheet an offered name is already on, if it is. */
export function rowOfOffer<R extends Pick<DrugSheetRow, 'name' | 'strength'>>(rows: readonly R[], offer: Named): R | null {
  const key = offerKey(offer);
  return rows.find((row) => offerKey(row) === key) ?? null;
}

/** What ticking an offered name would do, as the sheet stands. */
export type OfferState = 'new' | 'on_sheet' | 'needed';

export function offerState(rows: readonly Pick<DrugSheetRow, 'name' | 'strength' | 'needed'>[], offer: Named): OfferState {
  const row = rowOfOffer(rows, offer);
  if (!row) return 'new';
  return row.needed ? 'needed' : 'on_sheet';
}
