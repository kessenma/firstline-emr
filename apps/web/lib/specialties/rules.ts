// apps/web/lib/specialties/rules.ts
//
// Which list of specialties a person or a patient may be given: the rules of
// lib/specialties/assign.ts without a database (its header says what they are and why).
// `heldNow` is what they hold; `ask` says what the catalogue knows about a bounded list.
// Here so that the stand-in for route tests on a fake database runs the same rules
// (__fixtures__/assignOnAFakeDatabase.ts).
import { MAX_DOCTOR_SPECIALTIES } from "@firstline/shared/user";
import {
  SPECIALTY_INPUT_MAX_LENGTH,
  SPECIALTY_INPUT_MAX_NAMES,
  SPECIALTY_INPUT_REFUSED,
} from "./inputCap";

/** `code` of a refusal, for a client that wants to tell it from another 400. */
export const SPECIALTY_REFUSAL_CODES = {
  notAList: "SPECIALTY_LIST_REFUSED",
  notOnTheList: "SPECIALTY_NOT_ON_THE_LIST",
  tooMany: "TOO_MANY_SPECIALTIES",
} as const;
export type SpecialtyRefusalCode = (typeof SPECIALTY_REFUSAL_CODES)[keyof typeof SPECIALTY_REFUSAL_CODES];

export const SPECIALTIES_MUST_BE_A_LIST = "Specialties must be a list";
export const TOO_MANY_SPECIALTIES = `Choose at most ${MAX_DOCTOR_SPECIALTIES} specialties`;

/** The sentence a person reads when a name is refused. */
export function notOnTheListMessage(names: readonly string[]): string {
  const quoted = names.map((name) => `"${name}"`).join(", ");
  return `${quoted} ${names.length === 1 ? "is" : "are"} not on this organization's list of specialties`;
}

export interface SpecialtyRefusal {
  ok: false;
  /** For the person: the route answers it as its `error` (or `message`). */
  message: string;
  code: SpecialtyRefusalCode;
}
/** A person's list as it will be stored. */
export type PersonSpecialtyCheck = { ok: true; value: string[] } | SpecialtyRefusal;
/** A patient's list as it will be stored; null is "no list". */
export type PatientSpecialtyCheck = { ok: true; value: string[] | null } | SpecialtyRefusal;

const refuse = (message: string, code: SpecialtyRefusalCode): SpecialtyRefusal => ({ ok: false, message, code });

/** What the catalogue says about one name of a list. */
export interface Looked {
  /** The name as sent (outer spaces off). */
  sent: string;
  /** The catalogue's spelling; null when the catalogue has no such specialty. */
  name: string | null;
  held: boolean;
  offered: boolean;
}

/** Names compared loosely, only to tell which of the names sent are held already. */
const loosely = (name: string) => name.trim().toLowerCase();

/**
 * May this list be given? `heldNow` is what the person or patient holds, `ask` says what the
 * catalogue knows about a bounded list of distinct names.
 */
export async function decideSpecialties(
  kind: "person" | "patient",
  sent: unknown,
  heldNow: readonly string[],
  ask: (names: string[]) => Promise<Looked[]>,
): Promise<{ ok: true; value: string[] } | SpecialtyRefusal> {
  if (!Array.isArray(sent) || !sent.every((name) => typeof name === "string")) {
    return kind === "person"
      ? refuse(SPECIALTIES_MUST_BE_A_LIST, SPECIALTY_REFUSAL_CODES.notAList)
      : refuse(SPECIALTY_INPUT_REFUSED, SPECIALTY_REFUSAL_CODES.notAList);
  }
  const heldLoosely = new Set(heldNow.map(loosely));
  const distinct = Array.from(new Set(sent as string[]));
  const fresh = distinct.filter((name) => !heldLoosely.has(loosely(name)));
  if (fresh.length > SPECIALTY_INPUT_MAX_NAMES || fresh.some((name) => name.length > SPECIALTY_INPUT_MAX_LENGTH)) {
    return refuse(SPECIALTY_INPUT_REFUSED, SPECIALTY_REFUSAL_CODES.notAList);
  }
  // A held name sent again counts once however it is spelled, so the list asked about is never
  // longer than what is held plus the ceiling, and no name longer than a held one or the ceiling.
  const longestHeld = heldNow.reduce((longest, name) => Math.max(longest, name.length), 0);
  if (
    distinct.length > heldNow.length + SPECIALTY_INPUT_MAX_NAMES ||
    distinct.some((name) => name.length > Math.max(SPECIALTY_INPUT_MAX_LENGTH, longestHeld))
  ) {
    return refuse(SPECIALTY_INPUT_REFUSED, SPECIALTY_REFUSAL_CODES.notAList);
  }

  const looked = distinct.length === 0 ? [] : await ask(distinct);
  const refused = looked.filter((row) => row.name === null || !(row.held || row.offered));
  if (refused.length > 0) {
    return refuse(notOnTheListMessage(refused.map((row) => row.sent)), SPECIALTY_REFUSAL_CODES.notOnTheList);
  }
  if (kind === "person" && looked.length > MAX_DOCTOR_SPECIALTIES && looked.some((row) => !row.held)) {
    return refuse(TOO_MANY_SPECIALTIES, SPECIALTY_REFUSAL_CODES.tooMany);
  }
  return { ok: true, value: looked.map((row) => row.name as string) };
}
