// GET /api/admin/GET/agent-prompts with a stand-in session: admins only, the prompts carry this
// server's UUID and domains, and no secret value from env (docs/features/agent-setup/plan.md, D2).

import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { CLINICIAN } from "@firstline/shared/user";

const ADMIN = {
  isAuth: true,
  userId: "aaaaaaaa-0000-4000-8000-0000000000a1",
  email: "admin@example.test",
  accountType: CLINICIAN,
  isAdmin: true,
  doctorSpecialty: [],
};
const DOCTOR = { ...ADMIN, userId: "aaaaaaaa-0000-4000-8000-0000000000d1", email: "doctor@example.test", isAdmin: false };

let current: unknown = ADMIN;
const dal = dalStandIn(() => current);
mock.module("@/lib/dal", () => dal.module);

afterAll(() => dal.handOver());

const SECRETISH = /SECRET|PASSWORD|TOKEN|KEY/;

// Made-up values. The secrets are also hidden inside the addresses the route does read.
const ENV: Record<string, string> = {
  PUBLIC_URL: "https://admin:pw-Zq81-route@emr.example.org/?t=tk-Hs72-route",
  OBJECT_STORAGE_ENDPOINT: "storage.emr.example.org",
  PUBLIC_POWERSYNC_URL: "",
  FIRSTLINE_COOLIFY_URL: "https://coolify.example.org",
  FIRSTLINE_COOLIFY_RESOURCE_PATH: "/project/p1/environment/production/application/res0uuid123",
  NEXTAUTH_SECRET: "ns-9Kd2-route-secret",
  POSTGRES_PASSWORD: "pg-3Lm8-route-password",
  OBJECT_STORAGE_SECRET_KEY: "sk-Rr05-route",
  FIRSTLINE_SERVICE_KEY: "fk-8Pp3-route",
  FIRSTLINE_STORAGE_KEY: "fs-1Ee6-route",
  TELEGRAM_BOT_TOKEN: "tk-Hs72-route",
  DEMO_REVIEWER_PASSWORD: "pw-Zq81-route",
};

let saved: Record<string, string | undefined> = {};

beforeEach(() => {
  current = ADMIN;
  saved = Object.fromEntries(Object.keys(ENV).map((k) => [k, process.env[k]]));
  Object.assign(process.env, ENV);
});

afterEach(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

async function call() {
  const { NextRequest } = await import("next/server");
  const mod = await import("@/app/api/admin/GET/agent-prompts/route");
  const res: Response = await mod.GET(new NextRequest("http://localhost:3456/api/admin/GET/agent-prompts"));
  return { status: res.status, cache: res.headers.get("cache-control"), text: await res.text() };
}

describe("GET /api/admin/GET/agent-prompts", () => {
  test("no session: 403, no prompt", async () => {
    current = null;
    const r = await call();
    expect(r.status).toBe(403);
    expect(r.text).not.toContain("res0uuid123");
  });

  test("not an admin: 403, no prompt", async () => {
    current = DOCTOR;
    const r = await call();
    expect(r.status).toBe(403);
    expect(r.text).not.toContain("res0uuid123");
  });

  test("an admin gets the three prompts with this server's values, never cached", async () => {
    const r = await call();
    expect(r.status).toBe(200);
    expect(r.cache).toBe("no-store");
    const body = JSON.parse(r.text);
    expect(body.page).toBe("https://firstline.care/install/agent/");
    expect(body.prompts.map((p: { id: string; available: boolean }) => [p.id, p.available])).toEqual([
      ["check", true],
      ["sync", true],
      ["update", true],
    ]);
    const sync = body.prompts.find((p: { id: string }) => p.id === "sync").markdown as string;
    expect(sync).toContain("coolify --context <ctx> app update res0uuid123");
    expect(sync).toContain('--compose-domain "web=https://emr.example.org:3000"');
    expect(sync).toContain('--compose-domain "rustfs-server=https://storage.emr.example.org:9100"');
  });

  test("no secret value from env anywhere in the answer", async () => {
    const r = await call();
    const secrets = Object.entries(ENV)
      .filter(([k, v]) => SECRETISH.test(k) && v)
      .map(([, v]) => v);
    expect(secrets.length).toBeGreaterThan(5);
    for (const s of secrets) expect(r.text.includes(s) ? `leaked ${s.slice(0, 2)}…` : "clean").toBe("clean");
  });

  test("sync on: the sync task says so instead of a prompt", async () => {
    process.env.PUBLIC_POWERSYNC_URL = "https://sync.emr.example.org";
    const body = JSON.parse((await call()).text);
    expect(body.prompts.find((p: { id: string }) => p.id === "sync")).toMatchObject({ available: false, reason: "sync-on" });
  });

  test("no resource path: nothing to copy", async () => {
    process.env.FIRSTLINE_COOLIFY_RESOURCE_PATH = "";
    const body = JSON.parse((await call()).text);
    expect(body.prompts.every((p: { available: boolean; reason?: string }) => !p.available && p.reason === "no-resource")).toBe(true);
  });
});
