// apps/web/lib/demo/http.test.ts
//
// A refusal by the storage guard comes out as the contract's 403, not a 500
// (docs/features/demo-mode-contract.md, section 3).
import { describe, expect, test } from "bun:test";
import { isDemoBlocked } from "@firstline/shared/demo";
import { DemoBlockedError } from "./errors";
import { demoBlocked, demoBlockedResponse, withDemoBlocked } from "./http";
import { StorageKeyRefusedError } from "@/lib/storage/storageKey";

describe("demoBlockedResponse", () => {
  test("a DemoBlockedError becomes the 403 both clients understand", async () => {
    const response = demoBlockedResponse(new DemoBlockedError("upload"));
    expect(response).not.toBeNull();
    expect(response!.status).toBe(403);
    const body = await response!.json();
    expect(body).toEqual({ error: "Not available in the demo", demo: true, code: "demo_blocked" });
    expect(isDemoBlocked(response!.status, body)).toBe(true);
    // What the guard was doing is for the logs, never for the client.
    expect(JSON.stringify(body)).not.toContain("upload");
  });

  test("recognised by name too, for a copy of the class from another bundle", () => {
    const foreign = Object.assign(new Error("Not available in the demo"), {
      name: "DemoBlockedError",
    });
    expect(demoBlockedResponse(foreign)?.status).toBe(403);
  });

  test("any other error is not its business", () => {
    expect(demoBlockedResponse(new Error("storage is down"))).toBeNull();
    expect(demoBlockedResponse("Not available in the demo")).toBeNull();
    expect(demoBlockedResponse(null)).toBeNull();
    expect(demoBlockedResponse({ status: 403, demo: true })).toBeNull();
  });

  test("demoBlocked() is the same answer, for a route that refuses by itself", async () => {
    const response = demoBlocked();
    expect(response.status).toBe(403);
    expect(isDemoBlocked(403, await response.json())).toBe(true);
  });

  test("a server without its storage key answers 503 with what to do, not the demo's answer", async () => {
    const response = demoBlockedResponse(new StorageKeyRefusedError("no FIRSTLINE_STORAGE_KEY"));
    expect(response?.status).toBe(503);
    const body = await response!.json();
    expect(body.error).toContain("FIRSTLINE_STORAGE_KEY");
    expect(body.storageKeyMissing).toBe(true);
    expect(isDemoBlocked(503, body)).toBe(false);
  });
});

describe("withDemoBlocked", () => {
  test("turns an uncaught DemoBlockedError into the 403", async () => {
    const handler = withDemoBlocked(async () => {
      throw new DemoBlockedError("upload");
    });
    const response = await handler();
    expect(response.status).toBe(403);
    expect(isDemoBlocked(403, await response.json())).toBe(true);
  });

  test("passes answers and other errors through untouched", async () => {
    const fine = withDemoBlocked(async (n: number) => Response.json({ n }));
    expect(await (await fine(7)).json()).toEqual({ n: 7 });
    const broken = withDemoBlocked(async () => {
      throw new Error("storage is down");
    });
    await expect(broken()).rejects.toThrow("storage is down");
  });
});
