// Sending an admin notification (POST /api/notifications/admin) to roles that have no
// accounts: the route answers 400 with the reason and saves and sends nothing, instead of a
// 200 the screen reads as "sent". The web form shows the route's reason.
import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as schemaModule from "@/db/schema";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";

const ADMIN = {
  isAuth: true,
  userId: "aaaaaaaa-0000-4000-8000-0000000000a1",
  email: "admin@example.test",
  firstName: "Ada",
  lastName: "Admin",
  accountType: "Triage",
  isAdmin: true,
  doctorSpecialty: [],
};

let people: { id: string; firstName: string; authorized?: boolean | null }[] = [];
const fake = routeDb({
  answer(table, params) {
    if (table !== "users") return [];
    // The route's read names `authorized = true` as a bound value when it asks for approved
    // accounts only; model the database's answer either way.
    const approvedOnly = params.includes(true);
    return people.filter((p) => !approvedOnly || p.authorized === true);
  },
  answerWrite(w) {
    return w.table === "admin_notifications" && w.op === "insert" ? [{ id: "n1" }] : [];
  },
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => ADMIN);
mock.module("@/lib/dal", () => dal.module);

const realConsole = { log: console.log, error: console.error };
beforeEach(() => {
  fake.reset();
  console.log = () => {};
  console.error = () => {};
});
afterAll(() => {
  Object.assign(console, realConsole);
  fake.handOver();
  dal.handOver();
});

async function post(body: unknown) {
  const { NextRequest } = await import("next/server");
  const mod = await import("@/app/api/notifications/admin/route");
  const res: Response = await mod.POST(
    new NextRequest("http://localhost:3456/api/notifications/admin", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
    }),
  );
  return res;
}

describe("admin notification to roles with nobody in them", () => {
  test("is a 400 with the reason, and nothing is saved (so nothing is sent)", async () => {
    people = [];
    const res = await post({ message: "Clinic closed Friday", type: "announcement", notifyTriage: true });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error?: string; reason?: string };
    expect(body.error).toBe("No users found for the selected roles.");
    expect(body.reason).toBe("no_recipients");
    expect(fake.writes).toEqual([]);
  });

  test("pending and denied accounts don't count: nobody approved is the same 400", async () => {
    people = [
      { id: "aaaaaaaa-0000-4000-8000-0000000000c1", firstName: "Pending", authorized: null },
      { id: "aaaaaaaa-0000-4000-8000-0000000000c2", firstName: "Denied", authorized: false },
    ];
    const res = await post({ message: "Clinic closed Friday", type: "announcement", notifyTriage: true });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { reason?: string }).reason).toBe("no_recipients");
    expect(fake.writes).toEqual([]);
  });
});

describe("the web form's error text", () => {
  test("is the route's reason when it gives one", async () => {
    const { sendFailureText } = await import(
      "@/components/adminDashboard/sections/notifications/adminNotificationSend"
    );
    const res = Response.json({ error: "No users found for the selected roles." }, { status: 400 });
    expect(await sendFailureText(res)).toBe("No users found for the selected roles.");
  });

  test("falls back to a plain sentence when the answer has no reason", async () => {
    const { sendFailureText } = await import(
      "@/components/adminDashboard/sections/notifications/adminNotificationSend"
    );
    expect(await sendFailureText(new Response("oops", { status: 502 }))).toBe("Failed to send notification.");
  });
});
