// app/api/cli/keys/self/route.ts
// GET → CliKeySelfResponse (`firstline whoami`); DELETE revokes the calling key (`firstline
// logout`). Auth: a CLI token (any scope). Phase 8 → Routes. P8-0 stub: 501 until P8-A builds it.
export const dynamic = "force-dynamic";

import { notYet } from "../../_lib/notYet";

export async function GET() {
  return notYet();
}

export async function DELETE() {
  return notYet();
}
