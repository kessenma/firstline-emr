// A password reset (by emailed code or by an admin's link) ends the account's
// phone sessions and its web sessions: both version numbers go up in the same
// update that stores the new password, and the account's staff sessions end
// after it (lib/sessions/, sessions plan D10).
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";

const NOOR = "abababab-1111-4111-8111-111111111111";
const SAMI = "cdcdcdcd-2222-4222-8222-222222222222";
const sets: Record<string, unknown>[] = [];
const fakeDb = {
  update: () => ({
    set: (values: Record<string, unknown>) => {
      sets.push(values);
      return { where: () => Object.assign(Promise.resolve(), { returning: async () => [{ id: NOOR }] }) };
    },
  }),
};
mock.module("@/db", () => ({ pool: {}, db: fakeDb }));
mock.module("@/db/connection", () => ({ pool: {}, db: fakeDb }));

let helpers: typeof import("./auth-db-helpers");
let sessions: typeof import("./testing/sessionTokens");
beforeAll(async () => {
  helpers = await import("./auth-db-helpers");
  sessions = await import("./testing/sessionTokens");
});
afterAll(() => sessions.stopTestSessions());

/** NOOR's sessions (a phone and a browser) and one of someone else's. */
function openSessions() {
  sessions.testSessionStore().rows.clear();
  return {
    phone: sessions.testSessionId(NOOR, "phone"),
    web: sessions.testSessionId(NOOR, "web"),
    other: sessions.testSessionId(SAMI, "phone"),
  };
}
const row = (id: string) => sessions.testSessionStore().rows.get(id)!;

describe("password resets end sessions", () => {
  test("reset by emailed code", async () => {
    sets.length = 0;
    const s = openSessions();
    expect(await helpers.resetPasswordWithCode("noor@example.test", "made-up-hash")).toBe(true);
    expect(Object.keys(sets[0])).toEqual(expect.arrayContaining(["password", "tokenVersion", "webSessionVersion"]));
    expect(row(s.phone).endReason).toBe("ended_by_you");
    expect(row(s.web).endReason).toBe("ended_by_you");
    expect(row(s.other).endedAt).toBeNull();
  });

  test("reset by an admin's link", async () => {
    sets.length = 0;
    const s = openSessions();
    expect(await helpers.resetPasswordWithLink("made-up-link", "made-up-hash")).toBe(true);
    expect(Object.keys(sets[0])).toEqual(expect.arrayContaining(["password", "tokenVersion", "webSessionVersion"]));
    expect(row(s.phone).endReason).toBe("ended_by_you");
    expect(row(s.web).endReason).toBe("ended_by_you");
    expect(row(s.other).endedAt).toBeNull();
  });

  test("a new password set by id ends that account's sessions too", async () => {
    const s = openSessions();
    await helpers.updateUserPassword(NOOR, "made-up-hash");
    expect(row(s.phone).endReason).toBe("ended_by_you");
    expect(row(s.other).endedAt).toBeNull();
  });

  test("when the sessions can't be ended the reset still stands (the versions refuse the tokens)", async () => {
    openSessions();
    const store = sessions.testSessionStore();
    const endForUsers = store.endForUsers;
    store.endForUsers = async () => {
      throw new Error("connection refused");
    };
    const original = console.error;
    const errors: string[] = [];
    console.error = (...args: unknown[]) => errors.push(args.map(String).join(" "));
    try {
      expect(await helpers.resetPasswordWithCode("noor@example.test", "made-up-hash")).toBe(true);
    } finally {
      console.error = original;
      store.endForUsers = endForUsers;
    }
    expect(errors).toEqual(["[sessions] could not end sessions: Error"]);
  });
});
