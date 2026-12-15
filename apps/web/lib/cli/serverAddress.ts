// lib/cli/serverAddress.ts
// The one public address the command-line routes use (OpenEMR plan, Phase 8 → CD4): the pairing
// answer's `server`, the token route's own URL (`aud` must equal `<server>/api/cli/token`
// exactly), whoami and the `firstline login` line. It comes from the server's settings
// (NEXTAUTH_URL via getServerBaseUrl), never from the request's Host or X-Forwarded-* headers, so
// it is the same behind any reverse proxy and inside the container (FIRSTLINE_CONNECT_URL). It is
// written as a URL origin (lower-case host, no default port, no path), the same form the CLI
// keeps (apps/cli/src/config.ts → normalizeServer), so the two sides build the same `aud`.

import { getServerBaseUrl } from "@/lib/org/serverUrl";

export function cliServerUrl(base: string = getServerBaseUrl()): string {
  try {
    return new URL(base).origin;
  } catch {
    return base.replace(/\/+$/, "");
  }
}
