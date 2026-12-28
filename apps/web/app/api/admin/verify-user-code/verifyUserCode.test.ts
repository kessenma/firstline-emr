// The invitation code step (/api/admin/verify-user-code) with a stand-in database: until the
// code is right, every address gets the answer of a wrong code (with an invitation or without,
// used or not, expired or not); the invitation's state is told only after the right code.
//
// No database: "@/db" is a recorder that answers with the invited rows below.

import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { join } from "node:path";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";

type Row = {
  id: string;
  email: string;
  accountConfirmed: boolean;
  verificationCode: string | null;
  verificationCodeExpiry: Date | null;
  confirmationToken: string | null;
};

const hour = 60 * 60 * 1000;
let rows: Row[] = [];

const fake = routeDb({
  answer(table, params) {
    if (table !== "users") return [];
    return rows.filter((r) => params.includes(r.email)).map((r) => ({ ...r }));
  },
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);

let verify: (body: unknown) => Promise<{ status: number; body: unknown }>;
let clearLimits: () => void;

beforeAll(async () => {
  const { NextRequest } = await import("next/server");
  // This file's own copy of the route (another file may have loaded it under its own stand-in).
  const route = await import(`${join(import.meta.dir, "route.ts")}?answers`);
  verify = async (body) => {
    const res: Response = await route.POST(
      new NextRequest("http://localhost/api/admin/verify-user-code", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
    return { status: res.status, body: await res.json() };
  };
  // Wrong codes are counted in memory here (lib/signInLimits.ts).
  const limits = await import("@/lib/signInLimits");
  const store = limits.memorySignInLimitStore();
  limits._useSignInLimitStore(store);
  clearLimits = () => store.rows.clear();
});

afterAll(async () => {
  (await import("@/lib/signInLimits"))._useSignInLimitStore(null);
  fake.handOver();
});

beforeEach(() => {
  clearLimits();
  fake.reset();
  rows = [
    { id: "u-invited", email: "invited@example.test", accountConfirmed: false, verificationCode: "ab12cd", verificationCodeExpiry: new Date(Date.now() + hour), confirmationToken: "made-up-invite-1" },
    { id: "u-late", email: "late@example.test", accountConfirmed: false, verificationCode: "ef34ab", verificationCodeExpiry: new Date(Date.now() - hour), confirmationToken: "made-up-invite-2" },
    { id: "u-used", email: "used@example.test", accountConfirmed: true, verificationCode: "cd56ef", verificationCodeExpiry: new Date(Date.now() + hour), confirmationToken: null },
    { id: "u-member", email: "member@example.test", accountConfirmed: true, verificationCode: null, verificationCodeExpiry: null, confirmationToken: null },
  ];
});

const WRONG = { status: 401, body: { success: false, error: "Invalid verification code" } };

describe("the invitation code step", () => {
  test("a wrong code gets the same answer for every address", async () => {
    for (const email of ["nobody@example.test", "invited@example.test", "late@example.test", "used@example.test", "member@example.test"]) {
      expect(await verify({ email, verificationCode: "zz99zz" })).toEqual(WRONG);
    }
    expect(fake.writes).toEqual([]);
  });

  test("the right code of an expired invitation says it expired", async () => {
    const res = await verify({ email: "late@example.test", verificationCode: "ef34ab" });
    expect(res.status).toBe(401);
    expect((res.body as { error: string }).error).toContain("expired");
    expect(fake.writes).toEqual([]);
  });

  test("the right code of a used invitation says it was used", async () => {
    const res = await verify({ email: "used@example.test", verificationCode: "cd56ef" });
    expect(res.status).toBe(401);
    expect((res.body as { error: string }).error).toContain("already been used");
  });

  test("the right code of a waiting invitation goes on to the form", async () => {
    const res = await verify({ email: "invited@example.test", verificationCode: "ab12cd" });
    expect(res).toEqual({ status: 200, body: { success: true, confirmationToken: "made-up-invite-1" } });
    expect(fake.writes.map((w) => `${w.op} ${w.table}`)).toEqual(["update users"]);
  });
});
