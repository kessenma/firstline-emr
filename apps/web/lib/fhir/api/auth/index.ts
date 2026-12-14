// lib/fhir/api/auth/index.ts
//
// P7-A's handlers for the FHIR API dispatcher (handlers.ts → API_HANDLERS; the lead wires them):
//   token     → tokenHandler      POST /api/fhir/auth/token
//   discovery → discoveryHandler  GET  /api/fhir/.well-known/smart-configuration
// The key set helpers (parseKeySet, keysFromUrl) are also what the admin routes check a pasted
// set or a key set URL with when a client is saved.

import { db } from "@/db";
import { createTokenHandler } from "./token";

export const tokenHandler = createTokenHandler(() => ({ db }));
export { discoveryHandler, smartConfiguration, SMART_CAPABILITIES } from "./discovery";
export { createTokenHandler, tokenUrlFor } from "./token";
export { parseKeySet, selectKey, KEY_SET_MESSAGES, type ClientKey, type KeySet, type KeySetProblem } from "./keys";
export { keysFromUrl, cacheSeconds, clearKeySetCache, type UrlKeysResult } from "./jwks";
