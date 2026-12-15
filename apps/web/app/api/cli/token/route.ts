// app/api/cli/token/route.ts
// POST form (grant_type=client_credentials, client_assertion_type, client_assertion) →
// TokenResponse (@firstline/shared/cli; Phase 8 → CD4). Auth: an ES384 assertion signed by a
// paired key. P8-0 stub: 501 until P8-A builds it.
export const dynamic = "force-dynamic";

import { notYet } from "../_lib/notYet";

export async function POST() {
  return notYet();
}
