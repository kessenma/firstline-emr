// apps/web/lib/demo/info.ts
//
// What a demo server tells its clients about itself: the `demo` field of the
// public organization profile (docs/features/demo-mode-contract.md, section 1).
// Both clients learn "this is a demo" from that field and nowhere else.
//
// Kept apart from lib/demo/session.ts so that reading the profile, which
// every page does, doesn't load the seed data.

import {
  DEMO_NOTICE,
  DEMO_SETUPS,
  type DemoEntryInfo,
  type DemoInfo,
  type DemoRole,
  type DemoSetup,
} from "@firstline/shared/demo";
import { DoctorSpecialties } from "@firstline/shared/constants";
import { accountTypeWord } from "@firstline/shared/patient";
import { isDemo } from "./config";
import { setupOfScope, type SetupScope } from "./visitorSetup";
import { type StoredAccountType, CLINICIAN, TRIAGE } from "@firstline/shared/user";
import { BUILTIN_SPECIALTY_FIELDS } from "@/lib/specialties/builtin";

/**
 * Roles a visitor may enter as with `role` alone, as clients did before the entry asked
 * questions. The first is the default. A request of that form names one of these words and
 * nothing else about the account it gets (lib/demo/session.ts maps each to one seeded account).
 */
export const DEMO_ROLES: readonly DemoRole[] = ["admin", "doctor"];

/**
 * A kind of account the entry offers (docs/features/specialties-and-demo-entry, D14): the word
 * a request sends, the account type the visitor's copy gets, and for a clinician the field and
 * the specialties to pick one from.
 */
export interface DemoKind {
  role: DemoRole;
  accountType: StoredAccountType;
  field?: string;
  specialties?: readonly string[];
  beta?: boolean;
  /** Its field and names instead, for an answer to "Surgical missions or telehealth?". */
  forSetup?: Partial<Record<DemoSetup, { field: string; specialties: readonly string[] }>>;
  /** The answers to "Surgical missions or telehealth?" after which this kind is not offered. */
  notFor?: readonly DemoSetup[];
}

/**
 * What a clinician who answered "Telehealth" picks from (org-modules D14): the built-in Medicine
 * field and its names, as the Telehealth preset has it in use. The seeded clinician is the same
 * account either way; only the one specialty the visitor's copy gets differs.
 */
const TELEHEALTH_CLINICIAN_FIELD = BUILTIN_SPECIALTY_FIELDS.find((f) => f.key === "medicine")!;

/**
 * The anesthesia field (plan D5: a field with one specialty of its own name). Its kind takes no
 * specialty: the visitor's copy holds Anesthesia because its seeded account does
 * (DEMO_ANESTHESIA_KEY in ./seed), as the plan's entry shows it (D14, "What the server offers").
 */
const ANESTHESIA_FIELD = BUILTIN_SPECIALTY_FIELDS.find((f) => f.key === "anesthesia")!;

/**
 * The kinds this server offers. This list, with DEMO_ROLES, is the whole choice: a request
 * names one of these words, admin rights yes or no, and for orthopedics one of the names here.
 * A kind joins the list together with its seeded account (lib/demo/visitors.ts): anesthesia
 * with the seeded anesthesia clinician; mental health is not here yet. A visitor who answered
 * "Telehealth" picks a clinician's specialty from `forSetup.telehealth` instead (@firstline/
 * shared/demo, entrySetup.ts), and is not offered anesthesia (`notFor`: it needs surgery).
 */
export const DEMO_KINDS: readonly DemoKind[] = [
  { role: "triage", accountType: TRIAGE },
  {
    role: "doctor",
    accountType: CLINICIAN,
    field: "Orthopedics",
    // Today's list of specialties. It comes from the specialty catalogue once that exists.
    specialties: DoctorSpecialties,
    forSetup: {
      telehealth: {
        field: TELEHEALTH_CLINICIAN_FIELD.name,
        specialties: TELEHEALTH_CLINICIAN_FIELD.specialties.map((s) => s.name),
      },
    },
  },
  {
    role: "anesthesia",
    accountType: CLINICIAN,
    field: ANESTHESIA_FIELD.name,
    beta: ANESTHESIA_FIELD.beta,
    notFor: ["telehealth"],
  },
];

/** The kind a role word names, or null when this server does not offer it. */
export function demoKind(role: unknown): DemoKind | null {
  return DEMO_KINDS.find((kind) => kind.role === role) ?? null;
}

const DOCS = "https://docs.firstline.care";

/** Where each kind's guide is, and the guide to what admin rights add. */
export const DEMO_GUIDES: DemoEntryInfo["guides"] = {
  triage: `${DOCS}/clinicians/triage/`,
  doctor: `${DOCS}/clinicians/doctor/`,
  anesthesia: `${DOCS}/clinicians/anesthesia/`,
  admin: `${DOCS}/admin/`,
};

/** `entry` of the `demo` field: what a client may ask a visitor before entering. */
export function demoEntryInfo(): DemoEntryInfo {
  return {
    kinds: DEMO_KINDS.map((kind) => ({
      role: kind.role,
      label: accountTypeWord(kind.accountType),
      ...(kind.field ? { field: kind.field } : {}),
      ...(kind.specialties ? { specialties: [...kind.specialties] } : {}),
      ...(kind.beta ? { beta: true } : {}),
      ...(kind.forSetup
        ? {
            forSetup: Object.fromEntries(
              Object.entries(kind.forSetup).map(([setup, v]) => [setup, { field: v.field, specialties: [...v.specialties] }]),
            ),
          }
        : {}),
      ...(kind.notFor ? { notFor: [...kind.notFor] } : {}),
    })),
    guides: { ...DEMO_GUIDES },
  };
}

/**
 * The `demo` field, or null when this server is not a demo. With a visitor's session (`viewer`
 * has a space) it also says what they answered to "Surgical missions or telehealth?"
 * (`setup`, null while not asked; org-modules D14).
 */
export async function demoInfo(viewer?: SetupScope | null): Promise<DemoInfo | null> {
  if (!(await isDemo())) return null;
  return {
    roles: [...DEMO_ROLES],
    notice: DEMO_NOTICE,
    // No `entryNote` any more: the notice says the same, and the entry shows it already.
    // Builds that read one show nothing without it.
    entry: demoEntryInfo(),
    setups: [...DEMO_SETUPS],
    ...(viewer?.demoSpace ? { setup: await setupOfScope(viewer).catch(() => null) } : {}),
  };
}

/**
 * `{ demo }` on a demo and `{}` everywhere else, to spread into the public
 * profile: the field is absent, not null, on an organization's server, so
 * its answer is the same as before the demo existed.
 */
export async function demoProfileField(viewer?: SetupScope | null): Promise<{ demo?: DemoInfo }> {
  const demo = await demoInfo(viewer);
  return demo ? { demo } : {};
}
