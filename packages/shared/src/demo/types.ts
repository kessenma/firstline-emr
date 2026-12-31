// packages/shared/src/demo/types.ts
//
// What the server, the web app and the phone app agree on for the demo.
// The rules are in docs/features/demo-mode-contract.md.

import type { DemoSetup } from './setup';

/**
 * The word a visitor's demo account is made for. Each is one seeded account that is copied.
 * `admin` and `doctor` are what clients sent before the entry asked questions, and still mean
 * what they meant: a triage account with admin rights, a clinician without.
 * `triage`, `doctor`, `anesthesia` and `mental` are the kinds of account the entry offers
 * (docs/features/specialties-and-demo-entry, D14). A server lists the kinds it has in
 * `DemoInfo.entry`; a word it does not list is refused.
 */
export type DemoRole = "admin" | "doctor" | "triage" | "anesthesia" | "mental";

/** Every role word, for reading one out of a visitor's e-mail. Not what a server offers. */
const DEMO_ROLE_WORDS: readonly DemoRole[] = ["admin", "doctor", "triage", "anesthesia", "mental"];

/** One kind of account the entry offers. The server words it; clients show it as is. */
export interface DemoEntryKind {
  /** The word to send as `role`. */
  role: DemoRole;
  /** The account type as people read it: "Triage" or "Clinician". */
  label: string;
  /** The field of a clinician: "Orthopedics", "Anesthesia", "Mental health". */
  field?: string;
  /** When present, `specialty` must be one of these names; when absent, none may be sent. */
  specialties?: string[];
  /** No practitioner of the field has reviewed it yet. */
  beta?: boolean;
  /**
   * What the kind offers instead for an answer to "Surgical missions or telehealth?" (org-modules
   * D14; setup.ts): a telehealth clinician picks a Medicine specialty, not an orthopedic one.
   * Read with `kindForSetup` (entrySetup.ts). Clients from before it read `field` and
   * `specialties` only, and the server takes those for a request without that answer.
   */
  forSetup?: Partial<Record<DemoSetup, DemoEntryKindForSetup>>;
  /**
   * The answers to "Surgical missions or telehealth?" after which the kind is not offered: the
   * anesthesia clinician after "Telehealth" (the anesthesia record needs surgery). Read with
   * `kindOfferedAfter` (entrySetup.ts); the server refuses such a choice. Absent: every answer.
   */
  notFor?: DemoSetup[];
}

/** A kind's field and names for one answer to "Surgical missions or telehealth?". */
export interface DemoEntryKindForSetup {
  field?: string;
  specialties?: string[];
}

/** What a demo's entry may ask: the kinds of account, and where each kind's guide is. */
export interface DemoEntryInfo {
  kinds: DemoEntryKind[];
  /** Guide addresses by role word, plus `admin` for the guide to admin rights. */
  guides: Partial<Record<DemoRole, string>>;
}

/** What `POST /api/demo/visitor` answers about the caller's own demo account. */
export type DemoVisitorAnswer =
  | { known: false }
  | {
      known: true;
      /** The account type as people read it. */
      label: string;
      field: string | null;
      specialty: string | null;
      adminRights: boolean;
      /** When the account was last used (ISO 8601). */
      lastUsed: string;
    };

/** Sent in the public organization profile when the server is a demo. */
export interface DemoInfo {
  /** Roles a visitor may enter as with `role` alone, as clients did before `entry`. */
  roles: DemoRole[];
  /**
   * The choices the entry offers. A client draws its questions from this and nothing else.
   * Older servers don't send it: offer `roles` then.
   */
  entry?: DemoEntryInfo;
  /**
   * One line for the banner, also shown on the demo's entry. The server words it; clients show
   * it as is. (Servers from before 23 Dec 2026 also sent `entryNote`, a second line for the
   * entry saying the same; clients show nothing when it is absent.)
   */
  notice: string;
  /**
   * The signed-in visitor's answer to "Surgical missions or telehealth?" (setup.ts), in the
   * profile a visitor's own session reads; null while not asked. Absent for anyone else (signed
   * out, the reviewer, every organization's server). Telehealth means the profile's `modules`,
   * `specialtyFields` and the patient status set are narrowed for this visitor only.
   */
  setup?: DemoSetup | null;
  /**
   * The patient ids this visitor's lists leave out (setupPatients.ts): their space's copies of
   * the seeded (surgical) patients, while `setup` is telehealth. Only in the profile a visitor's
   * own session reads from GET /api/org/profile, for the phone's synced lists (the web filters
   * on the server). Absent otherwise. A chart opened by its id still opens.
   */
  leftOutPatients?: string[];
  /**
   * The mission ids this visitor's lists leave out (setupMissions.ts): the seeded surgical
   * missions, while `setup` is telehealth. Only in the profile a visitor's own session reads,
   * for the phone's synced lists (the web filters on the server). Absent otherwise.
   */
  leftOutMissions?: string[];
  /** The answers the entry may send as `setup` (servers from 31 Dec 2026 on). */
  setups?: readonly DemoSetup[];
}

