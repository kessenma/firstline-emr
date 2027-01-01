// Denial closes every way in (lib/account/denyAccounts.ts), and outside
// notices go to approved accounts only, saying no more about a patient than
// the organisation's push detail level allows (lib/delivery/index.ts; admin
// Privacy Settings, not the staff bot's Telegram level).
//
// No database: "@/db" is a recorder. Push is on (env) and its sender's way out to the push
// gateway is a recorder too (lib/push/runtime.ts setGatewaySenderForTests).

import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb, type RecordedWrite } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { PUSH_OPEN_APP_BODY, pushNoticeContent } from "@firstline/shared/staff-bot";
import { GatewaySender } from "@/lib/push/sender";
import type { GatewayRequest } from "@/lib/push/wire";

const ADMIN = { isAuth: true, userId: "aaaaaaaa-0000-4000-8000-000000000009", email: "admin@example.test", accountType: "Triage", isAdmin: true, doctorSpecialty: [] };
const DENIED = "bbbbbbbb-0000-4000-8000-000000000001";
const APPROVED = "bbbbbbbb-0000-4000-8000-000000000002";
const PATIENT = "11111111-1111-4111-8111-111111111111";

let current: unknown = ADMIN;
let approved = new Set<string>([APPROVED]);
let detailLevel: string | null = null;
let botDetailLevel: string | null = null;

