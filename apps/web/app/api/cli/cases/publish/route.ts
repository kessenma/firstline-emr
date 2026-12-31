// app/api/cli/cases/publish/route.ts
// POST PublishInput → PublishResponse (`firstline cases publish`, round 2, Q30): the app's
// Publish (same drafts, conflict check, notices and chat post) for a command-line key with the
// `import` scope; the request runs as the key's admin (lib/my-cases/cliCases.ts).
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { validatePublishInput } from "@firstline/shared/my-cases";
import { NO_STORE, readSmallJson, withCli } from "@/lib/cli/keys/http";
import { sessionForKeyAdmin } from "@/lib/my-cases/cliCases";
import { publish } from "@/lib/my-cases/drafts";
import { errorResponse, invalid, surgeryOffResponse } from "@/lib/my-cases/http";

/** A range of days with their drafts, with room to spare. */
const MAX_BODY_BYTES = 1_048_576;

export async function POST(request: Request) {
  return withCli(request, "import", async (caller) => {
    const session = await sessionForKeyAdmin(caller.userId);
    if (!session) return NextResponse.json({ error: "This key's admin can't sign in any more" }, { status: 401, headers: NO_STORE });
    // Publishing writes the list and sends notices: refused while surgery is off (D10).
    const off = await surgeryOffResponse();
    if (off) return off;
    try {
      const raw = await readSmallJson(request, MAX_BODY_BYTES);
      if (raw === null) throw invalid(["Send the days as JSON, 1 MB at most."]);
      const v = validatePublishInput(raw);
      if (!v.ok) throw invalid(v.details);
      return NextResponse.json(await publish(v.value, session), { headers: NO_STORE });
    } catch (error) {
      return errorResponse(error, "cli cases publish");
    }
  });
}
