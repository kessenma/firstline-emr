// lib/my-cases/http.ts
// Shared bits of the My cases routes (docs/features/my-cases/contract.md, Routes and Errors):
// the session gate, refusals in the contract's shape, and the error → answer mapping.
//
// Order in every route: session (401), body (400 invalid), rule (403 not_allowed, 409
// use_draft), then the demo space filter (a row outside the visitor's space answers 404 like
// one that doesn't exist).
import { NextResponse } from "next/server";
import {
  MY_CASES_ERROR_STATUS,
  type MyCasesErrorBody,
  type MyCasesErrorCode,
  type PublishConflict,
} from "@firstline/shared/my-cases";
import { verifySessionFromRequest, type UserSession } from "@/lib/dal";
import { errorSummary } from "@/lib/errorSummary";
import { SURGERY_MODULE, moduleOffRefusal } from "@/lib/modules";

export class MyCasesError extends Error {
  constructor(
    public readonly code: MyCasesErrorCode,
    message: string,
    public readonly details?: string[],
    public readonly conflicts?: PublishConflict[],
  ) {
    super(message);
    this.name = "MyCasesError";
  }
}

export const notFound = (what = "Not Found") => new MyCasesError("not_found", what);
export const invalid = (details: string[]) => new MyCasesError("invalid", "Invalid request", details);

export function refuse(
  code: MyCasesErrorCode,
  error: string,
  details?: string[],
  conflicts?: PublishConflict[],
): NextResponse {
  const body: MyCasesErrorBody = { error, code };
  if (details) body.details = details;
  if (conflicts) body.conflicts = conflicts;
  return NextResponse.json(body, { status: MY_CASES_ERROR_STATUS[code] });
}

export function errorResponse(error: unknown, label: string): NextResponse {
  if (error instanceof MyCasesError) return refuse(error.code, error.message, error.details, error.conflicts);
  // The kind of error only: driver text can carry row values.
  console.error(`[my-cases][${label}] failed:`, errorSummary(error));
  return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
}

export async function readJson(request: Request): Promise<unknown> {
  return request.json().catch(() => null);
}

export type Gate = { ok: true; session: UserSession } | { ok: false; response: NextResponse };

/** Methods that only read: they still answer while the surgery module is off (D10). */
const READS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * POST routes whose body can ask for a read only (a dry run): the gate lets them past with
 * surgery off and the route asks `surgeryOffResponse()` once it knows the request writes.
 * Path → why. lib/modules.gates.test.ts checks each one still refuses a real write.
 */
export const READ_ONLY_BODY_ROUTES: Record<string, string> = {
  "/api/my-cases/import": "a dry run (dryRun: true) only matches rows and writes nothing",
};

/**
 * Null while surgery is on; otherwise the 403 `feature_off` answer with the module's sentence
 * (org-modules plan, D10). For the routes that decide after reading the body, and the command
 * line's case routes, which have their own key check instead of `gate()`.
 */
export async function surgeryOffResponse(viewer?: { demoSpace?: string | null } | null): Promise<NextResponse | null> {
  const off = await moduleOffRefusal(SURGERY_MODULE, viewer);
  return off ? NextResponse.json(off, { status: 403 }) : null;
}

/**
 * A signed-in, approved account (verifySessionFromRequest refuses the rest). A request that
 * changes something also needs the surgery module on (organization modules seam,
 * lib/modules.ts): off, 403 `feature_off` with the module's sentence (org-modules plan, D10).
 * The routes in READ_ONLY_BODY_ROUTES are let past here and ask after reading their body.
 */
export async function gate(request: Request): Promise<Gate> {
  const session = await verifySessionFromRequest(request);
  if (!session) return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (!READS.has((request.method ?? "GET").toUpperCase()) && !readOnlyBody(request)) {
    const off = await moduleOffRefusal(SURGERY_MODULE, session);
    if (off) return { ok: false, response: NextResponse.json(off, { status: 403 }) };
  }
  return { ok: true, session };
}

function readOnlyBody(request: Request): boolean {
  if ((request.method ?? "").toUpperCase() !== "POST") return false;
  let path: string;
  try {
    path = new URL(request.url).pathname.replace(/\/+$/, "");
  } catch {
    return false;
  }
  return Object.prototype.hasOwnProperty.call(READ_ONLY_BODY_ROUTES, path);
}

/** The account's name as it is written onto rows (assignments, drafts, publications). */
export function sessionName(session: UserSession): string {
  const name = [session.firstName, session.lastName].filter(Boolean).join(" ").trim();
  return name || session.email || "Someone";
}

/**
 * A route body: gate, run, answer. `run` throws MyCasesError for every refusal; anything else is
 * a 500 with the error's kind only in the log.
 */
export async function withMyCasesSession(
  request: Request,
  label: string,
  run: (session: UserSession) => Promise<NextResponse>,
): Promise<NextResponse> {
  const g = await gate(request);
  if (!g.ok) return g.response;
  try {
    return await run(g.session);
  } catch (error) {
    return errorResponse(error, label);
  }
}

export const ok = (body: unknown, status = 200) => NextResponse.json(body, { status });
