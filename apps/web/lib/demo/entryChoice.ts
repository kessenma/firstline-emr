// apps/web/lib/demo/entryChoice.ts
//
// What a visitor may ask for when entering the demo, and how a request is read
// (docs/features/demo-mode-contract.md, section 2; docs/features/specialties-and-demo-entry,
// "The demo entry"). No database and no seed data here: lib/demo/session.ts does the entering.
//
// A request is one of three shapes, and anything else is refused:
//
//   role alone         `role` is "admin" or "doctor", or missing (the admin). What clients sent
//                      before the entry asked questions, with the meaning it had: a triage
//                      account with admin rights, a clinician without.
//   the choices        `role` is a kind this server offers (DEMO_KINDS), `adminRights` is true
//                      or false, and `specialty` is one of the kind's names when the kind has
//                      names and absent when it has none. With `setup` the names are the
//                      kind's for that answer (`forSetup`, a Medicine name for telehealth).
//   resume             `resume: true`: the account this visitor used last. The choices are not
//                      read.
//
// Any of the three may also carry `setup`, the answer to "Surgical missions or telehealth?"
// (org-modules D14; @firstline/shared/demo, setup.ts): it narrows only this visitor's own demo.
// Absent, the visitor keeps what they answered before (or today's demo).
//
// Every value is compared with the server's own lists. Nothing in a request is an account: no
// id, e-mail or free text chooses or changes one.

import { isDemoSetup, kindForSetup, kindOfferedAfter, type DemoRole, type DemoSetup } from "@firstline/shared/demo";
import { DEMO_ROLES, demoKind } from "./info";
import { type StoredAccountType } from "@firstline/shared/user";

export type DemoChoice =
  | { resume: true; setup?: DemoSetup }
  | {
      resume: false;
      /** "Surgical missions or telehealth?", when the entry asked it. */
      setup?: DemoSetup;
      /** Which seeded account the visitor's copy is made from, and how the copy is found again. */
      role: DemoRole;
      /** Whether the copy has admin rights after entering. */
      adminRights: boolean;
      /** The copy's account type after entering; null leaves it as it is. */
      accountType: StoredAccountType | null;
      /** The copy's one specialty after entering; null leaves its specialties as they are. */
      specialty: string | null;
    };

export const DEMO_ROLE_REFUSED = "That role is not offered in the demo";
export const DEMO_CHOICE_REFUSED = "That choice is not offered in the demo";
export const DEMO_BODY_NOT_JSON = "The request body is not valid JSON";
export const DEMO_BODY_REFUSED = "The request is not one the demo takes";

/** The fields of an entry request. A JSON body may carry these and `visitor`, nothing else. */
export const DEMO_CHOICE_FIELDS = ["role", "adminRights", "specialty", "resume", "setup"] as const;

/** The role asked for with `role` alone: missing means the default, anything not offered is null. */
export function parseDemoRole(value: unknown): DemoRole | null {
  if (value === undefined || value === null || value === "") return DEMO_ROLES[0];
  return typeof value === "string" && (DEMO_ROLES as readonly string[]).includes(value)
    ? (value as DemoRole)
    : null;
}

/** What `role` alone means: the admin entry has admin rights, every other has none. */
export function roleAloneChoice(role: DemoRole): DemoChoice {
  return { resume: false, role, adminRights: role === "admin", accountType: null, specialty: null };
}

export type DemoChoiceResult = { ok: true; choice: DemoChoice } | { ok: false; error: string };

/** Read the choice out of a request's fields (see the three shapes above). */
export function readDemoChoice(fields: {
  role?: unknown;
  adminRights?: unknown;
  specialty?: unknown;
  resume?: unknown;
  setup?: unknown;
}): DemoChoiceResult {
  const refused: DemoChoiceResult = { ok: false, error: DEMO_CHOICE_REFUSED };
  if (fields.setup !== undefined && !isDemoSetup(fields.setup)) return refused;
  const read = readChoiceWithoutSetup(fields, fields.setup as DemoSetup | undefined);
  if (!read.ok || fields.setup === undefined) return read;
  return { ok: true, choice: { ...read.choice, setup: fields.setup as DemoSetup } };
}

function readChoiceWithoutSetup(
  fields: {
    role?: unknown;
    adminRights?: unknown;
    specialty?: unknown;
    resume?: unknown;
  },
  setup: DemoSetup | undefined,
): DemoChoiceResult {
  const refused: DemoChoiceResult = { ok: false, error: DEMO_CHOICE_REFUSED };
  const { role, adminRights, specialty, resume } = fields;

  if (resume !== undefined && typeof resume !== "boolean") return refused;
  if (resume === true) return { ok: true, choice: { resume: true } };

  if (adminRights === undefined && specialty === undefined) {
    const alone = parseDemoRole(role);
    return alone ? { ok: true, choice: roleAloneChoice(alone) } : { ok: false, error: DEMO_ROLE_REFUSED };
  }

  if (typeof adminRights !== "boolean") return refused;
  const offered = demoKind(role);
  // A kind not offered after this answer (anesthesia after "Telehealth") is refused like one
  // the server does not have.
  if (!offered || !kindOfferedAfter(offered, setup)) return refused;
  // A telehealth answer offers the kind's telehealth names (a Medicine specialty) instead.
  const kind = kindForSetup(offered, setup);
  if (kind.specialties) {
    if (typeof specialty !== "string" || !kind.specialties.includes(specialty)) return refused;
  } else if (specialty !== undefined) {
    return refused;
  }
  return {
    ok: true,
    choice: {
      resume: false,
      role: kind.role,
      adminRights,
      accountType: kind.accountType,
      specialty: kind.specialties ? (specialty as string) : null,
    },
  };
}

/**
 * The same fields as a sign-in form sends them (the web's "demo" provider): every value is a
 * string. "true" and "false" are read as such and an empty value as absent; any other value
 * stays as it is and is then refused by readDemoChoice.
 */
export function choiceFieldsFromForm(form: unknown): Parameters<typeof readDemoChoice>[0] {
  const source = form && typeof form === "object" ? (form as Record<string, unknown>) : {};
  const text = (value: unknown) => (value === "" || value === null ? undefined : value);
  const flag = (value: unknown) => (value === "true" ? true : value === "false" ? false : text(value));
  return {
    role: text(source.role),
    adminRights: flag(source.adminRights),
    specialty: text(source.specialty),
    resume: flag(source.resume),
    setup: text(source.setup),
  };
}

/** No demo request needs more than this many bytes. */
export const DEMO_BODY_MAX_BYTES = 1024;

export type DemoBodyResult =
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; error: string };

/**
 * A demo request's JSON body: an object with no field outside `allowed`, or nothing at all.
 * Refused: text that is not JSON, anything that is not an object, a field that is not on the
 * list, and a body longer than DEMO_BODY_MAX_BYTES.
 */
export function readDemoBody(text: string, allowed: readonly string[]): DemoBodyResult {
  if (new TextEncoder().encode(text).length > DEMO_BODY_MAX_BYTES) {
    return { ok: false, error: DEMO_BODY_REFUSED };
  }
  if (text.trim() === "") return { ok: true, body: {} };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: DEMO_BODY_NOT_JSON };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: DEMO_BODY_REFUSED };
  }
  const body = parsed as Record<string, unknown>;
  if (Object.keys(body).some((key) => !allowed.includes(key))) {
    return { ok: false, error: DEMO_BODY_REFUSED };
  }
  return { ok: true, body };
}
