// A password reset (by emailed code or by an admin's link) ends the account's
// phone sessions and its web sessions: both version numbers go up in the same
// update that stores the new password.
import { beforeAll, describe, expect, mock, test } from "bun:test";

const sets: Record<string, unknown>[] = [];
const fakeDb = {
  update: () => ({
    set: (values: Record<string, unknown>) => {
      sets.push(values);
      return { where: () => ({ returning: async () => [{ id: "x" }] }) };
    },
  }),
};
mock.module("@/db", () => ({ pool: {}, db: fakeDb }));
mock.module("@/db/connection", () => ({ pool: {}, db: fakeDb }));

let helpers: typeof import("./auth-db-helpers");
beforeAll(async () => {
  helpers = await import("./auth-db-helpers");
});

describe("password resets end sessions", () => {
  test("reset by emailed code", async () => {
    sets.length = 0;
    expect(await helpers.resetPasswordWithCode("noor@example.test", "made-up-hash")).toBe(true);
    expect(Object.keys(sets[0])).toEqual(expect.arrayContaining(["password", "tokenVersion", "webSessionVersion"]));
  });

  test("reset by an admin's link", async () => {
    sets.length = 0;
    expect(await helpers.resetPasswordWithLink("made-up-link", "made-up-hash")).toBe(true);
    expect(Object.keys(sets[0])).toEqual(expect.arrayContaining(["password", "tokenVersion", "webSessionVersion"]));
  });
});
