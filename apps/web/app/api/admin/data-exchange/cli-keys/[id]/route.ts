// app/api/admin/data-exchange/cli-keys/[id]/route.ts
// DELETE → CliKeyView: revoke a command-line key (any admin may revoke any key). It stops at once,
// stays listed greyed out, its expiry notices are dismissed and a cli_key_revoked log row is
// written. Repeating it answers the revoked key again. Web admins only (no cliScope; the CLI
// revokes its own key with DELETE /api/cli/keys/self).
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { db } from "@/db";
import { NO_STORE } from "@/lib/cli/keys/http";
import { revokeCliKey } from "@/lib/cli/keys/store";
import { withAdmin } from "@/lib/fhir/jobs/http";

export async function DELETE(request: Request, props: { params: Promise<{ id: string }> }) {
  return withAdmin(request, async (actor) => {
    const { id } = await props.params;
    const key = await revokeCliKey(db, actor, id, { now: new Date() });
    return NextResponse.json(key, { headers: NO_STORE });
  });
}
