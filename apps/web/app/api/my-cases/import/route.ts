// app/api/my-cases/import/route.ts
// POST import a list from a spreadsheet: rows matched by record number, else name and date of
//      birth; a dry run first; unmatched rows are listed; never creates patients (D17)

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { validateImportInput } from "@firstline/shared/my-cases";
import { withMyCasesSession, invalid, ok, readJson } from "@/lib/my-cases/http";
import { importList } from "@/lib/my-cases/importList";

export async function POST(request: NextRequest) {
  return withMyCasesSession(request, "import", async (session) => {
    const v = validateImportInput(await readJson(request));
    if (!v.ok) throw invalid(v.details);
    return ok(await importList(v.value, session));
  });
}
