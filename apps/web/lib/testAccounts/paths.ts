// apps/web/lib/testAccounts/paths.ts
// The test-account addresses and the addresses without a route that stand in for them while
// the feature is off (noRoute.ts). No imports beyond the shared constants. The command line's
// test notices (`firstline notices send`, /api/cli/notices) sit behind the same switch and
// answer the same way while it is off, with a stand-in of their own.

import { NOTICES_PATH } from "@firstline/shared/notifications";
import { TEST_ACCOUNTS_PATH } from "@firstline/shared/test-accounts";

/** An address under /api/cli that has no route and never gets one (http.test.ts checks the folder). */
export const NO_ROUTE_PATH = "/api/cli/no-such-route";

/**
 * The one path segment in which a test-account address and its stand-in differ. A not-found
 * page names the address that was asked, so noRoute.ts puts the asked segment back where the
 * stand-in's shows. Both are the same length (http.test.ts), so no length in the answer changes.
 */
export const NO_ROUTE_SEGMENT = NO_ROUTE_PATH.slice(NO_ROUTE_PATH.lastIndexOf("/") + 1);
export const TEST_ACCOUNTS_SEGMENT = TEST_ACCOUNTS_PATH.slice(TEST_ACCOUNTS_PATH.lastIndexOf("/") + 1);

/** Where the admin dashboard's Testing section sends its forms (a signed-in admin's session). */
export const TEST_ACCOUNTS_ADMIN_PATH = `/api/admin/${TEST_ACCOUNTS_SEGMENT}`;
export const TEST_ACCOUNTS_ADMIN_REMOVE_PATH = `${TEST_ACCOUNTS_ADMIN_PATH}/remove`;
/** What the Testing section shows, as JSON, for the phone's admin (a signed-in admin's session). */
export const TEST_ACCOUNTS_ADMIN_OVERVIEW_PATH = `${TEST_ACCOUNTS_ADMIN_PATH}/overview`;

/** Every folder that holds test-account routes: the command line's and the dashboard's. */
const ROOTS = [TEST_ACCOUNTS_PATH, TEST_ACCOUNTS_ADMIN_PATH] as const;

const rootOf = (pathname: string): string | null => ROOTS.find((root) => pathname === root || pathname.startsWith(`${root}/`)) ?? null;

/** The temporary test accounts' addresses, and nothing that merely starts alike. */
export function isTestAccountsPath(pathname: string): boolean {
  return rootOf(pathname) !== null;
}

/**
 * The address without a route that stands in for a test-account address: the same folder
 * above it and the same depth below, so the server's own rules for that folder apply alike.
 */
export function noRoutePathFor(pathname: string): string {
  const root = rootOf(pathname);
  if (!root) return NO_ROUTE_PATH;
  return root.slice(0, root.length - TEST_ACCOUNTS_SEGMENT.length) + NO_ROUTE_SEGMENT + pathname.slice(root.length);
}

/** The notices route's one segment, and its stand-in: an address without a route of the same length. */
export const NOTICES_SEGMENT = NOTICES_PATH.slice(NOTICES_PATH.lastIndexOf("/") + 1);
export const NOTICES_NO_ROUTE_PATH = "/api/cli/no-such";
export const NOTICES_NO_ROUTE_SEGMENT = NOTICES_NO_ROUTE_PATH.slice(NOTICES_NO_ROUTE_PATH.lastIndexOf("/") + 1);

/** The test notices' address, and nothing that merely starts alike. */
export function isNoticesPath(pathname: string): boolean {
  return pathname === NOTICES_PATH || pathname.startsWith(`${NOTICES_PATH}/`);
}

/**
 * What answers for an asked address while the switch is off: the stand-in's path, and the two
 * segments to swap back in its answer (the stand-in's, then the asked one).
 */
export function standInFor(pathname: string): { path: string; standIn: string; asked: string } {
  if (isNoticesPath(pathname)) {
    return { path: NOTICES_NO_ROUTE_PATH + pathname.slice(NOTICES_PATH.length), standIn: NOTICES_NO_ROUTE_SEGMENT, asked: NOTICES_SEGMENT };
  }
  return { path: noRoutePathFor(pathname), standIn: NO_ROUTE_SEGMENT, asked: TEST_ACCOUNTS_SEGMENT };
}
