// apps/web/lib/testAccounts/paths.ts
// The test-account addresses and the addresses without a route that stand in for them while
// the feature is off (noRoute.ts). No imports beyond the shared constant.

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
