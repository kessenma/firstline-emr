// apps/web/lib/profile/adminGatedChanges.ts
//
// Account type and specialty changes (edge audit Phase 6, Kyle's decision): an admin changes
// them directly; anyone else sends a request (POST /api/profile-update-requests) that an admin
// approves or declines (PATCH /api/admin/profile-update-requests/{id}). Every direct change,
// approval and decline is written to the person's profile log in the same transaction as the
// change itself.
//
// Values are checked against what Postgres stores (the drizzle enums), not the wider shared
// lists (DB-10): a value outside them used to reach the database and fail there with a 500.

import {
  REQUEST_SUPERSEDED_NOTE,
  REQUEST_WITHDRAWN_NOTE,
  checkGatedValue,
  isSpecialtyRemovalOnly,
  sameGatedValue,
  type AdminGatedProfileField,
  type GatedValueCheck,
  type ProfileLogChange,
  type ProviderKindProfileField,
} from "@firstline/shared/user";
import { accountTypeEnum, genderEnum } from "@/db/schema/users";

/** The Postgres `account_type` values. */
export const DB_ACCOUNT_TYPES: readonly string[] = accountTypeEnum.enumValues;
/** The Postgres `gender` values. */
export const DB_GENDERS: readonly string[] = genderEnum.enumValues;

/** checkGatedValue with the database's account types. */
export function checkStoredValue(field: AdminGatedProfileField, value: unknown): GatedValueCheck {
  return checkGatedValue(field, value, DB_ACCOUNT_TYPES);
}

export interface GatedChange {
  field: AdminGatedProfileField;
  oldValue: unknown;
  /** As sent (not yet checked). */
  requested: unknown;
}

/**
 * The gated changes a PATCH /api/user/{id} body asks for, compared with the stored user.
 * A value equal to the stored one is not a change (clients that send a whole form keep
 * working). `removeSpecialty` is a specialty change too.
 */
export function gatedChangesIn(
  body: { accountType?: unknown; doctorSpecialty?: unknown; removeSpecialty?: unknown },
  stored: { accountType?: unknown; doctorSpecialty?: unknown },
): GatedChange[] {
  const changes: GatedChange[] = [];
  if (body.accountType !== undefined && !sameGatedValue("accountType", stored.accountType, body.accountType)) {
    changes.push({ field: "accountType", oldValue: stored.accountType ?? null, requested: body.accountType });
  }
  const storedList = Array.isArray(stored.doctorSpecialty) ? (stored.doctorSpecialty as unknown[]) : [];
  let specialties: unknown = body.doctorSpecialty !== undefined ? body.doctorSpecialty : undefined;
  if (typeof body.removeSpecialty === "string" && body.removeSpecialty) {
    const base = Array.isArray(specialties) ? specialties : storedList;
    specialties = base.filter((s) => s !== body.removeSpecialty);
  }
  if (specialties !== undefined && !sameGatedValue("doctorSpecialty", storedList, specialties)) {
    changes.push({ field: "doctorSpecialty", oldValue: storedList, requested: specialties });
  }
  return changes;
}

/** Gender as the database takes it: one of the enum values, or null to clear. */
export function checkGender(value: unknown): { ok: true; value: string | null } | { ok: false; message: string } {
  if (value === null || value === "") return { ok: true, value: null };
  if (typeof value === "string" && DB_GENDERS.includes(value)) return { ok: true, value };
  return { ok: false, message: `Gender must be one of: ${DB_GENDERS.join(", ")}` };
}

/** A field a request can name: the two above, and a kind of care provider and its stage. */
export type RequestedProfileField = AdminGatedProfileField | ProviderKindProfileField;

/** The log entry for an approved request. */
export function approvedLogChange(params: {
  field: RequestedProfileField;
  oldValue: unknown;
  newValue: unknown;
  requestId: string;
  reviewNotes?: string | null;
}): ProfileLogChange {
  return {
    field: params.field,
    oldValue: params.oldValue ?? null,
    newValue: params.newValue,
    requestId: params.requestId,
    decision: "approved",
    ...(params.reviewNotes ? { reviewNotes: params.reviewNotes } : {}),
  };
}

/** The log entry for a declined request: the value stays as it was. */
export function declinedLogChange(params: {
  field: RequestedProfileField;
  currentValue: unknown;
  requestedValue: unknown;
  requestId: string;
  reviewNotes?: string | null;
}): ProfileLogChange {
  return {
    field: params.field,
    oldValue: params.currentValue ?? null,
    newValue: params.currentValue ?? null,
    requestId: params.requestId,
    decision: "denied",
    requestedValue: params.requestedValue,
    ...(params.reviewNotes ? { reviewNotes: params.reviewNotes } : {}),
  };
}

/**
 * The log entry for a request that closed without a decision: withdrawn by its sender, or
 * superseded by an admin's direct change of the field. `value` is what the field holds now.
 */
export function closedLogChange(params: {
  field: RequestedProfileField;
  value: unknown;
  requestedValue: unknown;
  requestId: string;
  decision: "withdrawn" | "superseded";
}): ProfileLogChange {
  return {
    field: params.field,
    oldValue: params.value ?? null,
    newValue: params.value ?? null,
    requestId: params.requestId,
    decision: params.decision,
    requestedValue: params.requestedValue,
  };
}

/**
 * May this person make these gated changes without an admin? Only an admin may, except that
 * anyone may remove their own specialties (Kyle: adding one, and any account type change,
 * still needs a request). An account type change never touches specialties.
 */
export function gatedChangesAllowed(
  changes: GatedChange[],
  who: { isAdmin: boolean; isOwnProfile: boolean },
): boolean {
  if (who.isAdmin) return true;
  if (!who.isOwnProfile) return false;
  return changes.every(
    (c) => c.field === "doctorSpecialty" && isSpecialtyRemovalOnly(c.oldValue, c.requested),
  );
}

/**
 * The request row's update when an admin's direct change closes it: status closed, and
 * whether the change set what was asked (`closedMatch`). The fixed note stays so older app
 * builds (which read only the note) label it right too.
 */
export function supersededRequestUpdate(params: {
  adminId: string;
  admin: { email: string; firstName: string | null; lastName: string | null } | null | undefined;
  closedMatch: boolean;
  now?: Date;
}) {
  const now = params.now ?? new Date();
  return {
    status: "closed" as const,
    closedMatch: params.closedMatch,
    reviewedBy: params.adminId,
    reviewedByEmail: params.admin?.email ?? null,
    reviewedByName: params.admin
      ? `${params.admin.firstName ?? ""} ${params.admin.lastName ?? ""}`.trim()
      : null,
    reviewedAt: now,
    reviewNotes: REQUEST_SUPERSEDED_NOTE,
    updatedAt: now,
  };
}

/** The request row's update when its sender withdraws it: status withdrawn (note kept as above). */
export function withdrawnRequestUpdate(params: {
  userId: string;
  user: { email: string; firstName: string | null; lastName: string | null } | null | undefined;
  now?: Date;
}) {
  const now = params.now ?? new Date();
  return {
    status: "withdrawn" as const,
    reviewedBy: params.userId,
    reviewedByEmail: params.user?.email ?? null,
    reviewedByName: params.user
      ? `${params.user.firstName ?? ""} ${params.user.lastName ?? ""}`.trim()
      : null,
    reviewedAt: now,
    reviewNotes: REQUEST_WITHDRAWN_NOTE,
    updatedAt: now,
  };
}

/** A conflict found inside a transaction (the request was already reviewed). */
export class RequestAlreadyReviewed extends Error {
  constructor() {
    super("This request has already been reviewed");
  }
}
