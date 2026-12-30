// apps/web/lib/testAccounts/http.ts
//
// The three test-account routes' handlers (app/api/cli/test-accounts). In order, each request
// meets:
//   1. the switch: off → the answer an address without a route gets (noRoute.ts), for every
//      method and every caller, before anything about the caller is looked at.
//   2. the caller: a command-line token of an admin's key that holds TEST_ACCOUNTS_SCOPE
//      (withCli); a session doesn't count, and neither does a key that only exports.
//   3. the request's shape and the ceilings (recipe.ts, create.ts).
// Answers are never cached. Nothing here logs a password or a token.

import { NextResponse } from "next/server";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";
import {
  TEST_ACCOUNTS_SCOPE,
  isTestAccountEmail,
  isTestAccountLabel,
  type TestAccountsListResponse,
  type TestAccountsRemoveResponse,
  type TestAccountsRotateResponse,
  type TestAccountsStatusResponse,
} from "@firstline/shared/test-accounts";
import { NO_STORE, readSmallJson, withCli, type WithCliDeps } from "@/lib/cli/keys/http";
import type { VerifiedCli } from "@/lib/cli/keys/store";
import { cliServerUrl } from "@/lib/cli/serverAddress";
import { createResponse, createTestAccounts, refuseTestAccountCaller, TestAccountsRefusal, type Caller, type TestAccountsDb } from "./create";
import { listTestAccounts } from "./list";
import { testAccountsOverview } from "./overview";
import { answerAsNoRoute } from "./noRoute";
import { planFromRequest } from "./recipe";
import { removeTestAccounts, type RemoveWhich } from "./remove";
import { rotateTestAccounts, type RotateWhich } from "./rotate";
import { testAccountsOn } from "./switch";

export interface TestAccountsDeps {
  on: () => boolean;
  db: () => Promise<TestAccountsDb>;
  verify?: WithCliDeps["verify"];
  /** The chart rule's answer for one account and patient: the reason, or null for "may not". */
  reach: (account: { id: string; email: string; kind: string; admin: boolean; held: string[] }, patientId: string) => Promise<string | null>;
  deleteFile: (key: string) => Promise<boolean>;
  now: () => Date;
  /** The answer while the feature is off. */
  noRoute: (request: Request) => Promise<Response>;
}

const defaults: TestAccountsDeps = {
  on: testAccountsOn,
  noRoute: (request) => answerAsNoRoute(request),
  db: async () => (await import("@/db")).db,
  reach: async (account, patientId) => {
    const { checkChartAccess } = await import("@/lib/patient/chartAccessDb");
    const check = await checkChartAccess(
      {
        isAuth: true,
        userId: account.id,
        email: account.email,
        accountType: account.kind === "clinician" ? CLINICIAN : TRIAGE,
        isAdmin: account.admin,
        doctorSpecialty: account.held,
        demoSpace: null,
      },
      patientId,
    );
    return check.status === "allowed" ? check.reason : null;
  },
  deleteFile: async (key) => {
    const { storageService } = await import("@/lib/storage");
    return storageService.deleteObject(key);
  },
  now: () => new Date(),
};

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return NextResponse.json(body, { status, headers: { ...NO_STORE, ...headers } });
}

/**
 * A method the route has no use for. Off: the answer of an address without a route, like every
 * other request (without this Next would answer 405, which only a real route does). On: 405.
 */
export async function otherMethod(request: Request, allow: string, deps: Partial<TestAccountsDeps> = {}): Promise<Response> {
  const d = { ...defaults, ...deps };
  if (!d.on()) return d.noRoute(request);
  return json({ error: "Method not allowed" }, 405, { Allow: allow });
}

async function guarded(
  request: Request,
  deps: Partial<TestAccountsDeps>,
  handler: (caller: VerifiedCli, d: TestAccountsDeps) => Promise<Response>,
): Promise<Response> {
  const d = { ...defaults, ...deps };
  if (!d.on()) return d.noRoute(request);
  return withCli(
    request,
    TEST_ACCOUNTS_SCOPE,
    async (caller) => {
      try {
        return await handler(caller, d);
      } catch (err) {
        if (err instanceof TestAccountsRefusal) {
          return json({ error: err.message }, err.status, err.retryAfterSeconds ? { "Retry-After": String(err.retryAfterSeconds) } : {});
        }
        throw err;
      }
    },
    d.verify ? { verify: d.verify } : {},
  );
}

export function listRoute(request: Request, deps: Partial<TestAccountsDeps> = {}): Promise<Response> {
  return guarded(request, deps, async (caller, d) => {
    const database = await d.db();
    await refuseTestAccountCaller(database, caller.userId, "list");
    const body: TestAccountsListResponse = { server: cliServerUrl(), sets: await listTestAccounts(database, d.now(), caller.userId) };
    return json(body);
  });
}

