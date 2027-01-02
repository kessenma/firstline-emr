// Turn a local PowerSync row (snake_case columns, JSON stored as text) into the body the web
// API expects (camelCase keys, JSON values as real objects/arrays).

import { PATIENT_SPECIALTIES_PICK_COLUMN } from '@firstline/shared/patient-dashboard';
import { decodeJsonText } from '@firstline/shared/patient-utils';

/**
 * Columns that are JSON on the server but text in the local database. Sent as-is they
 * arrive as a JSON *string* (e.g. `phone: "{\"countryCode\":...}"`) and the server stores
 * that string, so readers then show raw JSON.
 */
export const JSON_TEXT_COLUMNS: Record<string, readonly string[]> = {
  patients: ['phone', PATIENT_SPECIALTIES_PICK_COLUMN, 'care_team', 'triaged_by'],
  patient_list: [PATIENT_SPECIALTIES_PICK_COLUMN, 'care_team', 'triaged_by'],
  notes: ['content'],
};

export function toApiPayload(table: string, data: any): any {
  if (!data) return data;

  const jsonColumns = JSON_TEXT_COLUMNS[table] ?? [];
  const converted: Record<string, any> = {};
  for (const [key, value] of Object.entries(data)) {
    // Skip internal fields
    if (key === 'id' || key.startsWith('_')) continue;

    // A pick of specialties made on this phone is the request's `specialties` (the field
    // the routes have always taken: a list of names). Else snake_case to camelCase.
    const camelKey =
      key === PATIENT_SPECIALTIES_PICK_COLUMN && (table === 'patients' || table === 'patient_list')
        ? 'specialties'
        : key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());

    converted[camelKey] =
      jsonColumns.includes(key) && typeof value === 'string'
        ? decodeJsonText(value)
        : value;
  }
  // The doctor-notes route reads the author as `authorID` (the web's name); servers before
  // the fix read nothing else, so a phone note reached them without an author.
  if (table === 'notes' && 'author_id' in data) {
    converted.authorID = data.author_id;
  }
  return converted;
}
