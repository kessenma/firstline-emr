// app/api/cli/cases/route.ts
// GET → CliCasesResponse (`firstline cases list`, `firstline cases export`): a mission's case list
// for a day range, as the app's GET /api/my-cases/cases answers it, plus the drafts with
// `draft=1`. A command-line key with the `export` scope (the list names patients); the request
// runs as the key's admin (lib/my-cases/cliCases.ts).
export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";
import { NO_STORE, withCli } from "@/lib/cli/keys/http";
import { cliServerUrl } from "@/lib/cli/serverAddress";
import { cliCaseList, sessionForKeyAdmin } from "@/lib/my-cases/cliCases";
import { errorResponse } from "@/lib/my-cases/http";
import { readDay, readMissionId } from "@/lib/my-cases/query";

export async function GET(request: NextRequest) {
  return withCli(request, "export", async (caller) => {
    const session = await sessionForKeyAdmin(caller.userId);
    if (!session) return NextResponse.json({ error: "This key's admin can't sign in any more" }, { status: 401, headers: NO_STORE });
    try {
      const q = request.nextUrl.searchParams;
      const body = await cliCaseList(
        {
          missionId: readMissionId(q.get("missionId")),
          from: readDay(q.get("from"), "from"),
          to: readDay(q.get("to"), "to"),
          draft: q.get("draft") === "1",
        },
        session,
        cliServerUrl(),
      );
      return NextResponse.json(body, { headers: NO_STORE });
    } catch (error) {
      return errorResponse(error, "cli cases GET");
    }
  });
}
