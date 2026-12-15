import { describe, expect, test } from "bun:test";
import { NOT_YET_MESSAGE } from "./notYet";

// P8-0: every command-line route answers 501 until its package builds it, and reads nothing.
const routes: Array<[string, () => Promise<Response>]> = [
  ["GET /api/cli/info", async () => (await import("../info/route")).GET()],
  ["POST /api/cli/pair", async () => (await import("../pair/route")).POST()],
  ["POST /api/cli/token", async () => (await import("../token/route")).POST()],
  ["GET /api/cli/keys/self", async () => (await import("../keys/self/route")).GET()],
  ["DELETE /api/cli/keys/self", async () => (await import("../keys/self/route")).DELETE()],
];

describe("command-line route stubs", () => {
  for (const [name, call] of routes) {
    test(`${name} answers 501`, async () => {
      const res = await call();
      expect(res.status).toBe(501);
      expect(await res.json()).toEqual({ error: NOT_YET_MESSAGE });
    });
  }
});
