// app/api/cli/info/route.ts
// GET → CliInfo { contract, commit } (@firstline/shared/cli; Phase 8 → CD13). No sign-in, no
// counts, no names. P8-0 stub: 501 until P8-E builds it.
export const dynamic = "force-dynamic";

import { notYet } from "../_lib/notYet";

export async function GET() {
  return notYet();
}
