/**
 * Patient phone numbers are stored as a JSON object `{ countryCode, phoneNumber }` (Postgres
 * `json` column; text on the phone's local database). Older phone uploads sent the local JSON
 * text as a string, so some rows hold a JSON string that contains the object's JSON text.
 * These helpers read every shape the column can hold.
 */

export interface PatientPhone {
  countryCode: string;
  phoneNumber: string;
}

/**
 * Decode JSON stored as text, also when it was encoded more than once. Only text that looks
 * like JSON (starts with `{`, `[` or `"`) is parsed, so a bare number such as "0591234567"
 * keeps its leading zero. Anything that doesn't parse is returned unchanged.
 */
export function decodeJsonText(value: unknown): unknown {
  let current = value;
  for (let i = 0; i < 3 && typeof current === 'string'; i++) {
    const text = current.trim();
    if (!/^[{["]/.test(text)) return current;
    try {
      current = JSON.parse(text);
    } catch {
      return current;
    }
  }
  return current;
}

/** The phone as `{ countryCode, phoneNumber }`, or null when there is none. */
export function parsePatientPhone(value: unknown): PatientPhone | null {
  const decoded = decodeJsonText(value);
  if (decoded && typeof decoded === 'object' && !Array.isArray(decoded)) {
    const obj = decoded as Record<string, unknown>;
    const countryCode = obj.countryCode == null ? '' : String(obj.countryCode).trim();
    const phoneNumber = obj.phoneNumber == null ? '' : String(obj.phoneNumber).trim();
    if (!countryCode && !phoneNumber) return null;
    return { countryCode, phoneNumber };
  }
  if (typeof decoded === 'string' || typeof decoded === 'number') {
    const phoneNumber = String(decoded).trim();
    return phoneNumber ? { countryCode: '', phoneNumber } : null;
  }
  return null;
}

/** "+962 791234567", or '' when there is no phone. */
export function formatPatientPhone(value: unknown): string {
  const phone = parsePatientPhone(value);
  if (!phone) return '';
  return `${phone.countryCode} ${phone.phoneNumber}`.trim();
}
