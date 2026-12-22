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

import { eq, isNull, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

/** The rows a session may list: its own space's, or the ones without a space. */
export function demoSpaceFilter(
  column: AnyPgColumn,
  session: { demoSpace?: string | null } | null | undefined,
): SQL {
  const space = session?.demoSpace ?? null;
  return space ? eq(column, space) : isNull(column);
}
