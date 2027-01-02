// lib/anesthesia/missionDrugsShape.ts
// What GET /api/anesthesia/mission-drugs answers (docs/features/anesthesia/drugs-on-a-mission,
// phase DR1). Types and the address only, no imports: the route, the two reads and the page share
// this file.
//
// Nothing in the answer names a patient, a case or a person. Every amount is text, exactly as
// the database holds the number: nothing is rounded and no unit is converted.

export const MISSION_DRUGS_PATH = "/api/anesthesia/mission-drugs";

/** One drug in one unit: what the doses that are not struck add up to. */
export interface UsedLine {
  /** The drug as shown on the doses: a list name or the name as typed. */
  drug: string;
  /** Key in the drug list when the doses came from there; null for a typed name. */
  drugKey: string | null;
  /** The unit as typed. Two units of one drug are two lines. */
  unit: string;
  /** The doses of this drug in this unit, added. Never added across units. */
  sum: string;
  /** How many cases hold such a dose. */
  cases: number;
}

/** One drip's total, as a person filled it in on the drip's stop. Never added to anything. */
export interface DripTotalLine {
  drug: string;
  drugKey: string | null;
  total: string;
  unit: string;
}

/** One medicine name as typed, and how many requests for unavailable medicines name it. */
export interface AskedForLine {
  name: string;
  requests: number;
}

export interface MissionDrugsResponse {
  used: UsedLine[];
  dripTotals: DripTotalLine[];
  askedFor: AskedForLine[];
}
