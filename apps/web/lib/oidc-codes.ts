// apps/web/lib/oidc-codes.ts
// Authorization codes for admin sign-in (OIDC): a code is exchanged once.

import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { db as appDb } from '@/db/connection';
import { oidcAuthorizationCodes } from '@/db/schema/oidc';

export interface ConsumedAuthorizationCode {
  grantId: string | null;
  payload: unknown;
}

type Db = Pick<NodePgDatabase<Record<string, never>>, 'update'>;

/**
 * The single statement that marks a code used: it only matches a code that
 * exists, hasn't been used and hasn't expired, and returns it in the same step.
 * Two requests with the same code can't both get a row back.
 */
export function consumeAuthorizationCodeQuery(code: string, db: Db = appDb) {
  return db
    .update(oidcAuthorizationCodes)
    .set({ consumedAt: sql`now()` })
    .where(
      and(
        eq(oidcAuthorizationCodes.id, code),
        isNull(oidcAuthorizationCodes.consumedAt),
        gt(oidcAuthorizationCodes.expiresAt, sql`now()`),
      ),
    )
    .returning({
      grantId: oidcAuthorizationCodes.grantId,
      payload: oidcAuthorizationCodes.payload,
    });
}

/** Marks the code used and returns it, or null when it is unknown, used or expired. */
export async function consumeAuthorizationCode(
  code: string,
  db: Db = appDb,
): Promise<ConsumedAuthorizationCode | null> {
  const rows = await consumeAuthorizationCodeQuery(code, db);
  return rows[0] ?? null;
}
