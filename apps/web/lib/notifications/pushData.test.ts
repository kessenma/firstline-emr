// apps/web/lib/notifications/pushData.test.ts
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { publicBaseUrl, publicServerHost } from "../org/serverUrl";
import { rowPushData, withPushServer } from "./pushData";

const ID = "aaaaaaaa-0000-4000-8000-0000000000f3";
const HOST = "emr.example.org";

describe("push data for a notice with a row", () => {
  test("always carries notificationId and redirectTo, as strings", () => {
    expect(rowPushData({ id: ID, type: "alert" }, undefined, HOST)).toEqual({
      type: "alert",
      notificationId: ID,
      redirectTo: "",
      server: HOST,
    });
    expect(rowPushData({ id: ID, type: "message", redirectTo: "/messages/t1" }, undefined, HOST)).toEqual({
      type: "message",
      notificationId: ID,
      redirectTo: "/messages/t1",
      server: HOST,
    });
  });

  test("the sender's push type and fields go in, as strings; empty ones are left out", () => {
    const data = rowPushData(
      { id: ID, type: "patient_update", patientId: "p1", redirectTo: "/my-cases" },
      { type: "case_list", kind: "put_on", missionId: "org", count: 3, ok: true, day: undefined, gone: null },
      HOST,
    );
    expect(data).toEqual({
      type: "case_list",
      patientId: "p1",
      kind: "put_on",
      missionId: "org",
      count: "3",
      ok: "true",
      notificationId: ID,
      redirectTo: "/my-cases",
      server: HOST,
    });
    for (const v of Object.values(data)) expect(typeof v).toBe("string");
  });

  test("an extra field never replaces the row's id or link, and an empty type keeps the row type", () => {
    const data = rowPushData(
      { id: ID, type: "alert", redirectTo: "/patient/p1" },
      { notificationId: "other", redirectTo: "/elsewhere", type: undefined, server: "other.example.org" },
      HOST,
    );
    expect(data).toEqual({ type: "alert", notificationId: ID, redirectTo: "/patient/p1", server: HOST });
  });

  test("NotificationService.send builds its push data here", () => {
    const service = readFileSync(join(import.meta.dir, "..", "NotificationService.ts"), "utf8");
    expect(service).toContain("data: rowPushData(");
  });

  test("server defaults to this server's public host, from the environment", () => {
    const saved = { PUBLIC_URL: process.env.PUBLIC_URL, NEXTAUTH_URL: process.env.NEXTAUTH_URL };
    try {
      process.env.PUBLIC_URL = "https://EMR.Example.org:443/";
      process.env.NEXTAUTH_URL = "";
      expect(rowPushData({ id: ID, type: "alert" }).server).toBe(HOST);
      process.env.PUBLIC_URL = "";
      expect(rowPushData({ id: ID, type: "alert" }).server).toBe("");
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });
});

describe("this server's name in push data", () => {
  test("publicServerHost: PUBLIC_URL, else NEXTAUTH_URL, as host[:port] in lower case", () => {
    expect(publicServerHost({ PUBLIC_URL: "https://EMR.example.org/", NEXTAUTH_URL: "https://other.org" })).toBe(HOST);
    expect(publicServerHost({ NEXTAUTH_URL: "https://auth.example.org/firstline/" })).toBe("auth.example.org");
    expect(publicServerHost({ PUBLIC_URL: "http://localhost:3000" })).toBe("localhost:3000");
    expect(publicServerHost({ PUBLIC_URL: "https://emr.example.org:443" })).toBe(HOST);
    expect(publicServerHost({ PUBLIC_URL: "https://emr.example.org:8443" })).toBe("emr.example.org:8443");
  });

  test("publicServerHost: \"\" when unknown, never a guess", () => {
    expect(publicServerHost({})).toBe("");
    expect(publicServerHost({ PUBLIC_URL: "", NEXTAUTH_URL: "" })).toBe("");
    expect(publicServerHost({ PUBLIC_URL: "emr.example.org" })).toBe("");
    expect(publicServerHost({ PUBLIC_URL: "ftp://emr.example.org" })).toBe("");
  });

  test("publicBaseUrl keeps the Telegram buttons' rule (no trailing slash, \"\" when unset)", () => {
    expect(publicBaseUrl({ PUBLIC_URL: "https://emr.example.org//", NEXTAUTH_URL: "https://x.org" })).toBe(
      "https://emr.example.org",
    );
    expect(publicBaseUrl({ NEXTAUTH_URL: "https://x.org/" })).toBe("https://x.org");
    expect(publicBaseUrl({})).toBe("");
  });

  test("withPushServer: a sender's fields plus server, which they don't replace", () => {
    expect(withPushServer({ type: "patient_message", patientId: "p1", server: "other.org" }, HOST)).toEqual({
      type: "patient_message",
      patientId: "p1",
      server: HOST,
    });
    expect(withPushServer(undefined, "")).toEqual({ server: "" });
  });

  test("every push from lib/delivery and the admin's test push carry server", () => {
    const delivery = readFileSync(join(import.meta.dir, "..", "delivery", "index.ts"), "utf8");
    expect(delivery).toContain("data: withPushServer(data)");
    const gateway = readFileSync(join(import.meta.dir, "..", "push", "gateway.ts"), "utf8");
    expect(gateway).toContain("server: publicServerHost()");
  });
});
