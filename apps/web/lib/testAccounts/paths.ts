// apps/web/lib/testAccounts/paths.ts
// The test-account addresses and the address without a route that stands in for them while the
// feature is off (noRoute.ts). No imports beyond the shared constant.

import { TEST_ACCOUNTS_PATH } from "@firstline/shared/test-accounts";

/** The temporary test accounts' addresses, and nothing that merely starts alike. */
export function isTestAccountsPath(pathname: string): boolean {
  return pathname === TEST_ACCOUNTS_PATH || pathname.startsWith(`${TEST_ACCOUNTS_PATH}/`);
}

/** An address under /api/cli that has no route and never gets one (paths.test.ts checks the folder). */
export const NO_ROUTE_PATH = "/api/cli/no-such-route";

/**
 * The one path segment in which the two addresses differ. A not-found page names the address
 * that was asked, so noRoute.ts puts the asked segment back where the stand-in's shows. Both
 * are the same length (paths.test.ts), so no length in the answer changes either.
 */
export const NO_ROUTE_SEGMENT = NO_ROUTE_PATH.slice(NO_ROUTE_PATH.lastIndexOf("/") + 1);
export const TEST_ACCOUNTS_SEGMENT = TEST_ACCOUNTS_PATH.slice(TEST_ACCOUNTS_PATH.lastIndexOf("/") + 1);

/** The address without a route that stands in for a test-account address (same depth). */
export function noRoutePathFor(pathname: string): string {
  return isTestAccountsPath(pathname) ? NO_ROUTE_PATH + pathname.slice(TEST_ACCOUNTS_PATH.length) : NO_ROUTE_PATH;
}