export function createRoute(request: Request, deps: Partial<TestAccountsDeps> = {}): Promise<Response> {
  return guarded(request, deps, async (caller, d) => {
    const planned = planFromRequest(await readSmallJson(request));
    if (!planned.ok) return json({ error: planned.error }, 400);
    const outcome = await createTestAccounts(await d.db(), callerOf(caller), planned.plan, { now: d.now() });
    return json(await createResponse(outcome, cliServerUrl(), d.reach), 201);
  });
}

function whichFrom(body: unknown): RemoveWhich | string {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "Send a JSON object.";
  const b = body as Record<string, unknown>;
  const unknown = Object.keys(b).filter((k) => !["label", "expired", "all", "others"].includes(k));
  if (unknown.length) return `Unknown field: ${unknown.join(", ")}.`;
  if (b.others !== undefined && typeof b.others !== "boolean") return "others is true or false.";
  const others = b.others === true ? { others: true } : {};
  const given = [b.label !== undefined, b.expired === true, b.all === true].filter(Boolean).length;
  if (given !== 1) return "Say what to remove: exactly one of label, expired or all.";
  if (b.label !== undefined) return isTestAccountLabel(b.label) ? { label: b.label, ...others } : "That isn't a label.";
  return b.expired === true ? { expired: true, ...others } : { all: true, ...others };
}

/** The asking admin and the key they came through, as the sets record them. */
function callerOf(caller: VerifiedCli): Caller {
  return { userId: caller.userId, keyId: caller.keyId, keyName: caller.keyName };
}

/** Deletes the stored files of removed rows, after the rows are gone for good. */
export async function deleteRemovedFiles(fileKeys: string[], deleteFile: TestAccountsDeps["deleteFile"]): Promise<{ deleted: number; failed: number }> {
  const files = { deleted: 0, failed: 0 };
  // A value that is a web address isn't ours.
  for (const key of new Set(fileKeys)) {
    if (/^https?:/i.test(key)) continue;
    try {
      if (await deleteFile(key)) files.deleted++;
      else files.failed++;
    } catch {
      files.failed++;
    }
  }
  return files;
}

export function removeRoute(request: Request, deps: Partial<TestAccountsDeps> = {}): Promise<Response> {
  return guarded(request, deps, async (caller, d) => {
    const which = whichFrom(await readSmallJson(request));
    if (typeof which === "string") return json({ error: which }, 400);
    const { fileKeys, ...outcome } = await removeTestAccounts(await d.db(), callerOf(caller), which, { now: d.now() });
    const body: TestAccountsRemoveResponse = { ...outcome, files: await deleteRemovedFiles(fileKeys, d.deleteFile) };
    return json(body);
  });
}

/**
 * Counts and warnings, for `firstline test-accounts status`. Answered only where the switch is
 * on: off, this address answers like any other without a route, so the command can say "off,
 * as far as can be told from outside" and no more.
 */
export function statusRoute(request: Request, deps: Partial<TestAccountsDeps> = {}): Promise<Response> {
  return guarded(request, deps, async (caller, d) => {
    const database = await d.db();
    await refuseTestAccountCaller(database, caller.userId, "look at");
    const body: TestAccountsStatusResponse = (await testAccountsOverview(database, d.now(), caller.userId)).status;
    return json(body);
  });
}

function rotateFrom(body: unknown): RotateWhich | string {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "Send a JSON object.";
  const b = body as Record<string, unknown>;
  const unknown = Object.keys(b).filter((k) => !["label", "emails", "others"].includes(k));
  if (unknown.length) return `Unknown field: ${unknown.join(", ")}.`;
  if (!isTestAccountLabel(b.label)) return "Say which set: label.";
  if (b.others !== undefined && typeof b.others !== "boolean") return "others is true or false.";
  if (b.emails !== undefined) {
    const ok = Array.isArray(b.emails) && b.emails.length > 0 && b.emails.length <= 30 && b.emails.every((e) => typeof e === "string" && e.length <= 200 && isTestAccountEmail(e));
    if (!ok) return "emails is a list of test account addresses of the set.";
  }
  return { label: b.label, ...(b.emails ? { emails: b.emails as string[] } : {}), ...(b.others === true ? { others: true } : {}) };
}

/** New passwords for a set. With create, the only answer that carries passwords. */
export function rotateRoute(request: Request, deps: Partial<TestAccountsDeps> = {}): Promise<Response> {
  return guarded(request, deps, async (caller, d) => {
    const which = rotateFrom(await readSmallJson(request));
    if (typeof which === "string") return json({ error: which }, 400);
    const outcome = await rotateTestAccounts(await d.db(), callerOf(caller), which, { now: d.now() });
    const body: TestAccountsRotateResponse = { server: cliServerUrl(), ...outcome };
    return json(body);
  });
}
