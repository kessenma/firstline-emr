// lib/cli/words.ts
// Sentences the command-line routes and the proxy share. No imports, so the proxy and client
// code can use it without pulling server modules in.

/** A CLI token on a route that doesn't take one (every route outside data exchange too). */
export const CLI_NOT_ON_THIS_ROUTE = "A command-line key can't be used here";

/** Paths a `flc_` token may reach at all; each route there still checks its own scope. */
export function cliTokenAllowedPath(pathname: string): boolean {
  return pathname.startsWith("/api/admin/data-exchange/") || pathname.startsWith("/api/cli/");
}
