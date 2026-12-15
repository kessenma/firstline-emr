// app/api/cli/pair/route.ts
// POST PairRequest { code, publicJwk, cliVersion } → PairResponse (@firstline/shared/cli; Phase 8
// → CD3). Auth: the one-time pairing code. P8-0 stub: 501 until P8-A builds it.
export const dynamic = "force-dynamic";

import { notYet } from "../_lib/notYet";

export async function POST() {
  return notYet();
}
