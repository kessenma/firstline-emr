import { afterEach, describe, expect, test } from "bun:test";
import { CLI_CONTRACT } from "@firstline/shared/cli";
import { CLI_TOKEN_REQUIRED } from "@/lib/cli/keys/http";
import { cliInfo, shortCommit } from "@/lib/cli/info";

// P8-0 shipped every command-line route as a 501 stub; P8-A built pair, token and keys/self, P8-E
// info. None of the answers below reads the database.
describe("GET /api/cli/info", () => {
  const saved = { source: process.env.SOURCE_COMMIT, build: process.env.FIRSTLINE_BUILD_COMMIT };
  afterEach(() => {
    for (const [name, value] of [["SOURCE_COMMIT", saved.source], ["FIRSTLINE_BUILD_COMMIT", saved.build]] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  test("answers the contract and the short commit, no sign-in, never cached, with a Date", async () => {
    process.env.SOURCE_COMMIT = "2ea8613ec0433b2b";
    const res = await (await import("../info/route")).GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ contract: CLI_CONTRACT, commit: "2ea8613" });
    expect(res.headers.get("cache-control")).toBe("no-store");
    const date = Date.parse(res.headers.get("date") ?? "");
    expect(Math.abs(date - Date.now())).toBeLessThan(5_000);
  });

  test("the commit: SOURCE_COMMIT, else the image's build commit, else null", () => {
    expect(cliInfo({ SOURCE_COMMIT: "ABCDEF1234", FIRSTLINE_BUILD_COMMIT: "1111111" }).commit).toBe("abcdef1");
    expect(cliInfo({ SOURCE_COMMIT: "", FIRSTLINE_BUILD_COMMIT: "1234567" }).commit).toBe("1234567");
    expect(cliInfo({}).commit).toBeNull();
    expect(cliInfo({ SOURCE_COMMIT: "main" }).commit).toBeNull();
  });

  test("only hex commit ids count", () => {
    expect(shortCommit(" 2ea8613e\n")).toBe("2ea8613");
    expect(shortCommit("12345")).toBeNull();
    expect(shortCommit("not-a-commit")).toBeNull();
    expect(shortCommit(null)).toBeNull();
  });

  test("the answer holds the two fields only", () => {
    expect(Object.keys(cliInfo({ SOURCE_COMMIT: "1234567" })).sort()).toEqual(["commit", "contract"]);
  });
});

describe("command-line routes without a valid request", () => {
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
