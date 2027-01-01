// apps/web/components/start-here/startHere.ts
//
// "Start here" on the web (docs/features/specialties-and-demo-entry, "Start here", D19 and
// phase B6): what it says by kind of account, which kind an account gets, and where each step
// leads. No React and no browser here: StartHereView.tsx draws from this file, and the tests
// read it. The phone's is apps/mobile/src/components/start-here/startHereContent.ts; the steps
// are the same words.
//
// What a step may say: where a thing is in this app. `text` is the plan's exact words (a test
// reads them out of the plan). `where` and the links' words are this file's: one plain line
// about the app, never about care. Nothing of the emergency manual is written here beyond the
// plan's one sentence about where it is (its licence allows no derivative).
//
// Where a step leads:
// - a page of the app the account may open (the Admin Dashboard only with admin rights);
// - on a demo, a made-up patient's chart, picked from the list the account already sees. On an
//   organization's server no step points at a particular patient: this page charts nothing
//   and opens nothing by itself.

import { ANESTHESIA_BETA_NOTE } from "@firstline/shared/beta-features";
import { hasSpecialtyOverlap, isCareTeamMember } from "@firstline/shared/care-team";
import { DoctorSpecialties } from "@firstline/shared/constants";
import { demoVisitorRole, isDemoVisitorEmail } from "@firstline/shared/demo";
import { IN_CARE_STATUS, NEW_STATUS, accountTypeWord, isTelehealthSet, type StatusSet } from "@firstline/shared/patient";
import { CLINICIAN, TRIAGE, isClinician, isTriage } from "@firstline/shared/user";

// ─── The words around the steps ─────────────────────────────────────────────────────────────

/** The card's and the Profile section's title, as on the phone. */
export const START_HERE_LABEL = "Start here";

/** Said once above the steps of every kind, as on the phone. */
export const START_HERE_INTRO = "Where things are in this app. Reading this page charts nothing.";

export const START_HERE_TEXT = {
  /** Above the one step that admin rights add. */
  withAdminRights: "With admin rights",
  /** The card's last line: closing it loses nothing. */
  alsoInProfile: "This list is also in Profile, under Start here.",
  /** The card's close button, for a screen reader. */
  close: "Close Start here",
  /** Under "Start here" in Profile, before it is opened. */
  profileLine: "Where things are in this app, and a link to the guide.",
  show: "Show",
  hide: "Hide",
  /** While the demo's patient list is read, for the steps that open a made-up patient. */
  findingPatients: "Finding a made-up patient for the steps…",
  noPatientInSpecialty: "No patient is in your specialty right now.",
  noPatientOutside: "Every patient here is in your specialty or on your care team.",
  /** Under the guide's link. */
  guideNote: "Opens docs.firstline.care in a new tab.",
} as const;

// ─── Kinds ──────────────────────────────────────────────────────────────────────────────────

/**
 * The kinds of account that have their own steps (the rows of the plan's table). The step that
 * admin rights add is not a kind: it is added to any.
 */
export type StartHereKind = "triage" | "clinician" | "anesthesia" | "anesthesia_demo" | "mental";

/** The fields a clinician's specialties belong to (the built-in specialty fields). */
export type StartHereField = "orthopedics" | "anesthesia" | "mental_health" | "medicine";

/**
 * The built-in specialty names by field (apps/web/lib/specialties/builtin.ts, which a browser
 * cannot load; a test holds the two together). The catalogue takes this over once clients read
 * it (phase T2, `fieldOf`).
 */
export const FIELD_SPECIALTIES: Readonly<Record<StartHereField, readonly string[]>> = {
  orthopedics: DoctorSpecialties,
  anesthesia: ["Anesthesia"],
  mental_health: ["Mental health", "Psychiatry", "Psychotherapy"],
  // Medicine has no row of its own: its clinicians get the clinician row (org-modules D7).
  medicine: [
    "Family medicine",
    "Internal medicine",
    "Pediatrics",
    "Obstetrics and gynecology",
    "Dermatology",
    "Rheumatology",
    "Endocrinology and diabetes",
    "Cardiology",
  ],
};

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The field of an account: the field of the first specialty it holds that belongs to one
 * (the plan: "A person holds two fields: the first decides"). Null when none does.
 */