const fake = routeDb({
  answer(table, params) {
    if (table === "users") {
      // Approval check of the notice's recipients, or the accounts being denied.
      if (params.includes(true)) return [...approved].filter((id) => params.includes(id)).map((id) => ({ id }));
      return [DENIED].filter((id) => params.includes(id)).map((id) => ({ id, authorized: true }));
    }
    if (table === "staff_bot_settings") {
      return botDetailLevel ? [{ id: 1, enabled: false, detailLevel: botDetailLevel }] : [];
    }
    if (table === "query:organizationProfile") return detailLevel ? [{ id: 1, pushDetailLevel: detailLevel }] : [];
    return [];
  },
  answerWrite: (w: RecordedWrite) =>
    w.table === "patient_care_team" && w.op === "update" ? [{ patientId: PATIENT, userId: DENIED }] : [],
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => current);
mock.module("@/lib/dal", () => dal.module);
// Loaded after the stand-ins, as lib/push/gateway.ts loads them: a file that ran earlier in the
// same process may already have loaded the real "@/db", and a top-level import here could then
// reach a different copy of lib/push/runtime than the one sendAlerts asks for its sender.
const { setStoredPushConfigLoaderForTests } = await import("@/lib/push/config");
const { setGatewaySenderForTests } = await import("@/lib/push/runtime");

const posted: GatewayRequest[] = [];
const realConsole = { log: console.log, warn: console.warn, error: console.error };
const PUSH_ENV = ["PUSH_GATEWAY_ENABLED", "PUSH_GATEWAY_KEY"] as const;
const savedEnv = Object.fromEntries(PUSH_ENV.map((k) => [k, process.env[k]]));
beforeAll(() => {
  process.env.PUSH_GATEWAY_ENABLED = "true";
  process.env.PUSH_GATEWAY_KEY = "k-test";
  setStoredPushConfigLoaderForTests(async () => null);
  setGatewaySenderForTests(
    new GatewaySender({
      post: async (body) => {
        posted.push(body);
        return { kind: "ok", results: body.items.map(() => ({ status: "sent" as const })) };
      },
      devices: async (userIds) =>
        userIds.map((u) => ({ id: `d-${u}`, userId: u, token: `tok-${u}`, platform: "ios" as const, environment: "prod" as const })),
      deactivate: async () => 0,
      botReachable: async () => new Set(),
      sendByBot: async () => [],
      notifyAdmins: async () => {},
      now: () => 0,
      setTimer: () => {},
      log: () => {},
    }),
  );
  console.log = () => {};
  console.warn = () => {};
  console.error = () => {};
});
afterAll(() => {
  setGatewaySenderForTests(null);
  setStoredPushConfigLoaderForTests(null);
  for (const k of PUSH_ENV) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
  Object.assign(console, realConsole);
  fake.handOver();
  dal.handOver();
});

const writesTo = (op: string, table: string) => fake.writes.filter((w) => w.op === op && w.table === table);

describe("denying an account", () => {
  for (const route of ["deny-existing-users", "deny-users"]) {
    test(`${route}: sessions, push devices, care teams, conversations end; one log row`, async () => {
      fake.reset();
      const mod = await import(`@/app/api/admin/POST/${route}/route`);
      const { NextRequest } = await import("next/server");
      const res: Response = await mod.POST(
        new NextRequest(`http://localhost:3456/api/admin/POST/${route}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ userIds: [DENIED] }),
        }),
      );
      expect(res.status).toBe(200);

      const [userUpdate] = writesTo("update", "users");
      const set = userUpdate.values as Record<string, unknown>;
      expect(set.authorized).toBe(false);
      // Both versions move: phone tokens and web cookies stop working.
      expect(set.tokenVersion).toBeDefined();
      expect(set.webSessionVersion).toBeDefined();

      expect(writesTo("delete", "push_devices")[0].params).toContain(DENIED);
      const careTeam = writesTo("update", "patient_care_team")[0];
      expect((careTeam.values as Record<string, unknown>).removedAt).toBeInstanceOf(Date);
      expect(writesTo("delete", "telegram_thread_participants").length).toBe(1);
      expect(writesTo("update", "internal_message_thread_participants").length).toBe(1);

      const [log] = writesTo("insert", "user_profile_logs");
      const [row] = log.values as Array<{ userId: string; changedBy: string; changes: Array<{ field: string; oldValue: unknown }> }>;
      expect(row.userId).toBe(DENIED);
      expect(row.changedBy).toBe(ADMIN.userId);
      expect(row.changes.find((c) => c.field === "careTeams")?.oldValue).toEqual([PATIENT]);
    });
  }

  test("only admins deny", async () => {
    current = { ...ADMIN, isAdmin: false };
    fake.reset();
    const mod = await import("@/app/api/admin/POST/deny-existing-users/route");
    const { NextRequest } = await import("next/server");
    const res: Response = await mod.POST(
      new NextRequest("http://localhost:3456/api/admin/POST/deny-existing-users", {
        method: "POST",
        body: JSON.stringify({ userIds: [DENIED] }),
      }),
    );
    expect(res.status).toBe(403);
    expect(fake.writes).toEqual([]);
    current = ADMIN;
  });
});

describe("outside notices", () => {
  const patientMessage = async () => {
    posted.length = 0;
    (await import("@/lib/org/profile")).invalidateOrgProfile();
    const { deliverExternal } = await import("@/lib/delivery");
    return deliverExternal({
      userIds: [DENIED, APPROVED],
      title: "Testa Patientson",
      body: "Made-up message text",
      data: { type: "patient_message" },
      category: "patient_message",
      kind: "patient_message",
    });
  };

  test("a denied account gets no push; an approved one does", async () => {
    detailLevel = null;
    const result = await patientMessage();
    expect(result.pushUserIds).toEqual([APPROVED]);
    const users = posted.flatMap((p) => p.items.map((i) => i.token.replace(/^tok-/, "")));
    expect(users).toEqual([APPROVED]);
  });

  test("at the default (minimal) level a patient message push names no one and quotes nothing", async () => {
    detailLevel = null;
    await patientMessage();
    const n = posted[0].items[0].alert!;
    expect(n.title).toBe("New patient message");
    expect(n.body).toBe(PUSH_OPEN_APP_BODY);
    expect(JSON.stringify(posted)).not.toContain("Testa");
    expect(JSON.stringify(posted)).not.toContain("Made-up message text");
  });

  test("at full, the push carries the name and the preview as before", async () => {
    detailLevel = "full";
    await patientMessage();
    const n = posted[0].items[0].alert!;
    expect(n.title).toBe("Testa Patientson");
    expect(n.body).toBe("Made-up message text");
    detailLevel = null;
  });

  test("the staff bot's Telegram level no longer changes the push", async () => {
    detailLevel = null;
    botDetailLevel = "full";
    await patientMessage();
    const n = posted[0].items[0].alert!;
    expect(n.title).toBe("New patient message");
    expect(JSON.stringify(posted)).not.toContain("Testa");
    botDetailLevel = null;
  });

  test("the rule: only patient notices follow the level", () => {
    const staff = pushNoticeContent({ key: "internal_message", level: "minimal", title: "Dr. A", body: "hi" });
    expect(staff).toEqual({ title: "Dr. A", body: "hi" });
    const patient = pushNoticeContent({ key: "patient_update", level: "standard", title: "New case: X", body: "y" });
    expect(patient.title).not.toContain("X");
  });
});
