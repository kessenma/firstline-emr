// lib/fhir/import/heicSample.ts
//
// A made-up 64 x 48 HEIC photo (608 bytes) for the HEIC tests (heic.test.ts, import.db.test.ts):
// a colour gradient, no person, no metadata. Made on macOS from a generated gradient PNG with
// `sips -s format heic` (Apple's encoder, as on iPhones). Test data only; nothing imports it at
// run time.

export const MADE_UP_HEIC_BASE64 =
  "AAAAJGZ0eXBoZWljAAAAAG1pZjFNaVBybWlhZk1pSEJoZWljAAABhm1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAHBpY3QAAAAA" +
  "AAAAAAAAAAAAAAAAJGRpbmYAAAAcZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAAADnBpdG0AAAAAAAEAAAAjaWluZgAAAAAA" +
  "AQAAABVpbmZlAgAAAAABAABodmMxAAAAAOZpcHJwAAAAxWlwY28AAAATY29scm5jbHgAAgACAAaAAAAADGNsbGkAywBAAAAA" +
  "FGlzcGUAAAAAAAAAQAAAADAAAAAJaXJvdAAAAAAQcGl4aQAAAAADCAgIAAAAcWh2Y0MBA3AAAACwAAAAAAAe8AD8/fj4AAAL" +
  "A6AAAQAXQAEMAf//A3AAAAMAsAAAAwAAAwAecCShAAEAI0IBAQNwAAADALAAAAMAAAMAHqAQIEHBDE4h5JFlU3AgIGAIogAB" +
  "AAlEAcBhckIQFMkAAAAZaXBtYQAAAAAAAAABAAEGgQIDBYaEAAAAHmlsb2MAAAAARAAAAQABAAAAAQAAAboAAACmAAAAAW1k" +
  "YXQAAAAAAAAAtgAAAKIoAa/gKo8R/vOL9i//TF/QZwOqun5KAEkNC9QVOdm3uui6MyOrbdddHBcMeZOAe4XiD1qUP6lJJNjF" +
  "hH0912oMukZktYMCRC3LK2PdgB2Z7KVVbVeD4mM/wP3/59VQOsY50eJLeXVpZauxdfX9Tq+e7gceLCvHjxyuDg8sAgQwEWOE" +
  "tr1ev5hQHvqolspNGBxuegMYvxwT/8An/9sjg3EzK/4=";

/** Width and height of MADE_UP_HEIC_BASE64. */
export const MADE_UP_HEIC_SIZE = { width: 64, height: 48 } as const;

/** A HEIC header with no picture behind it: recognised as HEIC, can't be converted. */
export const BROKEN_HEIC = Buffer.from("\x00\x00\x00\x18ftypheic\x00\x00\x00\x00mif1heic", "latin1");
