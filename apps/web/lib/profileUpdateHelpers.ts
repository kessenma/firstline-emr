// lib/profileUpdateHelpers.ts
import { accountTypeWord } from "@firstline/shared/patient";
import { PROVIDER_KIND_FIELD_LABELS, checkGatedValue, isProviderKindProfileField } from '@firstline/shared/user';

/**
 * Utility helpers for managing admin-gated profile fields
 */

/**
 * List of fields that require admin approval for changes
 */
export const ADMIN_GATED_FIELDS = [
  'doctorSpecialty',
  'accountType',
] as const;

export type AdminGatedField = typeof ADMIN_GATED_FIELDS[number];

/**
 * Display names for admin-gated fields
 */
export const FIELD_DISPLAY_NAMES: Record<AdminGatedField, string> = {
  doctorSpecialty: 'Clinician Specialty',
  accountType: 'Account Type',
};

/**
 * Check if a field requires admin approval
 */
export function isAdminGatedField(fieldName: string): fieldName is AdminGatedField {
  return ADMIN_GATED_FIELDS.includes(fieldName as AdminGatedField);
}

/**
 * Get the display name for a field
 */
export function getFieldDisplayName(fieldName: string): string {
  if (isAdminGatedField(fieldName)) {
    return FIELD_DISPLAY_NAMES[fieldName];
  }
  // A kind of care provider and a stage of training are requested the same way.
  if (isProviderKindProfileField(fieldName)) {
    return PROVIDER_KIND_FIELD_LABELS[fieldName];
  }
  // Fallback: convert camelCase to Title Case
  return fieldName
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (str) => str.toUpperCase())
    .trim();
}

/**
 * Format a value for display
 */
export function formatFieldValue(value: any, fieldName?: string): string {
  if (value === null || value === undefined) {
    return 'None';
  }

  // An account type reads as its word ("Clinician" for the stored `Doctor`).
  if (fieldName === 'accountType' && typeof value === 'string') {
    return accountTypeWord(value);
  }

  if (Array.isArray(value)) {
    if (value.length === 0) return 'None';
    return value.join(', ');
  }

  if (typeof value === 'object') {
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return String(value);
    }
  }

  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }

  return String(value);
}

/**
 * Check if two values are different (for determining if change is needed)
 */
export function hasValueChanged(currentValue: any, newValue: any): boolean {
  // Handle arrays
  if (Array.isArray(currentValue) && Array.isArray(newValue)) {
    if (currentValue.length !== newValue.length) return true;
    return !currentValue.every((val, idx) => val === newValue[idx]);
  }

  // Handle objects
  if (typeof currentValue === 'object' && typeof newValue === 'object') {
    return JSON.stringify(currentValue) !== JSON.stringify(newValue);
  }

  // Simple comparison
  return currentValue !== newValue;
}

/**
 * Validate that a field value is acceptable: the values the database stores (account types
 * from the Postgres enum, known specialties), same check as the request route.
 */
export function validateFieldValue(fieldName: AdminGatedField, value: any): {
  valid: boolean;
  error?: string;
} {
  const checked = checkGatedValue(fieldName, value);
  return checked.ok ? { valid: true } : { valid: false, error: checked.message };
}

/**
 * Get help text for admin-gated fields
 */
export function getFieldHelpText(fieldName: AdminGatedField): string {
  const helpTexts: Record<AdminGatedField, string> = {
    doctorSpecialty: 'Changes to your medical specialty require administrator approval to ensure proper credentials and licensing.',
    accountType: 'Changes to your account type require administrator approval as it affects your system permissions and capabilities.',
  };

  return helpTexts[fieldName] || 'This field requires administrator approval for changes.';
}

/**
 * Get status badge variant based on request status
 */
export function getStatusVariant(status: 'pending' | 'approved' | 'denied'): {
  variant: string;
  className: string;
} {
  switch (status) {
    case 'pending':
      return {
        variant: 'warning',
        className: 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200',
      };
    case 'approved':
      return {
        variant: 'success',
        className: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
      };
    case 'denied':
      return {
        variant: 'destructive',
        className: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
      };
  }
}

/**
 * Generate a user-friendly message for request status
 */
export function getRequestStatusMessage(
  status: 'pending' | 'approved' | 'denied',
  fieldName: AdminGatedField,
): string {
  const displayName = getFieldDisplayName(fieldName);

  switch (status) {
    case 'pending':
      return `Your request to update ${displayName} is pending admin approval.`;
    case 'approved':
      return `Your request to update ${displayName} has been approved.`;
    case 'denied':
      return `Your request to update ${displayName} was denied by an administrator.`;
  }
}

/**
 * Check if user can submit a new request for a field
 * (no pending request exists)
 */
export function canSubmitNewRequest(
  pendingRequests: Array<{ fieldName: string; status: string }>,
  fieldName: AdminGatedField,
): boolean {
  return !pendingRequests.some(
    (req) => req.fieldName === fieldName && req.status === 'pending'
  );
}