export function fieldOfSpecialties(specialties: readonly string[] | null | undefined): StartHereField | null {
  for (const held of specialties ?? []) {
    if (typeof held !== "string") continue;
    for (const field of Object.keys(FIELD_SPECIALTIES) as StartHereField[]) {
      if (FIELD_SPECIALTIES[field].some((name) => sameName(name, held))) return field;
    }
  }
  return null;
}

/** The field of a demo kind that has no specialty names to pick from. */
const MADE_AS: Readonly<Record<string, StartHereField>> = { anesthesia: "anesthesia", mental: "mental_health" };

/** What decides the kind, beside the account: the server it is on. */
export interface StartHereServer {
  /**
   * On a demo: the role words its entry lists (`demo.entry.kinds`). Null on an organization's
   * server. A demo lists a kind only when its seeded account and patients exist, so this is
   * what keeps a demo-only row away until its made-up cases are there.
   */
  demoRoles: readonly string[] | null;
  /** The organization has the anesthesia record switched on. */
  anesthesiaOn: boolean;
  /**
   * The status set the organization's patients follow (org-modules D5). Telehealth: the triage
   * steps name New and the priority-first gate (D6). Missing: the surgical set.
   */
  statusSet?: StatusSet;
}

/**
 * Which steps an account gets, or null for an account type this app does not know.
 *
 * - Triage: the triage row.
 * - A clinician of the anesthesia field: on an organization's server the anesthesia row while
 *   the record is switched on; on a demo the demo's anesthesia row once the demo lists that
 *   kind (its steps name seeded cases).
 * - A clinician of the mental-health field on a demo that lists that kind: the mental-health
 *   row (its steps name the demo's made-up patient).
 * - Every other clinician: the clinician row.
 *
 * The field is the one a specialty of the account belongs to. A demo visitor's account that
 * holds none reads by the kind it was made as, as "Welcome back" and the Profile box read it.
 */
export function startHereKind(
  account: { accountType?: string | null; specialties?: readonly string[] | null; email?: string | null } | null | undefined,
  server: StartHereServer,
): StartHereKind | null {
  if (!account?.accountType) return null;
  if (isTriage(account.accountType)) return "triage";
  if (!isClinician(account.accountType)) return null;
  const onDemo = server.demoRoles !== null;
  const field = fieldOfSpecialties(account.specialties) ?? (onDemo ? MADE_AS[demoVisitorRole(account.email) ?? ""] ?? null : null);
  if (field === "anesthesia") {
    if (onDemo) return server.demoRoles!.includes("anesthesia") ? "anesthesia_demo" : "clinician";
    return server.anesthesiaOn ? "anesthesia" : "clinician";
  }
  if (field === "mental_health" && onDemo && server.demoRoles!.includes("mental")) return "mental";
  return "clinician";
}

// ─── The steps ──────────────────────────────────────────────────────────────────────────────

export const DASHBOARD_PATH = "/patient-dashboard";
export const CREATE_PATIENT_PATH = "/create-patient";
export const ADMIN_PATH = "/admin";

export type StartHereLink =
  /** A page of the app. `adminOnly`: drawn only for an account with admin rights. */
  | { type: "page"; href: string; label: string; adminOnly?: boolean }
  /**
   * A made-up patient's chart, on a demo: one in the account's specialty, or one outside it
   * that the account is not on the care team of. `elsewhere` is the page an organization's
   * server links instead, when the step has one.
   */
  | { type: "chart"; of: "in_specialty" | "outside_specialty"; label: string; elsewhere?: { href: string; label: string } };

export interface StartHereStep {
  key: string;
  /** The step, in the plan's exact words. */
  text: string;
  /** Where the thing is in the app. With two: without admin rights, and with them. */
  where?: string | { plain: string; admin: string };
  link?: StartHereLink;
  /** A step about made-up data: left out on an organization's server. */
  demoOnly?: boolean;
}

export interface StartHereContent {
  kind: StartHereKind;
  /** What the steps are about, shown above them. */
  title: string;
  /** The Beta sentence of the feature or field, or null for a kind that is not Beta. */
  beta: string | null;
  steps: readonly StartHereStep[];
  /** A sentence under the steps, in the plan's words. */
  note?: string;
  guide: StartHereGuide;
}

