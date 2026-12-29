// apps/web/components/adminDashboard/sections/confirmRequests.ts
// What each web admin confirmation says, and what it runs once confirmed. The words are the
// phone admin's (apps/mobile/src/components/admin/sections/*), so both apps ask the same thing.
// The deny confirmations keep their own sentence (../denyConfirm.ts).
import type { ConfirmRequest } from "./confirmAction";

const users = (count: number) => `${count} user${count === 1 ? "" : "s"}`;

/** "Sara Ali", or the fallback (an email) when the name is empty. */
export function personName(
  person: { firstName?: string | null; lastName?: string | null },
  fallback = "this person",
): string {
  const name = `${person.firstName ?? ""} ${person.lastName ?? ""}`.trim();
  return name || fallback;
}

/** New signups: Approve Selected. */
export function approveSignupsRequest(count: number, run: () => void): ConfirmRequest {
  return {
    title: "Confirm Approval",
    description: `Are you sure you want to approve ${users(count)}?`,
    actionLabel: `Approve (${count})`,
    run,
  };
}

/** Denied users: one row's button (with the name) or Re-Approve Selected (with the count). */
export function reinstateRequest(
  who: { name?: string; count?: number },
  run: () => void,
): ConfirmRequest {
  const name = who.name?.trim();
  const question = name
    ? `Reinstate ${name}?`
    : `Are you sure you want to reinstate ${users(who.count ?? 1)}?`;
  return {
    title: "Confirm Reinstatement",
    description: `${question} They will be able to access the system again.`,
    actionLabel: "Reinstate",
    run,
  };
}

/** Admin management: Add in the Add New Admin search. */
export function addAdminRequest(name: string, run: () => void): ConfirmRequest {
  return {
    title: "Confirm Add Admin",
    description: `Are you sure you want to make ${name} an admin?`,
    actionLabel: "Add Admin",
    run,
  };
}

/** Admin management: a row's Remove. */
export function removeAdminRequest(name: string, run: () => void): ConfirmRequest {
  return {
    title: "Confirm Remove Admin",
    description: `Are you sure you want to remove ${name} from admin role?`,
    actionLabel: "Remove",
    run,
  };
}

/** Profile update requests: delete a decided request. */
export function deleteProfileRequestRequest(run: () => void): ConfirmRequest {
  return {
    title: "Delete Request",
    description: "Are you sure you want to delete this request? This action cannot be undone.",
    actionLabel: "Delete",
    run,
  };
}

/** Translation service: Clear Cache. */
export function clearTranslationCacheRequest(run: () => void): ConfirmRequest {
  return {
    title: "Clear Cache",
    description: "Are you sure you want to clear the translation cache?",
    actionLabel: "Clear",
    run,
  };
}

/** Password & 2FA reset: Clear Expired Links. */
export function clearExpiredLinksRequest(run: () => void): ConfirmRequest {
  return {
    title: "Clear Expired Links",
    description: "Clear all expired password reset links from the system?",
    actionLabel: "Clear",
    run,
  };
}
