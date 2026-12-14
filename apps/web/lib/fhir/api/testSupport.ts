// lib/fhir/api/testSupport.ts
//
// Test helpers for the FHIR API packages (P7-B, P7-C test without P7-A's token route): a made-up
// client and a token inserted directly. Never used by app code. Keys and tokens are generated at
// run time; nothing here is a real credential.

import { randomBytes } from "node:crypto";
import { fhirApiClients, fhirApiTokens, type NewFhirApiClientRow } from "@/db/schema";
import type { db as appDb } from "@/db";
import { TOKEN_TTL_S } from "./constants";
import { hashToken } from "./guard";
import { API_RESOURCE_TYPES } from "./types";

type TestDb = Pick<typeof appDb, "insert">;

/** A made-up client: all types, all patients, a placeholder public key set, unless overridden. */
export async function insertTestClient(db: TestDb, over: Partial<NewFhirApiClientRow> = {}): Promise<string> {
  const [row] = await db
    .insert(fhirApiClients)
    .values({
      name: "Zz made-up API client",
      jwks: { keys: [{ kty: "EC", crv: "P-384", kid: "made-up", x: "AA", y: "AA" }] },
      resourceTypes: [...API_RESOURCE_TYPES],
      patientScope: "all",
      ...over,
    })
    .returning({ id: fhirApiClients.id });
  return row.id;
}

/**
 * A token for `clientId` with the granted `scopes` (space-separated, as the token route stores
 * them), stored hashed like the real ones. Returns the token to send as `Bearer <token>`.
 */
export async function insertTestToken(
  db: TestDb,
  clientId: string,
  scopes: string,
  opts: { expiresAt?: Date } = {},
): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.insert(fhirApiTokens).values({
    tokenHash: hashToken(token),
    clientId,
    scopes,
    expiresAt: opts.expiresAt ?? new Date(Date.now() + TOKEN_TTL_S * 1000),
  });
  return token;
}