/** A guide on docs.firstline.care. `url` null: the page is not written yet, no link is drawn. */
export interface StartHereGuide {
  label: string;
  url: string | null;
  /** The demo's own address for this guide (`demo.entry.guides`), when it lists one. */
  demoKey?: "triage" | "doctor" | "admin";
}

const DOCS = "https://docs.firstline.care";

/**
 * The plan's sentence for step 5 of the anesthesia rows on the web: where the emergency manual
 * is. The phone opens it; the web has no copy of it and says only this.
 */
export const EMERGENCY_MANUAL_ON_THE_WEB =
  "The emergency manual is in the phone app: a patient's chart, the Info tab, Emergency manual.";

const OPEN_DASHBOARD = "Open the Patient Dashboard";
const OPEN_ADMIN = "Open the Admin Dashboard";
const ANESTHESIA_TITLE = "Anesthesia record";
const ANESTHESIA_GUIDE: StartHereGuide = { label: "Guide: Anesthesia record", url: `${DOCS}/clinicians/anesthesia/` };

const CONTENT: Record<StartHereKind, StartHereContent> = {
  triage: {
    kind: "triage",
    title: accountTypeWord(TRIAGE),
    beta: null,
    steps: [
      {
        key: "find-not-cleared",
        text: "Open the Patient Dashboard and find a patient who is Not Cleared.",
        where: 'A new patient has the status "Pre-Op / Not Cleared".',
        link: { type: "page", href: DASHBOARD_PATH, label: OPEN_DASHBOARD },
      },
      {
        key: "specialty-and-priority",
        text: "Give a patient a specialty and a priority.",
        where: "On the patient's row of the Patient Dashboard: Status and Priority first, then Specialty.",
      },
      {
        key: "register",
        text: "Register a new made-up patient.",
        link: { type: "page", href: CREATE_PATIENT_PATH, label: "Open Create Patient" },
        demoOnly: true,
      },
    ],
    guide: { label: "Guide: Triage", url: `${DOCS}/clinicians/triage/`, demoKey: "triage" },
  },
  clinician: {
    kind: "clinician",
    title: accountTypeWord(CLINICIAN),
    beta: null,
    steps: [
      {
        key: "open-in-specialty",
        text: "Open a patient in your specialty.",
        where: "The Patient Dashboard lists every patient. Specialty is under Clinical Filters.",
        link: {
          type: "chart",
          of: "in_specialty",
          label: "Open a chart in your specialty",
          elsewhere: { href: DASHBOARD_PATH, label: OPEN_DASHBOARD },
        },
      },
      {
        key: "write-a-note",
        text: "Write a note.",
        where: "In the chart: Notes.",
        link: { type: "chart", of: "in_specialty", label: "Open the same chart" },
      },
      {
        key: "open-outside-specialty",
        text: "Open a chart outside your specialty: join the care team, or look for 24 hours with a reason (without admin rights).",
        where: {
          plain: "The chart asks before it opens. Joining and looking are both recorded.",
          admin: "With admin rights every chart opens at once.",
        },
        link: { type: "chart", of: "outside_specialty", label: "Open a chart outside your specialty" },
      },
    ],
    guide: { label: "Guide: Clinicians", url: `${DOCS}/clinicians/doctor/`, demoKey: "doctor" },
  },
  // A clinician of the anesthesia field on an organization's server, while the record is on.
  anesthesia: {
    kind: "anesthesia",
    title: ANESTHESIA_TITLE,
    beta: ANESTHESIA_BETA_NOTE,
    steps: [
      {
        key: "chart-bar",
        text: "Open a patient's chart and find the Anesthesia record bar.",
        where: "The bar is in the phone app. On the web the record is the chart's Anesthesia section.",
        link: { type: "page", href: DASHBOARD_PATH, label: OPEN_DASHBOARD },
      },
      {
        key: "assessment",
        text: "Write the assessment before anesthesia.",
        where: "In the chart's Anesthesia section: New assessment.",
      },
      {
        key: "start-a-case",
        text: "Start a case.",
        where: "In the phone app: Start a case is on the Anesthesia record bar.",
      },
      {
        key: "limit-table",
        text: "The local anesthetic check is off until an admin picks a limit table.",
        where: "An admin picks it in the Admin Dashboard, under Beta Features.",
        link: { type: "page", href: ADMIN_PATH, label: OPEN_ADMIN, adminOnly: true },
      },
      { key: "emergency-manual", text: "Emergency manual.", where: EMERGENCY_MANUAL_ON_THE_WEB },
    ],
    guide: ANESTHESIA_GUIDE,
  },
  // The same field on a demo. Its steps name made-up cases that a later phase seeds (B4): the
  // row is not shown before the demo lists the kind (startHereKind), and the links to those
  // cases come with the seed.
  anesthesia_demo: {
    kind: "anesthesia_demo",
    title: ANESTHESIA_TITLE,
    beta: ANESTHESIA_BETA_NOTE,
    steps: [
      { key: "signed-sample", text: "Open the signed sample case and read the page." },
      { key: "running-case", text: "Open the case that is running and add a reading." },
      // A request for anesthesia took the place of the "Anesthesia wanted" tag (the anesthesia
      // record's second round, Phase 9, which seeds one open request on the demo).
      {
        key: "asked-for-anesthesia",
        text: 'Open the Theatre list and find "Asked for, no case yet".',
        where: "On the web: My cases, then Theatre list.",
      },
      {
        key: "limit-table",
        text: "Pick a limit table (Admin, with admin rights), then type a made-up local anesthetic dose to see the check.",
        link: { type: "page", href: ADMIN_PATH, label: OPEN_ADMIN, adminOnly: true },
      },
      { key: "emergency-manual", text: "Emergency manual.", where: EMERGENCY_MANUAL_ON_THE_WEB },
    ],
    guide: ANESTHESIA_GUIDE,
  },
  // The mental-health field on a demo that lists it (phase B5 seeds its made-up patient).
  mental: {
    kind: "mental",
    title: "Mental health",
    beta: "Beta: no practitioner of this field has reviewed it yet.",
    steps: [
      {
        key: "open-patient",
        text: "Open the made-up patient.",
        link: { type: "chart", of: "in_specialty", label: "Open the chart" },
      },
      { key: "read", text: "Read the notes and the visit." },
      { key: "write-a-note", text: "Write a note.", where: "In the chart: Notes." },
      { key: "message", text: "Send the patient a message." },
    ],
    note: "Firstline has no mental-health forms yet. This shows what exists today. Statuses are still the surgical ones.",
    // No such page on docs.firstline.care yet: the line is drawn the day there is one.
    guide: { label: "Guide: Mental health (beta)", url: null },
  },
};

