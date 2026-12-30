// Who is told about a patient (./notificationSpace.ts), without a database:
// - a server that is not a demo gets its list back as it gave it, and nothing is read;
// - every notification the notification service writes passes the rule, in the one place they
//   all go through;
// - the code that hands a notification to a person is a short, known list: a new writer has
//   to say here whether it goes through the service or why it cannot cross a visitor's space.
//
// What the rule does on a demo is held against a real Postgres in notificationSpace.db.test.ts.

import { afterEach, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { setDemoMarkerLookupForTests } from "./config";
import { recipientsInPatientsSpace } from "./notificationSpace";

const WEB = join(import.meta.dir, "..", "..");

/** A made-up id (built from parts: no long literal). */
const id = (n: number) => ["00000000", "0000", "4000", "8000", String(n).padStart(12, "0")].join("-");

describe("a server that is not a demo", () => {
  const before = process.env.DEMO_MODE;
  afterEach(() => {
    if (before === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = before;
    setDemoMarkerLookupForTests(null);
  });

  test("the list comes back as it was given: same people, same order, and no question to the database", async () => {
    const given = [id(3), id(1), id(2), id(1)];
    for (const mode of [undefined, "false", "1", "TRUE"]) {
      if (mode === undefined) delete process.env.DEMO_MODE;
      else process.env.DEMO_MODE = mode;
      // The marker is never asked without the switch; and nothing here has a database to ask.
      let asked = 0;
      setDemoMarkerLookupForTests(async () => {
        asked += 1;
        return true;
      });
      const answer = await recipientsInPatientsSpace(given, id(9));
      expect(answer).toEqual(given);
      expect(answer).not.toBe(given);
      expect(asked).toBe(0);
    }
  });

  test("the switch without the marker is not a demo either", async () => {
    process.env.DEMO_MODE = "true";
    setDemoMarkerLookupForTests(async () => false, () => {});
    const given = [id(1), id(2)];
    expect(await recipientsInPatientsSpace(given, id(9))).toEqual(given);
  });

  test("no patient, or nobody to tell: nothing to decide, on any server", async () => {
    process.env.DEMO_MODE = "true";
    let asked = 0;
    setDemoMarkerLookupForTests(async () => {
      asked += 1;
      return true;
    });
    expect(await recipientsInPatientsSpace([id(1), id(2)], null)).toEqual([id(1), id(2)]);
    expect(await recipientsInPatientsSpace([id(1)], undefined)).toEqual([id(1)]);
    expect(await recipientsInPatientsSpace([id(1)], "")).toEqual([id(1)]);
    expect(await recipientsInPatientsSpace([], id(9))).toEqual([]);
    expect(asked).toBe(0);
  });
});

describe("where the rule sits", () => {
  const service = readFileSync(join(WEB, "lib", "NotificationService.ts"), "utf8");

  test("the notification service writes recipients in one method, after asking the rule", () => {
    const send = service.slice(service.indexOf("  async send("), service.indexOf("  async sendToAccountType("));
    expect(send.length).toBeGreaterThan(500);
    // Every write of a recipient in the file is inside `send`.
    for (const table of ["notifications", "notificationRecipients", "userNotifications"]) {
      const writes = service.split(`.insert(${table})`).length - 1;
      expect(`${table}: ${writes} in the file, ${send.split(`.insert(${table})`).length - 1} in send`).toBe(`${table}: 1 in the file, 1 in send`);
    }
    const asks = send.indexOf("const recipientIds = await recipientsInPatientsSpace(options.recipientIds, patientId);");
    expect(asks).toBeGreaterThan(0);
    expect(asks).toBeLessThan(send.indexOf(".insert(notifications)"));
    expect(asks).toBeLessThan(send.indexOf("recipientIds.length === 0"));
    // Nothing in `send` reads the list as it was given, after the rule.
    expect(send.slice(asks + 80)).not.toContain("options.recipientIds");
    expect(send).toContain("userIds: recipientIds,");
  });

  test("the methods that pick recipients by an account type, a specialty or the admins all end in send", () => {
    for (const method of ["sendToAccountType", "sendToAdmins", "sendToSpecialty"]) {
      const from = service.indexOf(`  async ${method}(`);
      const body = service.slice(from, service.indexOf("\n  }\n", from));
      expect(`${method}: ${body.includes("return this.send({")}`).toBe(`${method}: true`);
      expect(body).not.toContain(".insert(");
    }
  });
});

describe("who hands a notification to a person", () => {
  /** Every source file of the app that writes `user_notifications`, and how it is kept apart. */
  const WRITERS: Record<string, string> = {
    "lib/NotificationService.ts": "the service: asks the rule in send",
    "lib/demo/visitors.ts": "a new visitor's copy of the seeded notifications: only those about a patient its own space holds",
    "lib/demo/seed.ts": "the seed: seeded staff and seeded patients",
    "lib/notifications/profileUpdateNotifications.ts": "about a request to change a profile: never about a patient",
    "lib/notification-helpers.ts": "createNotificationWithRecipients: nothing calls it",
    "utils/notifications.ts": "one named person: the staff member whose link code a patient redeemed (link-patient); its helper for an account type has no caller",
    "utils/notifications/createNotification.ts": "nothing imports it",
    "utils/notifications/specialtyNotification.ts": "createSpecialtyNotification: nothing calls it",
    "app/api/admin/POST/notifications/route.ts":
      "an admin tool writes a notice to the people the request names: never about a patient's space; another visitor's account is refused (namesAnotherVisitor)",
    "app/api/user-notifications/route.ts": "an admin links a notification that exists to one account, by ids from the request: left for the per-visitor thread",
  };

  function sources(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
      if (name === "node_modules" || name.startsWith(".")) continue;
      const path = join(dir, name);
      if (statSync(path).isDirectory()) sources(path, out);
      else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(path);
    }
    return out;
  }

  test("the list is complete: a new writer must join it", () => {
    const found = ["app", "lib", "utils", "components"]
      .flatMap((dir) => sources(join(WEB, dir)))
      .filter((path) => /\.insert\(\s*(t\.)?userNotifications\s*\)|insert into user_notifications/i.test(readFileSync(path, "utf8")))
      .map((path) => relative(WEB, path))
      .sort();
    expect(found).toEqual(Object.keys(WRITERS).sort());
  });

  test("the helpers said to have no caller have none", () => {
    const all = ["app", "lib", "utils", "components"].flatMap((dir) => sources(join(WEB, dir)));
    const callers = (name: string, own: string) =>
      all
        .filter((path) => relative(WEB, path) !== own && new RegExp(`\\b${name}\\(`).test(readFileSync(path, "utf8")))
        .map((path) => relative(WEB, path));
    // (Names in two parts: the repo keeps long quoted strings out of its files.)
    const create = "createNotification";
    expect(callers(`${create}WithRecipients`, "lib/notification-helpers.ts")).toEqual([]);
    expect(callers("createSpecialtyNotification", "utils/notifications/specialtyNotification.ts")).toEqual([]);
    expect(callers(`${create}ForMultipleUsers`, "utils/notifications.ts")).toEqual([]);
    // Two files export helpers of the same names: who imports which.
    const importers = (module: string) =>
      all.filter((path) => readFileSync(path, "utf8").includes(`"${module}"`)).map((path) => relative(WEB, path)).sort();
    expect(importers("@/utils/notifications/createNotification")).toEqual([]);
    const ofTheFile = importers("@/utils/notifications");
    expect(ofTheFile).toEqual([
      "app/api/notifications/[id]/route.ts",
      "app/api/notifications/mark-all-read/[id]/route.ts",
      "app/api/telegram-thread/link-patient/route.ts",
      "app/api/user-notifications/[userId]/route.ts",
    ]);
    // Of those, one writes: to the one person who made the link code. None tells an account type.
    for (const file of ofTheFile) {
      const text = readFileSync(join(WEB, file), "utf8");
      expect(`${file}: ${text.includes(`${create}ForAccountType`)}`).toBe(`${file}: false`);
      expect(`${file}: ${text.includes("createNotificationForUser(")}`).toBe(`${file}: ${file.includes("link-patient")}`);
    }
    expect(readFileSync(join(WEB, "app/api/telegram-thread/link-patient/route.ts"), "utf8")).toContain("userId: result.createdById,");
  });

  test("the routes that tell an account type, a specialty or the admins about a patient go through the service", () => {
    const THROUGH_THE_SERVICE = [
      "app/api/patient/route.ts",
      "app/api/notifications/route.ts",
      "app/api/notifications/specialty-no-doctors/route.ts",
      "app/api/patient/care-team/route.ts",
      "utils/notifications/triageNotification.ts",
      "utils/notifications/createNotificationForUsers.ts",
    ];
    for (const file of THROUGH_THE_SERVICE) {
      const text = readFileSync(join(WEB, file), "utf8");
      expect(`${file}: ${/notificationService\s*\.\s*send(ToAccountType|ToAdmins)?\(/.test(text)}`).toBe(`${file}: true`);
      expect(`${file}: ${/\.insert\(\s*(userNotifications|notifications|notificationRecipients)\s*\)/.test(text)}`).toBe(`${file}: false`);
    }
  });
});
