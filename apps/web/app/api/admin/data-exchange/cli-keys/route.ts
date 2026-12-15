// app/api/admin/data-exchange/cli-keys/route.ts
// GET → CliKeyListResponse: every admin's command-line keys (OpenEMR plan, Phase 8 → Admin
// screen); loading the list also sends any expiry notice that is due (CD15). POST
// CreateCliKeyRequest → CreateCliKeyResponse (201): a key for the signed-in admin with its
// one-time pairing code, shown once. Web admins only: a CLI token is refused (no cliScope).
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import type { CliKeyListResponse } from "@firstline/shared/cli";
import { db } from "@/db";
import { checkExpiryNotices } from "@/lib/cli/notices";
import { NO_STORE, readSmallJson } from "@/lib/cli/keys/http";
import { createCliKey, listCliKeys } from "@/lib/cli/keys/store";
import { JobApiError } from "@/lib/fhir/jobs/confirm";
import { withAdmin } from "@/lib/fhir/jobs/http";
import { getServerBaseUrl } from "@/lib/org/serverUrl";

export async function GET(request: Request) {
  return withAdmin(request, async () => {
    const now = new Date();
    try {
      await checkExpiryNotices(db, { now });
    } catch {
      console.error("[cli-keys] expiry check failed");
    }
    const body: CliKeyListResponse = { keys: await listCliKeys(db, now) };
    return NextResponse.json(body, { headers: NO_STORE });
  });
}

export async function POST(request: Request) {
  return withAdmin(request, async (actor) => {
    const body = await readSmallJson(request);
    if (body === null) throw new JobApiError(400, "Send JSON { name, scopes, expiresInDays }");
    const created = await createCliKey(db, actor, body, { now: new Date(), serverUrl: getServerBaseUrl() });
    return NextResponse.json(created, { status: 201, headers: NO_STORE });
  });
}
