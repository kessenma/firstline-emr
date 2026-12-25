// apps/web/lib/push/wellKnown.test.ts
// GET /.well-known/firstline-push/<token>: the token while its challenge is open, 404 otherwise.
import { describe, expect, test } from "bun:test";
import { answerChallenge } from "./wellKnown";

const TOKEN = "abcdef0123456789abcdef0123456789";

describe("answerChallenge", () => {
  test("open challenge, right token: 200, the token as plain text, not cached", async () => {
    const res = await answerChallenge(TOKEN, async () => TOKEN);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(TOKEN);
    expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  test("another token, no open challenge (none or expired), odd tokens, a failing lookup: 404", async () => {
    expect((await answerChallenge("ffffffff0123456789abcdef01234567", async () => TOKEN)).status).toBe(404);
    expect((await answerChallenge(TOKEN, async () => null)).status).toBe(404);
    expect((await answerChallenge("../etc", async () => TOKEN)).status).toBe(404);
    expect((await answerChallenge("short", async () => "short")).status).toBe(404);
    const failing = await answerChallenge(TOKEN, async () => {
      throw new Error("db down");
    });
    expect(failing.status).toBe(404);
    expect(await failing.text()).not.toContain(TOKEN);
  });

  test("a lookup is not made for a token that can't be one", async () => {
    let asked = 0;
    await answerChallenge("x".repeat(500), async () => {
      asked += 1;
      return null;
    });
    expect(asked).toBe(0);
  });
});
