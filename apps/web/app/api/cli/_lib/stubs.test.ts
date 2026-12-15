import { describe, expect, test } from "bun:test";
import { NOT_YET_MESSAGE } from "./notYet";
import { CLI_TOKEN_REQUIRED } from "@/lib/cli/keys/http";

// P8-0 shipped every command-line route as a 501 stub. P8-A built pair, token and keys/self; info
// stays a stub until P8-E. None of the answers below reads the database.
describe("command-line routes without a valid request", () => {
  test("GET /api/cli/info still answers 501 (P8-E)", async () => {
    const res = await (await import("../info/route")).GET();
    expect(res.status).toBe(501);
    expect(await res.json()).toEqual({ error: NOT_YET_MESSAGE });
  });

  test("POST /api/cli/pair refuses a body that isn't JSON", async () => {
    const res = await (await import("../pair/route")).POST(
      new Request("http://localhost/api/cli/pair", { method: "POST", body: "code=K7QM" }),
    );
    expect(res.status).toBe(400);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  test("POST /api/cli/token wants a form", async () => {
    const res = await (await import("../token/route")).POST(
      new Request("http://localhost/api/cli/token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_request");
  });

  for (const method of ["GET", "DELETE"] as const) {
    test(`${method} /api/cli/keys/self needs a CLI token; a session bearer doesn't count`, async () => {
      const mod = await import("../keys/self/route");
      for (const authorization of [undefined, "Bearer eyJ.mobile.token"]) {
        const res = await mod[method](
          new Request("http://localhost/api/cli/keys/self", { method, headers: authorization ? { authorization } : {} }),
        );
        expect(res.status).toBe(401);
        expect((await res.json()).error).toBe(CLI_TOKEN_REQUIRED);
      }
    });
  }
});
