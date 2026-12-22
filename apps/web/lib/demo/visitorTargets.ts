// apps/web/lib/demo/visitorTargets.ts
//
// Routes that act on one person or one request by id (docs/features/demo-per-visitor.md): on a
// demo, an id that belongs to another visitor's own account is answered like a missing record,
// so a visitor reaches the seeded clinic and their own accounts only. Seeded staff stay
// reachable as before (the demo policy still decides what may change them).
//
// Off a demo every helper answers "not another visitor's" at once, without reading the
// database, so nothing changes on an organization's server.

import { and, eq, inArray, sql, type AnyColumn, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { db } from "@/db/connection";
import { users } from "@/db/schema/users";
import { isDemo } from "./config";
import { anotherVisitorsRow, notAnotherVisitor, notAnotherVisitorsRow } from "./visitorLists";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function uuidsOf(ids: readonly unknown[]): string[] {
  return ids.filter((id): id is string => typeof id === "string" && UUID.test(id));
}

/**
 * True on a demo when one of `ids` is another visitor's own account (not the viewer's, not the
 * same visitor's other role). Routes then answer as if the account didn't exist.
 */
export async function namesAnotherVisitor(
  viewerId: string,
  ids: readonly unknown[],
): Promise<boolean> {
  const wanted = uuidsOf(ids);
  if (wanted.length === 0 || !(await isDemo())) return false;
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(inArray(users.id, wanted), anotherVisitorsRow(users.id, viewerId)))
    .limit(1);
  return rows.length > 0;
}

/** namesAnotherVisitor for one id. */
export function isAnotherVisitorsAccount(viewerId: string, id: unknown): Promise<boolean> {
  return namesAnotherVisitor(viewerId, [id]);
}

/**
 * True on a demo when row `id` of `table` (a request, a look, a care-team place) belongs to
 * another visitor's own account through `userIdColumn`.
 */
export async function isAnotherVisitorsRow(
  viewerId: string,
  table: PgTable,
  idColumn: AnyColumn,
  userIdColumn: AnyColumn,
  id: unknown,
): Promise<boolean> {
  const [wanted] = uuidsOf([id]);
  if (!wanted || !(await isDemo())) return false;
  const rows = await db
    .select({ one: sql<number>`1` })
    .from(table)
    .where(and(eq(idColumn, wanted), anotherVisitorsRow(userIdColumn, viewerId)))
    .limit(1);
  return rows.length > 0;
}

/**
 * True on a demo when `id` is an account of the seeded clinic and not a visitor's own copy.
 * Seeded staff keep their account type and specialties on a demo
 * (docs/features/specialties-and-demo-entry, D17): a visitor changes only their own account, so
 * a route that would change those for a seeded account answers the demo's 403 instead
 * (lib/demo/seededAccounts.test.ts keeps each such route on the rule).
 */
export async function isSeededAccount(id: unknown): Promise<boolean> {
  const [wanted] = uuidsOf([id]);
  if (!wanted || !(await isDemo())) return false;
  const rows = await db
    .select({ visitor: users.demoVisitorId })
    .from(users)
    .where(eq(users.id, wanted))
    .limit(1);
  return rows.length > 0 && rows[0].visitor === null;
}

/** For a list over a table with a user id column: other visitors' rows out on a demo only. */
export async function demoVisitorRowFilter(
  userIdColumn: AnyColumn,
  viewerId: string,
): Promise<SQL | undefined> {
  return (await isDemo()) ? notAnotherVisitorsRow(userIdColumn, viewerId) : undefined;
}

/** For a list over `users`: other visitors' accounts out on a demo only (notAnotherVisitor). */
export async function demoVisitorFilter(viewerId: string): Promise<SQL | undefined> {
  return (await isDemo()) ? notAnotherVisitor(viewerId) : undefined;
}