/**
 * The banner line. Each visitor has their own copy of the made-up patients, kept while it is used
 * and cleared after a day without use (docs/features/demo-per-visitor.md).
 */
export const DEMO_NOTICE = "Made-up patients. Yours alone, cleared after a day without use.";

/** The accessible name of the banner's close button (web and phone). */
export const DEMO_BANNER_CLOSE_LABEL = "Close the demo banner";

/**
 * The small mark in the header while the banner is closed (web and phone), so a screen still
 * says it is a demo: its word, its accessible name, and what tapping it does (shows the banner
 * again).
 */
export const DEMO_MARK_TEXT = {
  word: "Demo",
  label: "Demo account",
  hint: "Shows the demo banner again",
} as const;

/**
 * The e-mail domain of a visitor's own demo account. Never a real address. Clients use it to
 * leave other visitors' accounts out of staff lists and care teams.
 */
export const DEMO_VISITOR_EMAIL_DOMAIN = "visitor.demo.firstline.local";

/** True for the account of a demo visitor (any visitor, the viewer included). */
export function isDemoVisitorEmail(email: string | null | undefined): boolean {
  return typeof email === "string" && email.toLowerCase().endsWith(`@${DEMO_VISITOR_EMAIL_DOMAIN}`);
}

/**
 * The seeded account each role's visitor copies are made from (lib/demo/seed.ts on the server;
 * a web test keeps the two in step). A visitor is that person in the demo's story, so lists
 * shown to them leave the original out instead of showing the name twice.
 */
export const DEMO_TEMPLATE_EMAILS: Readonly<Partial<Record<DemoRole, string>>> = {
  admin: "amira@demo.firstline.local",
  doctor: "sara@demo.firstline.local",
  triage: "amira@demo.firstline.local",
  anesthesia: "rana@demo.firstline.local",
};

/** The role a visitor's own account was made for (its e-mail starts with it), or null. */
export function demoVisitorRole(email: string | null | undefined): DemoRole | null {
  if (!isDemoVisitorEmail(email)) return null;
  const role = email!.toLowerCase().split("-")[0];
  return DEMO_ROLE_WORDS.find((word) => word === role) ?? null;
}

/**
 * Which visitor a visitor's own account belongs to: the part of its made-up address that the
 * visitor's admin and doctor accounts share (`<role>-<16 hex>@visitor...`), or null for any other
 * account. Not the visitor's random id (that stays with the browser or phone): a new visitor,
 * after "Leave the demo" or once an unused copy is cleared, gets a new one. Clients key small
 * per-visitor choices on it, such as a closed banner.
 */
export function demoVisitorMark(email: string | null | undefined): string | null {
  if (!isDemoVisitorEmail(email)) return null;
  const match = /^[a-z]+-([0-9a-f]{16})@/.exec(email!.toLowerCase());
  return match ? match[1]! : null;
}

/**
 * Should a list shown to `viewerId` leave this person out? Yes for another visitor's own demo
 * account; the viewer's own account and every seeded or real account stay.
 */
export function isOtherDemoVisitor(
  person: { id?: string | null; userId?: string | null; email?: string | null },
  viewerId: string | null | undefined,
): boolean {
  if (!isDemoVisitorEmail(person.email)) return false;
  const id = person.userId ?? person.id ?? null;
  return !viewerId || id !== viewerId;
}

export const DEMO_BLOCKED_CODE = "demo_blocked";
export const DEMO_BLOCKED_MESSAGE = "Not available in the demo";

/** Body of the 403 a demo server answers for an action it doesn't allow. */
export interface DemoBlockedBody {
  error: string;
  demo: true;
  code: typeof DEMO_BLOCKED_CODE;
}

export function demoBlockedBody(): DemoBlockedBody {
  return { error: DEMO_BLOCKED_MESSAGE, demo: true, code: DEMO_BLOCKED_CODE };
}

/** True for the demo's "not allowed" answer. Never sign out or clear data on it. */
export function isDemoBlocked(status: number, body: unknown): body is DemoBlockedBody {
  if (status !== 403 || !body || typeof body !== "object") return false;
  const b = body as Record<string, unknown>;
  return b.demo === true && b.code === DEMO_BLOCKED_CODE;
}

/** A server is a demo only when its profile says so. A missing field means no. */
export function isDemoProfile(
  profile: { demo?: DemoInfo | null } | null | undefined,
): profile is { demo: DemoInfo } {
  return !!profile?.demo && Array.isArray(profile.demo.roles);
}

/**
 * Everything a list shown to a demo visitor leaves out: other visitors' own accounts, and the
 * seeded account the viewer's own was copied from (the viewer is that person here). On an
 * organization's server nobody is a visitor, so nothing is left out.
 */
export function hiddenFromDemoViewer(
  person: { id?: string | null; userId?: string | null; email?: string | null },
  viewer: { id?: string | null; email?: string | null } | null | undefined,
): boolean {
  if (isOtherDemoVisitor(person, viewer?.id)) return true;
  const role = demoVisitorRole(viewer?.email);
  const template = role ? DEMO_TEMPLATE_EMAILS[role] : undefined;
  return !!template && person.email?.toLowerCase() === template;
}
