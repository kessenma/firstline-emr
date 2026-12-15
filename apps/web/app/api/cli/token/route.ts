// app/api/cli/token/route.ts
// POST form (grant_type=client_credentials, client_assertion_type, client_assertion, optional
// cli_version) → TokenResponse (@firstline/shared/cli; Phase 8 → CD4). Auth: an ES384 assertion
// signed by a paired key (iss = sub = key id, header kid = key id, aud = this URL). Answers a
// 300-second `flc_` token (only its hash is kept) with `key_expires_at` and, in the key's last
// week, a `warning` line for the CLI (CD15). Records the address and CLI version (CD18).
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { db } from "@/db";
import { answer, NO_STORE } from "@/lib/cli/keys/http";
import { issueCliToken, TOKEN_BODY_MAX_BYTES } from "@/lib/cli/keys/store";
import { getServerBaseUrl } from "@/lib/org/serverUrl";
import { clientIpFrom } from "@/lib/rx-access-policy";

function oauthError(status: number, error: string, description: string): Response {
  return NextResponse.json({ error, error_description: description }, { status, headers: NO_STORE });
}

export async function POST(request: Request) {
  try {
    const type = (request.headers.get("content-type") ?? "").toLowerCase();
    if (!type.startsWith("application/x-www-form-urlencoded")) {
      return oauthError(400, "invalid_request", "Send the request as application/x-www-form-urlencoded.");
    }
    if (Number(request.headers.get("content-length") ?? "0") > TOKEN_BODY_MAX_BYTES) {
      return oauthError(400, "invalid_request", "The request is too large.");
    }
    const text = await request.text();
    return answer(
      await issueCliToken(db, text, {
        now: new Date(),
        serverUrl: getServerBaseUrl(),
        ip: clientIpFrom(request.headers),
        userAgent: request.headers.get("user-agent"),
      }),
    );
  } catch (err) {
    console.error(`[cli-keys] token failed: ${(err as Error)?.name ?? "Error"}`);
    return oauthError(500, "server_error", "Something went wrong");
  }
}