/**
 * The triage steps where patients follow the telehealth set (org-modules D5, D6): a new patient
 * is New, and triage gives the priority before the specialty, which moves the patient to In
 * care. The plan's table was written for the surgical set (the CONTENT row above, which a test
 * reads word for word); these are the same steps for the other set.
 */
export const TELEHEALTH_TRIAGE_STEPS: readonly StartHereStep[] = [
  {
    key: "find-new",
    text: `Open the Patient Dashboard and find a patient who is ${NEW_STATUS}.`,
    where: `A new patient has the status "${NEW_STATUS}".`,
    link: { type: "page", href: DASHBOARD_PATH, label: OPEN_DASHBOARD },
  },
  {
    key: "specialty-and-priority",
    text: "Give a patient a specialty and a priority.",
    where: `On the patient's row of the Patient Dashboard: Priority first, then Specialty. The status then moves to ${IN_CARE_STATUS}.`,
  },
  CONTENT.triage.steps[2],
];

/** The steps of a kind on this server: the triage steps follow the status set. */
function stepsOf(kind: StartHereKind, server: Pick<StartHereServer, "statusSet">): readonly StartHereStep[] {
  if (kind === "triage" && server.statusSet && isTelehealthSet(server.statusSet)) return TELEHEALTH_TRIAGE_STEPS;
  return CONTENT[kind].steps;
}

