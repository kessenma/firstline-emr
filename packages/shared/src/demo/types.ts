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
}

export const DEMO_NOTICE =
  "Demo. Made-up patients. Resets every night. Don't enter real data.";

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

/**
 * Answer of POST /api/demo/intake: a fresh patient form for a visitor to try
 * (docs/features/demo-mode-contract.md, section 9).
 */
export interface DemoIntakeStart {
  success: true;
  /** The form's address on this server, e.g. "/telegram-patient/<token>". */
  formPath: string;
  /** The same address in full, for a client that opens it in a browser. */
  formUrl: string;
  /** The patient the form belongs to. It is on the dashboard already, without a name. */
  patientId: string;
}

/** A server is a demo only when its profile says so. A missing field means no. */
export function isDemoProfile(
  profile: { demo?: DemoInfo | null } | null | undefined,
): profile is { demo: DemoInfo } {
  return !!profile?.demo && Array.isArray(profile.demo.roles);
}
