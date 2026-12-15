// app/api/cli/keys/self/route.ts
// GET → CliKeySelfResponse (`firstline whoami`, `firstline doctor`): the server, the calling key
// (scopes, expiry, last used time, address and CLI version) and `readiness` (lib/cli/readiness.ts:
// object storage, FHIR_CONNECTION_KEY, automatic sending; booleans only). DELETE revokes the calling key (`firstline logout`);
// logged as cli_key_revoked. Auth: a CLI token (any scope) only. Phase 8 → Routes.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import type { CliKeySelfResponse } from "@firstline/shared/cli";
import { db } from "@/db";
import { NO_STORE, withCli } from "@/lib/cli/keys/http";
import { revokeSelf, selfKeyView } from "@/lib/cli/keys/store";
import { serverReadiness } from "@/lib/cli/readiness";
import { getServerBaseUrl } from "@/lib/org/serverUrl";

export async function GET(request: Request) {
  return withCli(request, "any", async (caller) => {
    const body: CliKeySelfResponse = {
      server: getServerBaseUrl(),
      key: await selfKeyView(db, caller.keyId, new Date()),
      readiness: await serverReadiness(db),
    };
    return NextResponse.json(body, { headers: NO_STORE });
  });
}

export async function DELETE(request: Request) {
  return withCli(request, "any", async (caller) => {
    const body: CliKeySelfResponse = { server: getServerBaseUrl(), key: await revokeSelf(db, caller, { now: new Date() }) };
    return NextResponse.json(body, { headers: NO_STORE });
  });
}