/** What admin rights add to any kind. */
export const ADMIN_STEP: StartHereStep = {
  key: "admin-users",
  text: "Open the Admin dashboard and look at the list of users.",
  where: "The list is under Existing Clinicians & Triage.",
  link: { type: "page", href: ADMIN_PATH, label: OPEN_ADMIN, adminOnly: true },
};
export const ADMIN_GUIDE: StartHereGuide = { label: "Guide: Admin", url: `${DOCS}/admin/`, demoKey: "admin" };

/** Has this type of account a "Start here" at all (whatever its steps are on this server)? */
export const hasStartHere = (accountType: string | null | undefined): boolean =>
  !!accountType && (isTriage(accountType) || isClinician(accountType));

export function startHereContent(kind: StartHereKind): StartHereContent {
  return CONTENT[kind];
}

export const START_HERE_KINDS: readonly StartHereKind[] = Object.keys(CONTENT) as StartHereKind[];

// ─── What a reader gets ─────────────────────────────────────────────────────────────────────

/** A row of the patient list, as far as a step needs it. */
export interface StartHerePatient {
  id: string;
  specialties?: readonly string[] | null;
  careTeam?: unknown;
}

export interface StartHereViewer {
  accountType?: string | null;
  specialties?: readonly string[] | null;
  isAdmin: boolean;
  userId?: string | null;
  email?: string | null;
}

export interface ShownLink {
  href: string;
  label: string;
}

export interface ShownStep {
  key: string;
  text: string;
  where: string | null;
  /** Null: the step has no link for this reader, here. */
  link: ShownLink | null;
  /** Said in place of a link that has nowhere to lead. */
  missing: string | null;
}

export interface ShownGuide {
  label: string;
  url: string;
}

