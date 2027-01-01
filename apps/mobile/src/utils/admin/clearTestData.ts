// apps/mobile/src/utils/admin/clearTestData.ts
//
// Clear Test Data on the phone (admin parity M6e): find a test patient (the ten newest, or by
// patient ID, phone or name) and delete it with everything it holds. The same two routes and
// the same rules as the web's section
// (apps/web/components/adminDashboard/sections/delete-patients):
//
//   GET    /api/admin/patients/search?type=recent|id|phone|name (&query= | &firstName=&lastName=)
//   DELETE /api/admin/patients/delete?id=<patient id>
//
// Every patient is a regular one since MedEvac records lost their own table, so there is no
// patient type filter (the web dropped it too). On a demo both routes run for real on the
// visitor's own copies (the reset brings them back), as on the web; a section the shared demo
// list blocks shows its note instead (AdminDashboardView).
// Pure apart from the requests (adminRequest).

import { adminRequest, type AdminResult } from './userSectionsApi';

export type PatientSearchType = 'recent' | 'id' | 'phone' | 'name';

/** The search tabs, in the web's order and words. */
export const PATIENT_SEARCH_TABS: readonly { value: PatientSearchType; label: string }[] = [
  { value: 'recent', label: 'Recent' },
  { value: 'id', label: 'Patient ID' },
  { value: 'phone', label: 'Phone' },
  { value: 'name', label: 'Name' },
];

export interface PatientSearchInputs {
  patientId: string;
  phoneNumber: string;
  firstName: string;
  lastName: string;
}

export const EMPTY_SEARCH_INPUTS: PatientSearchInputs = { patientId: '', phoneNumber: '', firstName: '', lastName: '' };

/** A patient as the search route answers it. */
export interface TestPatient {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email?: string | null;
  phone?: { countryCode?: string; phoneNumber?: string } | string | null;
  telegramChatId?: string | null;
  createdAt: string;
  status?: string | null;
}

const q = encodeURIComponent;

/**
 * The search address for a tab, or what to say when the tab's field is empty (the web's
 * words). Recent needs nothing.
 */
export function searchEndpoint(
  type: PatientSearchType,
  inputs: PatientSearchInputs,
): { endpoint: string } | { problem: string } {
  const base = `/admin/patients/search?type=${type}`;
  if (type === 'recent') return { endpoint: base };
  if (type === 'id') {
    const id = inputs.patientId.trim();
    return id ? { endpoint: `${base}&query=${q(id)}` } : { problem: 'Please enter a patient ID' };
  }
  if (type === 'phone') {
    const phone = inputs.phoneNumber.trim();
    return phone ? { endpoint: `${base}&query=${q(phone)}` } : { problem: 'Please enter a phone number' };
  }
  const first = inputs.firstName.trim();
  const last = inputs.lastName.trim();
  if (!first && !last) return { problem: 'Please enter at least first name or last name' };
  let endpoint = base;
  if (first) endpoint += `&firstName=${q(first)}`;
  if (last) endpoint += `&lastName=${q(last)}`;
  return { endpoint };
}

/** Whether the tab's Search button can be pressed (the web greys it the same way). */
export function canSearch(type: PatientSearchType, inputs: PatientSearchInputs): boolean {
  return 'endpoint' in searchEndpoint(type, inputs);
}

/** "First Last", or "Unknown" (the web's word in its confirmation). */
export function testPatientName(p: Pick<TestPatient, 'firstName' | 'lastName'>): string {
  return `${p.firstName || ''} ${p.lastName || ''}`.trim() || 'Unknown';
}

/** Up to two initials for the card, "?" without a first name (as the web's table). */
export function testPatientInitials(p: Pick<TestPatient, 'firstName' | 'lastName'>): string {
  const first = p.firstName?.trim()?.[0]?.toUpperCase() || '?';
  const last = p.lastName?.trim()?.[0]?.toUpperCase() || '';
  return `${first}${last}`;
}

/** The phone as the web shows it: "+961 70123456", or "N/A". */
export function testPatientPhone(phone: TestPatient['phone']): string {
  if (!phone) return 'N/A';
  if (typeof phone === 'string') return phone;
  if (phone.phoneNumber) return `${phone.countryCode || ''} ${phone.phoneNumber}`.trim();
  return 'N/A';
}

/** When the record was made, in UTC so every admin reads the same ("14 Dec 2026, 11:05 UTC"). */
export function testPatientCreated(createdAt: string | null | undefined): string {
  if (!createdAt) return 'Unknown';
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return 'Unknown';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`;
}

/** The web's warning above the search. */
export const CLEAR_TEST_DATA_WARNING =
  'Deleting a patient will permanently remove all associated data including medical records, notes, and Telegram threads. This action cannot be undone.';

/** What the delete removes: the web's confirmation, line for line. */
export const DELETE_CONFIRM_LINES = [
  'Patient record',
  'All associated data',
  'All media files (photos, videos, audio)',
  'Telegram thread (if exists)',
] as const;

/** The confirmation before a delete, in the web's words (every patient is "Regular" there now). */
export function deleteConfirmMessage(p: Pick<TestPatient, 'firstName' | 'lastName'>): string {
  return (
    `Are you sure you want to delete Regular patient "${testPatientName(p)}"?\n\n` +
    'This will permanently delete:\n' +
    DELETE_CONFIRM_LINES.map(line => `• ${line}`).join('\n') +
    '\n\nThis action cannot be undone.'
  );
}

/** What the web says once the server took the delete. */
export function deletedMessage(p: Pick<TestPatient, 'firstName' | 'lastName'>, mediaCount: number): string {
  const media = mediaCount > 0 ? ` (${mediaCount} media file${mediaCount > 1 ? 's' : ''} deleted)` : '';
  return `Patient "${testPatientName(p)}" deleted successfully${media}`;
}

/** What the search found, as the web says it. */
export function foundMessage(count: number): string {
  return count === 0 ? 'No patients found matching your search' : `Found ${count} patient(s)`;
}

/** A list without the deleted patient. */
export function withoutPatient<T extends { id: string }>(list: readonly T[], id: string): T[] {
  return list.filter(p => p.id !== id);
}

export async function searchTestPatients(endpoint: string, recent: boolean): Promise<AdminResult<TestPatient[]>> {
  const result = await adminRequest<{ patients?: TestPatient[] }>(
    endpoint,
    {},
    recent ? 'Failed to load recent patients' : 'Failed to search for patients',
  );
  if (!result.ok) return result;
  const patients = Array.isArray(result.data.patients) ? result.data.patients : [];
  return { ok: true, data: patients.filter(p => p && typeof p.id === 'string') };
}

export async function deleteTestPatient(id: string): Promise<AdminResult<{ deletedMediaCount: number }>> {
  const result = await adminRequest<{ deletedMediaCount?: number }>(
    `/admin/patients/delete?id=${q(id)}`,
    { method: 'DELETE' },
    'Failed to delete patient',
  );
  if (!result.ok) return result;
  const count = Number(result.data.deletedMediaCount ?? 0);
  return { ok: true, data: { deletedMediaCount: Number.isFinite(count) ? count : 0 } };
}
