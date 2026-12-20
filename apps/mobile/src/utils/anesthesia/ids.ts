// apps/mobile/src/utils/anesthesia/ids.ts
// Ids for rows the phone makes for the anesthesia record. The server takes the id as it is
// (uuid, no database default), so it must be a well-formed, random uuid v4.
//
// Random bytes come from `crypto.getRandomValues` (react-native-get-random-values is loaded in
// index.js). Without it the id falls back to the app's older generator.
import { generateUUID } from '../uuid';

type RandomSource = { getRandomValues?: (bytes: Uint8Array) => Uint8Array };

export function newRecordId(source: RandomSource | undefined = (globalThis as { crypto?: RandomSource }).crypto): string {
  if (!source || typeof source.getRandomValues !== 'function') return generateUUID();
  const b = source.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // variant 10
  const hex = Array.from(b, (n) => n.toString(16).padStart(2, '0'));
  return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10, 16).join('')}`;
}
