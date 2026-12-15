import { describe, expect, test } from "bun:test";
import { expiryNotice, handOverNotice, maybeCheckExpiryAfterTick, resetTickExpiryCheck } from "./notices";

const KEY = { id: "0b6e1c2a-0000-4000-8000-0000000000aa", name: "backup host", expiresAt: new Date("2027-03-14T09:00:00Z") };

describe("expiry notices (CD15)", () => {
  test("one text per stage, naming the key and the date only", () => {
    expect(expiryNotice(KEY, 1).message).toBe(
      'Command-line key "backup host" expires in 7 days, on 14 Mar 2027. Make a new key in Data exchange and run firstline login again on that machine.',
    );
    expect(expiryNotice(KEY, 2).message).toContain("in 3 days");
    expect(expiryNotice(KEY, 3).message).toContain("within 24 hours");
    expect(expiryNotice(KEY, 4).message).toContain("expired on 14 Mar 2027");
    expect(expiryNotice(KEY, 4).title).toBe("Command-line key expired");
    expect(expiryNotice(KEY, 1).sourceId).toBe(KEY.id);
  });

  test("after ticks: at most once a day per process", async () => {
    resetTickExpiryCheck();
    let runs = 0;
    const run = async () => void runs++;
    const t0 = new Date("2027-03-01T00:00:00Z");
    const hour = 60 * 60_000;
    expect(await maybeCheckExpiryAfterTick(t0, run)).toBe(true);
    expect(await maybeCheckExpiryAfterTick(new Date(t0.getTime() + 15_000), run)).toBe(false);
    expect(await maybeCheckExpiryAfterTick(new Date(t0.getTime() + hour), run)).toBe(false);
    expect(await maybeCheckExpiryAfterTick(new Date(t0.getTime() + 24 * hour - 1), run)).toBe(false);
    expect(await maybeCheckExpiryAfterTick(new Date(t0.getTime() + 24 * hour), run)).toBe(true);
    expect(runs).toBe(2);
    resetTickExpiryCheck();
  });

  test("a failing check doesn't throw into the tick", async () => {
    resetTickExpiryCheck();
    const orig = console.error;
    console.error = () => {};
    try {
      expect(await maybeCheckExpiryAfterTick(new Date(), async () => Promise.reject(new Error("db down")))).toBe(true);
    } finally {
      console.error = orig;
      resetTickExpiryCheck();
    }
  });
});

describe("hand-over notice (CD16)", () => {
  const job = (kind: "import_file" | "pull", n: number) => ({
    id: "1c4e1c2a-0000-4000-8000-0000000000bb",
    kind,
    report: { byType: {}, possibleDuplicates: Array.from({ length: n }, (_, i) => ({ incomingKey: `p${i}` })) },
  });
  test("counts and the key name only", () => {
    expect(handOverNotice(job("import_file", 2), "backup host").message).toBe(
      "An import from the command line (backup host) is waiting: 2 possible duplicates to decide in Data exchange.",
    );
    expect(handOverNotice(job("pull", 1), "nightly").message).toBe(
      "A pull from OpenEMR from the command line (nightly) is waiting: 1 possible duplicate to decide in Data exchange.",
    );
    expect(handOverNotice(job("pull", 1), null).title).toBe("Pull waiting for an admin");
  });
  test("left by a web admin: their name, and not sent to them", () => {
    const n = handOverNotice(job("import_file", 2), { admin: { userId: "u-1", name: "Amira Haddad" } });
    expect(n.message).toBe(
      "An import is waiting: 2 possible duplicates to decide in Data exchange. Amira Haddad left it for another admin.",
    );
    expect(n.excludeUserIds).toEqual(["u-1"]);
    expect(n.title).toBe("Import waiting for an admin");
    expect(handOverNotice(job("pull", 0), { admin: { userId: "u-2", name: null } }).message).toBe(
      "A pull from OpenEMR is waiting: its preview is ready to review in Data exchange. An admin left it for another admin.",
    );
    expect(handOverNotice(job("pull", 1), { keyName: "nightly" }).excludeUserIds).toBeUndefined();
  });
});
