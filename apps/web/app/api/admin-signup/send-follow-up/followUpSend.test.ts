// apps/web/app/api/admin-signup/send-follow-up/followUpSend.test.ts
//
// POST /api/admin-signup/send-follow-up counts a follow-up (a user_follow_up_emails row) and
// moves "Email sent" (users.email_sent_date) only when the email really went out. When the mail
// service refuses, the route answers 500, records nothing, and puts the earlier link and code
// back, so the email the person already has still works.
//
// No database and no mail service: "@/db" is a recorder and fetch is replaced.

import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";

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
const EARLIER = {
  confirmationToken: "earlier-link",
  confirmationTokenExpiry: new Date("2026-12-20T10:00:00Z"),
  verificationCode: "EARLY1",
  verificationCodeExpiry: new Date("2026-12-20T10:00:00Z"),
  tokenSessionExpiry: null,
};
const PERSON = {
  id: "aaaaaaaa-0000-4000-8000-0000000000b2",
  email: "pat@example.test",
  firstName: "Pat",
  lastName: "Person",
  accountType: "Triage",
  isAdminCreated: true,
  accountConfirmed: false,
  emailSentDate: new Date("2026-12-19T10:00:00Z"),
  ...EARLIER,
};

const fake = routeDb({
  answer(table) {
    return table === "users" ? [{ ...PERSON }] : [];
  },
  answerWrite(w) {
    return w.table === "users" ? [{ ...PERSON }] : [];
  },
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => ADMIN);
mock.module("@/lib/dal", () => dal.module);

const realConsole = { log: console.log, error: console.error, info: console.info };
const realFetch = globalThis.fetch;
const savedEnv = { key: process.env.RESEND_API_KEY, demo: process.env.DEMO_MODE };
let mailServiceUp = true;
let sent = 0;

afterAll(() => {
  Object.assign(console, realConsole);
  globalThis.fetch = realFetch;
  process.env.RESEND_API_KEY = savedEnv.key;
  process.env.DEMO_MODE = savedEnv.demo;
  fake.handOver();
  dal.handOver();
});

beforeEach(() => {
  fake.reset();
  sent = 0;
  console.log = () => {};
  console.error = () => {};
  console.info = () => {};
  process.env.RESEND_API_KEY = "re_test";
  process.env.DEMO_MODE = "";
  globalThis.fetch = (async () => {
    if (!mailServiceUp) {
      return Response.json(
        { name: "internal_server_error", message: "Mail service unavailable", statusCode: 500 },
        { status: 500 },
      );
    }
    sent += 1;
    return Response.json({ id: "recorded" });
  }) as typeof fetch;
});

async function sendFollowUp(): Promise<number> {
  const { NextRequest } = await import("next/server");
  const { POST } = await import("@/app/api/admin-signup/send-follow-up/route");
  const res = await POST(
    new NextRequest("http://localhost:3456/api/admin-signup/send-follow-up", {
      method: "POST",
      body: JSON.stringify({ userId: PERSON.id }),
      headers: { "content-type": "application/json" },
    }),
  );
  return res.status;
}

const userUpdates = () =>
  fake.writes
    .filter((w) => w.table === "users" && w.op === "update")
    .map((w) => w.values as Record<string, unknown>);
const followUpRows = () =>
  fake.writes.filter((w) => w.table === "user_follow_up_emails" && w.op === "insert");

describe("send follow-up", () => {
  test("a sent email counts a follow-up and moves 'Email sent'", async () => {
    mailServiceUp = true;
    expect(await sendFollowUp()).toBe(200);
    expect(sent).toBe(1);
    expect(followUpRows()).toHaveLength(1);
    expect(userUpdates().some((v) => v.emailSentDate instanceof Date)).toBe(true);
  });

  test("a failed send answers 500, counts nothing and keeps 'Email sent' as it was", async () => {
    mailServiceUp = false;
    expect(await sendFollowUp()).toBe(500);
    expect(sent).toBe(0);
    expect(followUpRows()).toHaveLength(0);
    expect(userUpdates().some((v) => "emailSentDate" in v)).toBe(false);
  });

  test("a failed send puts the earlier link and code back", async () => {
    mailServiceUp = false;
    await sendFollowUp();
    const last = userUpdates().at(-1) ?? {};
    expect(last.confirmationToken).toBe(EARLIER.confirmationToken);
    expect(last.verificationCode).toBe(EARLIER.verificationCode);
    expect(last.confirmationTokenExpiry).toEqual(EARLIER.confirmationTokenExpiry);
    expect(last.verificationCodeExpiry).toEqual(EARLIER.verificationCodeExpiry);
  });
});
