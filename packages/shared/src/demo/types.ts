// packages/shared/src/demo/types.ts
//
// What the server, the web app and the phone app agree on for the demo.
// The rules are in docs/features/demo-mode-contract.md.

/** A seeded person a visitor may enter the demo as. */
export type DemoRole = "admin" | "doctor" | "triage";

/** Sent in the public organization profile when the server is a demo. */
export interface DemoInfo {
  /** Roles a visitor may enter as. */
  roles: DemoRole[];
  /** One line for the banner. The server words it; clients show it as is. */
  notice: string;
  /**
   * One line for the demo's entry (web card, phone sign-in panel and confirm card): what a
   * visitor gets and when it is cleared. Worded by the server; clients show it as is. Older
   * servers don't send it: show nothing then.
   */
  entryNote?: string;
}

export const DEMO_NOTICE =
  "Demo. Made-up patients. Resets every night. Don't enter real data.";

/**
 * What entering gives a visitor today: an account of their own, patients shared with other
 * visitors (docs/features/demo-per-visitor.md).
 */
export const DEMO_ENTRY_NOTE =
  "Your demo account is yours alone and is cleared after a day without use. " +
  "The patients are shared with other visitors and reset every night.";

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
