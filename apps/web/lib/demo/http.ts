// apps/web/lib/demo/http.ts
//
// Turning a refusal by one of the demo's sender guards into the answer both
// clients understand (docs/features/demo-mode-contract.md, section 3).
//
// The proxy already answers requests the demo policy blocks. This is the
// second line: a route the policy missed still reaches the guard inside the
// storage service's upload, which throws DemoBlockedError, and the route's
// catch block calls demoBlockedResponse() first so the visitor gets the plain
// 403 instead of a 500.

import { NextResponse } from "next/server";
import { demoBlockedBody } from "@firstline/shared/demo";
import { isStorageKeyRefusedError } from "@/lib/storage/storageKey";
import { isDemoBlockedError } from "./errors";

/** The contract's 403, for a route that refuses something itself on a demo. */
export function demoBlocked(): NextResponse {
  return NextResponse.json(demoBlockedBody(), { status: 403 });
}

/**
 * The contract's 403 when `error` is a DemoBlockedError, otherwise null.
 * Use it as the first lines of a catch block:
 *
 *   const blocked = demoBlockedResponse(error);
 *   if (blocked) return blocked;
 *
 * It also answers the storage service's other refusal: a server without its storage key
 * stores no file (lib/storage/storageKey.ts). Every route that stores a file already
 * answers the demo's refusal here, so that one gets its plain 503 the same way.
 */
export function demoBlockedResponse(error: unknown): NextResponse | null {
  if (isStorageKeyRefusedError(error)) {
    return NextResponse.json(error.body, { status: error.status, headers: { "Retry-After": "3600" } });
  }
  if (!isDemoBlockedError(error)) return null;
  return NextResponse.json(error.body ?? demoBlockedBody(), { status: error.status ?? 403 });
}

/**
 * Wrap a route handler so a DemoBlockedError thrown anywhere inside it (and
 * not caught there) comes out as the contract's 403. Everything else is
 * rethrown untouched.
 */
export function withDemoBlocked<Args extends unknown[]>(
  handler: (...args: Args) => Promise<Response>,
): (...args: Args) => Promise<Response> {
  return async (...args: Args) => {
    try {
      return await handler(...args);
    } catch (error) {
      const blocked = demoBlockedResponse(error);
      if (blocked) return blocked;
      throw error;
    }
  };
}
