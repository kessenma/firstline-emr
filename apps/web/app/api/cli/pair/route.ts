// app/api/cli/pair/route.ts
// POST PairRequest { code, publicJwk, cliVersion } → PairResponse (@firstline/shared/cli; Phase 8
// → CD3). Auth: the one-time pairing code an admin made in Data exchange (lib/cli/keys/store.ts →
// pairCliKey: 10 minutes, single use, 5 wrong secrets kill it; failures counted per hour).
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { db } from "@/db";
import { answer, NO_STORE, readSmallJson } from "@/lib/cli/keys/http";
import { pairCliKey } from "@/lib/cli/keys/store";
import { getServerBaseUrl } from "@/lib/org/serverUrl";

export async function POST(request: Request) {
  try {
    const body = await readSmallJson(request);
    if (body === null) return NextResponse.json({ error: "Send JSON { code, publicJwk, cliVersion }" }, { status: 400, headers: NO_STORE });
    return answer(await pairCliKey(db, body, { now: new Date(), serverUrl: getServerBaseUrl() }));
  } catch (err) {
    console.error(`[cli-keys] pair failed: ${(err as Error)?.name ?? "Error"}`);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500, headers: NO_STORE });
  }
}
