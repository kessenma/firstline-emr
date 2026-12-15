// app/api/cli/_lib/notYet.ts
// The command-line routes ship as stubs in P8-0 (OpenEMR plan, Phase 8): each answers 501 until
// its package builds it (info: P8-E; pair, token, keys/self: P8-A). Nothing is read or written.

import { NextResponse } from "next/server";

export const NOT_YET_MESSAGE = "The command line isn't available on this server yet";

export function notYet(): NextResponse {
  return NextResponse.json({ error: NOT_YET_MESSAGE }, { status: 501, headers: { "Cache-Control": "no-store" } });
}