export interface ShownStartHere {
  kind: StartHereKind;
  title: string;
  beta: string | null;
  steps: ShownStep[];
  note: string | null;
  guide: ShownGuide | null;
  /** The step admin rights add, for an account that has them; else null. */
  admin: { step: ShownStep; guide: ShownGuide | null } | null;
  /** True while the demo's patient list is still being read and a step waits for it. */
  waiting: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The address of a patient's chart, or null for anything that is not a patient's id. */
export function chartPath(id: unknown): string | null {
  return typeof id === "string" && UUID.test(id) ? `/patient/${id}` : null;
}

/**
 * The made-up patient a step opens, out of the list the account sees: the first in its
 * specialty, or the first outside it whose care team it is not on. Null when there is none.
 */
export function pickPatient(
  of: "in_specialty" | "outside_specialty",
  viewer: StartHereViewer,
  patients: readonly StartHerePatient[],
): StartHerePatient | null {
  for (const patient of patients) {
    if (!chartPath(patient?.id)) continue;
    const specialties = Array.isArray(patient.specialties) ? (patient.specialties as string[]) : [];
    const inSpecialty = hasSpecialtyOverlap(specialties, viewer.specialties as string[] | undefined);
    if (of === "in_specialty" && inSpecialty) return patient;
    if (
      of === "outside_specialty" &&
      !inSpecialty &&
      !isCareTeamMember(patient.careTeam as never, viewer.userId ?? undefined, viewer.email ?? undefined)
    ) {
      return patient;
    }
  }
  return null;
}

/** The guide's address: the demo's own when it lists one on docs.firstline.care, else the built-in. */
export function guideFor(guide: StartHereGuide, demoGuides: Readonly<Record<string, unknown>> | null | undefined): ShownGuide | null {
  const fromDemo = guide.demoKey ? demoGuides?.[guide.demoKey] : null;
  const url = typeof fromDemo === "string" && fromDemo.startsWith(`${DOCS}/`) ? fromDemo : guide.url;
  return url ? { label: guide.label, url } : null;
}

function shownStep(
  step: StartHereStep,
  viewer: StartHereViewer,
  onDemo: boolean,
  patients: readonly StartHerePatient[] | null,
): ShownStep & { waits: boolean } {
  const where = typeof step.where === "object" ? (viewer.isAdmin ? step.where.admin : step.where.plain) : (step.where ?? null);
  const out = { key: step.key, text: step.text, where, link: null as ShownLink | null, missing: null as string | null, waits: false };
  const link = step.link;
  if (!link) return out;
  if (link.type === "page") {
    if (!link.adminOnly || viewer.isAdmin) out.link = { href: link.href, label: link.label };
    return out;
  }
  if (!onDemo) {
    // An organization's server: no particular patient is pointed at.
    if (link.elsewhere) out.link = { ...link.elsewhere };
    return out;
  }
  if (patients === null) {
    out.waits = true;
    return out;
  }
  const patient = pickPatient(link.of, viewer, patients);
  const href = chartPath(patient?.id);
  if (href) out.link = { href, label: link.label };
  else out.missing = link.of === "in_specialty" ? START_HERE_TEXT.noPatientInSpecialty : START_HERE_TEXT.noPatientOutside;
  return out;
}

/**
 * Everything "Start here" shows one account, or null when it has none.
 * `patients`: on a demo the list the account sees, or null while it is read (or could not be).
 */
export function shownStartHere(
  viewer: StartHereViewer | null | undefined,
  server: StartHereServer & { demoGuides?: Readonly<Record<string, unknown>> | null },
  patients: readonly StartHerePatient[] | null,
): ShownStartHere | null {
  if (!viewer) return null;
  const kind = startHereKind(viewer, server);
  if (!kind) return null;
  const onDemo = server.demoRoles !== null;
  const content = CONTENT[kind];
  const steps = stepsOf(kind, server)
    .filter((step) => onDemo || !step.demoOnly)
    .map((step) => shownStep(step, viewer, onDemo, patients));
  const admin = viewer.isAdmin
    ? { step: strip(shownStep(ADMIN_STEP, viewer, onDemo, patients)), guide: guideFor(ADMIN_GUIDE, server.demoGuides) }
    : null;
  return {
    kind,
    title: content.title,
    beta: content.beta,
    steps: steps.map(strip),
    note: content.note ?? null,
    guide: guideFor(content.guide, server.demoGuides),
    admin,
    waiting: steps.some((step) => step.waits),
  };
}

function strip(step: ShownStep & { waits: boolean }): ShownStep {
  return { key: step.key, text: step.text, where: step.where, link: step.link, missing: step.missing };
}

/** Does any step of this account open a made-up patient (so the demo's list must be read)? */
export function needsPatients(viewer: StartHereViewer | null | undefined, server: StartHereServer): boolean {
  if (!viewer || server.demoRoles === null) return false;
  const kind = startHereKind(viewer, server);
  return !!kind && CONTENT[kind].steps.some((step) => step.link?.type === "chart");
}

// ─── The card after entering the demo ───────────────────────────────────────────────────────

/**
 * Where a browser keeps whether the card is wanted: its own localStorage, one word. "show"
 * after an entry that asked for it (S3 "Yes", or the fast path's tick box), "closed" once the
 * card was closed. Nothing about it is sent to the server, and nothing in it finds an account.
 */
export const START_HERE_CARD_KEY = "fl_demo_start_here";

type CardStorage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;

/** After entering: the visitor's answer decides. Never throws (private windows refuse). */
export function rememberCardAnswer(storage: CardStorage | null | undefined, wanted: boolean): void {
  if (!storage) return;
  try {
    if (wanted) storage.setItem(START_HERE_CARD_KEY, "show");
    else storage.removeItem(START_HERE_CARD_KEY);
  } catch {
    // Nothing to keep it in: no card. Start here is in Profile all the same.
  }
}

/** The card was closed: it does not come back by itself. */
export function rememberCardClosed(storage: CardStorage | null | undefined): void {
  if (!storage) return;
  try {
    storage.setItem(START_HERE_CARD_KEY, "closed");
  } catch {
    // The same.
  }
}

/**
 * Is the card shown on the first page? Only on a demo, only to a visitor's own account, and
 * only when this browser's last entry asked for it and the card was not closed since.
 */
export function showsCard(onDemo: boolean, email: string | null | undefined, storage: Pick<CardStorage, "getItem"> | null | undefined): boolean {
  if (!onDemo || !isDemoVisitorEmail(email) || !storage) return false;
  try {
    return storage.getItem(START_HERE_CARD_KEY) === "show";
  } catch {
    return false;
  }
}

/** The address of "Start here" in Profile; the section opens itself when the page is asked for it. */
export const START_HERE_ANCHOR = "start-here";
export const START_HERE_PROFILE_PATH = `/my-profile#${START_HERE_ANCHOR}`;
