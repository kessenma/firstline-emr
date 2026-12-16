// packages/shared/src/2fa/resetPolicy.ts
// Who may reset someone's two-factor sign-in: an organization setting (admin
// Organization Profile, organization_profile.two_factor_reset_policy; D12 in
// docs/features/two-factor-recovery-plan.md).
//
// - any_admin (default): one administrator resets another person's account.
// - two_admins: one administrator confirms who the person is and asks; another
//   administrator approves (or declines). The reset happens on approval, and
//   the administrator who asked, or the one who approved, then makes the
//   temporary code within a day.
// - off: nobody resets it in the app. Backup codes still work; the server
//   operator can run `pnpm 2fa:reset <email>`.
//
// Password resets don't follow this setting. The server applies the rules
// (apps/web/lib/twoFactorResetPolicy.ts); both clients show the same words.

export const TWO_FACTOR_RESET_POLICIES = ["any_admin", "two_admins", "off"] as const;
export type TwoFactorResetPolicy = (typeof TWO_FACTOR_RESET_POLICIES)[number];
export const DEFAULT_TWO_FACTOR_RESET_POLICY: TwoFactorResetPolicy = "any_admin";

/** Admin wording for each choice. */
export const TWO_FACTOR_RESET_POLICY_LABELS: Record<TwoFactorResetPolicy, string> = {
  any_admin: "Any administrator",
  two_admins: "Two administrators: one asks, another approves",
  off: "Nobody in the app (the server operator still can)",
};

export function isTwoFactorResetPolicy(value: unknown): value is TwoFactorResetPolicy {
  return (
    typeof value === "string" && (TWO_FACTOR_RESET_POLICIES as readonly string[]).includes(value)
  );
}

/** The setting as stored, or the default for a missing or unknown value. */
export function twoFactorResetPolicyOrDefault(value: unknown): TwoFactorResetPolicy {
  return isTwoFactorResetPolicy(value) ? value : DEFAULT_TWO_FACTOR_RESET_POLICY;
}

/** How long a request waits for a second administrator, and how long the code can be made after. */
export const TWO_FACTOR_RESET_REQUEST_HOURS = 24;

export const TWO_FACTOR_RESETS_OFF = "Two-factor resets are turned off for this organization.";
export const TWO_FACTOR_RESET_NEEDS_SECOND_ADMIN =
  "This organization needs a second administrator to approve each two-factor reset.";

// ---- Requests (two_admins) ------------------------------------------------

export type TwoFactorResetRequestStatus = "pending" | "approved" | "declined" | "expired" | "used";

/** The fields of a request row the rules below need. */
export interface TwoFactorResetRequestFacts {
  status: TwoFactorResetRequestStatus;
  userId: string;
  requestedBy: string | null;
  approvedBy: string | null;
  /** Pending: when the request lapses. Approved: when the code must be made by. */
  expiresAt: Date;
}

/** The status as of `now`: an open request past its time reads "expired". */
export function effectiveRequestStatus(
  row: Pick<TwoFactorResetRequestFacts, "status" | "expiresAt">,
  now: Date = new Date(),
): TwoFactorResetRequestStatus {
  if ((row.status === "pending" || row.status === "approved") && now >= row.expiresAt) {
    return "expired";
  }
  return row.status;
}

/** Waiting for a second administrator, or approved and the code not made yet. */
export function isOpenRequest(
  row: Pick<TwoFactorResetRequestFacts, "status" | "expiresAt">,
  now: Date = new Date(),
): boolean {
  const status = effectiveRequestStatus(row, now);
  return status === "pending" || status === "approved";
}

/** Another administrator than the one who asked, and not the person. */
export function canDecideRequest(
  row: TwoFactorResetRequestFacts,
  viewerId: string,
  now: Date = new Date(),
): boolean {
  return (
    effectiveRequestStatus(row, now) === "pending" &&
    viewerId !== row.requestedBy &&
    viewerId !== row.userId
  );
}

/** The administrator who asked or the one who approved, once approved. */
export function canMakeResetCode(
  row: TwoFactorResetRequestFacts,
  viewerId: string,
  now: Date = new Date(),
): boolean {
  return (
    effectiveRequestStatus(row, now) === "approved" &&
    viewerId !== row.userId &&
    (viewerId === row.requestedBy || viewerId === row.approvedBy)
  );
}

export interface TwoFactorResetPerson {
  id: string;
  name: string;
}

/** A request as the admin section shows it. */
export interface TwoFactorResetRequestView {
  id: string;
  status: TwoFactorResetRequestStatus;
  requestedBy: TwoFactorResetPerson | null;
  /** Who approved or declined it. */
  decidedBy: TwoFactorResetPerson | null;
  createdAt: string;
  decidedAt: string | null;
  /** Pending: when it lapses. Approved: when the code must be made by. */
  expiresAt: string;
  /** The administrator reading it may approve or decline. */
  canDecide: boolean;
  /** The administrator reading it may make the temporary code. */
  canMakeCode: boolean;
}

/**
 * Added to GET /api/admin/GET/two-factor (AdminTwoFactorSummary). Absent from
 * servers older than the setting, which behave like "any_admin".
 */
export interface AdminTwoFactorPolicySummary {
  policy?: TwoFactorResetPolicy;
  /** The person's latest request from the last day (open, declined or expired), if any. */
  request?: TwoFactorResetRequestView | null;
}

/** GET /api/admin/GET/two-factor-reset-requests: open requests, for the waiting list. */
export interface TwoFactorResetRequestListItem extends TwoFactorResetRequestView {
  user: { id: string; name: string; email: string };
}

export interface TwoFactorResetRequestList {
  policy: TwoFactorResetPolicy;
  requests: TwoFactorResetRequestListItem[];
}

/** POST /api/admin/POST/two-factor-reset-requests/code, body `{ requestId }` */
export interface TwoFactorResetCodeResult {
  /** Shown once, formatted ("ABCDE-FGHJK"). */
  code: string;
  expiresAt: string;
}

/** One line about a request for the person's card. `formatTime` turns an ISO time into local text. */
export function requestStatusLine(
  request: TwoFactorResetRequestView,
  formatTime: (iso: string) => string,
): string {
  const asker = request.requestedBy?.name ?? "An administrator";
  const decider = request.decidedBy?.name ?? "another administrator";
  switch (request.status) {
    case "pending":
      return request.canDecide
        ? `${asker} asked to reset this person's two-factor sign-in. Approve only if you agree.`
        : `Waiting for another administrator to approve (until ${formatTime(request.expiresAt)}).`;
    case "approved":
      return request.canMakeCode
        ? `Approved by ${decider}. Make the temporary code by ${formatTime(request.expiresAt)}.`
        : `Approved by ${decider}. The administrators involved can make the code.`;
    case "declined":
      return `Declined by ${decider}.`;
    case "expired":
      return "The last request expired. Ask again if it is still needed.";
    case "used":
      return "The temporary code was made.";
  }
}
