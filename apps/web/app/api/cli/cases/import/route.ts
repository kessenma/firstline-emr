// app/api/cli/cases/import/route.ts
// POST ImportInput → CliImportResponse (`firstline cases import`): the app's import (rows matched
// by record number, else name and date of birth; never creates patients; a dry run writes
// nothing; otherwise matched rows go into each day's draft, or live without a planner) plus the
// clashes with cases already planned. A command-line key with the `import` scope; the request
// runs as the key's admin (lib/my-cases/cliCases.ts).
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { validateImportInput } from "@firstline/shared/my-cases";
import { NO_STORE, readSmallJson, withCli } from "@/lib/cli/keys/http";
import { cliImport, sessionForKeyAdmin } from "@/lib/my-cases/cliCases";
import { errorResponse, invalid, surgeryOffResponse } from "@/lib/my-cases/http";

/** 500 rows of a spreadsheet, with room to spare. */
const MAX_BODY_BYTES = 1_048_576;

export async function POST(request: Request) {
  return withCli(request, "import", async (caller) => {
    const session = await sessionForKeyAdmin(caller.userId);
    if (!session) return NextResponse.json({ error: "This key's admin can't sign in any more" }, { status: 401, headers: NO_STORE });
    try {
      const raw = await readSmallJson(request, MAX_BODY_BYTES);
      if (raw === null) throw invalid(["Send the rows as JSON, 1 MB at most."]);
      const v = validateImportInput(raw);
      if (!v.ok) throw invalid(v.details);
      // Surgery off (org-modules plan, D10): a dry run still answers, an import is refused.
      if (!v.value.dryRun) {
        const off = await surgeryOffResponse();
        if (off) return off;
      }
      return NextResponse.json(await cliImport(v.value, session), { headers: NO_STORE });
    } catch (error) {
      return errorResponse(error, "cli cases import");
    }
  });
}
