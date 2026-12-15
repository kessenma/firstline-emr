// lib/cli/keys/http.ts
// The command-line routes' plumbing (OpenEMR plan, Phase 8 → Routes): answers with `no-store`,
// and `withCli` for routes only a CLI token may call (`/api/cli/keys/self`). Errors use the
// data-exchange routes' shape ({ error, details? }); token and pair answers are their own.

import { NextResponse } from "next/server";
import type { CliScopeRequirement } from "@firstline/shared/cli";
import { JobApiError } from "@/lib/fhir/jobs/confirm";
import { cliBearer } from "./code";
import type { CliAnswer, CliCheck, VerifiedCli } from "./store";

export const NO_STORE = { "Cache-Control": "no-store" };

export function answer(a: CliAnswer): Response {
  return NextResponse.json(a.body, { status: a.status, headers: { ...NO_STORE, ...(a.headers ?? {}) } });
}

export const CLI_TOKEN_REQUIRED = "Sign in with the firstline command (firstline login) to use this.";

export interface WithCliDeps {
  verify(token: string, scope: CliScopeRequirement): Promise<CliCheck>;
}

const defaultDeps: WithCliDeps = {
  verify: async (token, scope) => {
    const [{ verifyCliToken }, { db }] = await Promise.all([import("./store"), import("@/db")]);
    return verifyCliToken(db, token, scope, new Date());
  },
};

/** Runs `handler` for a valid CLI token with `scope`; 401/403 otherwise. Sessions don't count. */
export async function withCli(
  request: Request,
  scope: CliScopeRequirement,
  handler: (caller: VerifiedCli) => Promise<Response>,
  deps: Partial<WithCliDeps> = {},
): Promise<Response> {
  const { verify } = { ...defaultDeps, ...deps };
  try {
    const token = cliBearer(request.headers.get("authorization"));
    if (!token) return NextResponse.json({ error: CLI_TOKEN_REQUIRED }, { status: 401, headers: NO_STORE });
    const check = await verify(token, scope);
    if ("refused" in check) {
      return NextResponse.json({ error: check.message }, { status: check.refused === "forbidden" ? 403 : 401, headers: NO_STORE });
    }
    return await handler(check);
  } catch (err) {
    if (err instanceof JobApiError) return NextResponse.json({ error: err.message }, { status: err.status, headers: NO_STORE });
    console.error(`[cli-keys] route failed: ${(err as Error)?.name ?? "Error"}`);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500, headers: NO_STORE });
  }
}

/** Reads a small JSON body; null when it isn't JSON or is too large. */
export async function readSmallJson(request: Request, maxBytes = 16_384): Promise<unknown | null> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > maxBytes) return null;
  const text = await request.text();
  if (Buffer.byteLength(text, "utf8") > maxBytes) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
