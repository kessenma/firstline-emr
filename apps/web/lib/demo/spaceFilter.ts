// apps/web/lib/demo/spaceFilter.ts
//
// Demo servers only (docs/features/demo-per-visitor.md, step B): each visitor has their own copy
// of the made-up patients (a space, lib/demo/spaces.ts). Every web read that lists patients or
// their rows across charts adds this filter, so a visitor sees their own copies and every other
// account (the App Store reviewer; everyone on an organization's server) sees the rows without a
// space. Reads of one chart by id go through the chart rule instead (checkChartAccess in
// lib/patient/chartAccessDb.ts), which answers another space's patient as missing.
//
// On an organization's server every row's space and every session's space is null, so the filter
// matches every row: lists are the same as without it.

import { and, eq, isNull, or, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { users } from "@/db/schema/users";
import { notAnotherVisitor } from "./visitorLists";

/** The rows a session may list: its own space's, or the ones without a space. */
export function demoSpaceFilter(
  column: AnyPgColumn,
  session: { demoSpace?: string | null } | null | undefined,
): SQL {
  const space = session?.demoSpace ?? null;
  return space ? eq(column, space) : isNull(column);
}

/**
 * For a lookup over `users`: the accounts a session may name (put on a case, mark as planner,
 * add to a room team). Accounts are not copied per visitor the way patients are: a visitor's space
 * holds their own accounts, and the rest of the seeded clinic stays in no space for everyone
 * (lib/demo/spaces.ts). So a visitor may name their own accounts and the seeded clinic, never
 * another visitor's accounts nor the seeded account their own was copied from (notAnotherVisitor).
 * demoSpaceFilter on `users` matched the visitor's own accounts only, and naming anyone else
 * answered "Account Not Found".
 *
 * Without a space (an organization's server, or the demo's reviewer) it is demoSpaceFilter: the
 * accounts without a space, which on an organization's server is every account.
 */
export function demoAccountFilter(session: { demoSpace?: string | null; userId?: string | null } | null | undefined): SQL {
  const space = session?.demoSpace ?? null;
  if (!space) return isNull(users.demoSpace);
  return and(or(eq(users.demoSpace, space), isNull(users.demoSpace)), notAnotherVisitor(session?.userId ?? null))!;
}
