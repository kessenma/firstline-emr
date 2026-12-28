// A value outside the database's list is a 400 that names the field, not a 500, on every other
// route that writes an enum column or filters by one (docs/testing/sync-rig.md, F3). Before,
// Postgres refused the value and the route answered 500; where a file went to storage first,
// it stayed there.
//
// Runs only when OUT_OF_LIST_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. A database of its
// own: it replaces modules for its whole process and ends the app's connection pool. Made-up
// values; each request is checked for its answer and for rows left as they were.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { TRIAGE } from "@firstline/shared/user";

const url = process.env.OUT_OF_LIST_TEST_DATABASE_URL;
const SERVICE_KEY = "made-up-service-key-for-the-out-of-list-test";
const BAD = "Bogus";

function rowsOf<T>(result: unknown): T[] {
  return ((result as { rows?: T[] }).rows ?? (result as T[])) as T[];
}

describe.skipIf(!url)("a value outside the list is answered 400, on a scratch database", () => {
  let dbm: typeof import("@/db");
  let sql: typeof import("drizzle-orm").sql;
  let schema: typeof import("@/db/schema");
  let NextRequestCtor: typeof import("next/server").NextRequest;
  const saved = { jwt: process.env.JWT_SECRET, db: process.env.DATABASE_URL, key: process.env.FIRSTLINE_SERVICE_KEY };
  const people: Record<string, string> = {};
  const auth: Record<string, Record<string, string>> = {};
  let patientId = "";
  let noteId = "";
  let missionId = "";
  let chatId = "";
  const made = { users: [] as string[], drafts: [] as string[], threads: [] as string[] };

  const exec = (q: ReturnType<typeof import("drizzle-orm").sql>) => dbm.db.execute(q);
  const one = async <T>(q: ReturnType<typeof import("drizzle-orm").sql>) => rowsOf<T>(await exec(q))[0];
  /** Row counts of the tables a request could write, plus a fingerprint of the rows. */
  const state = async (tables: string[]) => {
    const out: Record<string, string> = {};
    for (const t of tables) {
      const r = await one<{ n: string; h: string | null }>(
        sql.raw(`select count(*)::text as n, md5(string_agg(md5(x::text), '' order by md5(x::text))) as h from "${t}" x`),
      );
      out[t] = `${r.n} ${r.h}`;
    }
    return out;
  };

  async function call(
    route: string,
    method: string,
    path: string,
    o: { who?: string; body?: unknown; form?: FormData; bearer?: string; params?: Record<string, string> } = {},
  ) {
    const mod = await import(route);
    const headers: Record<string, string> = {};
    if (o.who) Object.assign(headers, auth[o.who]);
    if (o.bearer) headers.authorization = `Bearer ${o.bearer}`;
    let body: BodyInit | undefined;
    if (o.form) body = o.form;
    else if (o.body !== undefined) {
      headers["content-type"] = "application/json";
      body = JSON.stringify(o.body);
    }
    const req = new NextRequestCtor(`http://localhost${path}`, { method, headers, body });
    const res: Response = await mod[method](req, o.params ? { params: Promise.resolve(o.params) } : undefined);
    const text = await res.text();
    let json: Record<string, unknown> | null = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: res.status, json };
  }

  /** The answer names the field and every value of its list; nothing in `tables` changed. */
  async function refused(
    field: string,
    list: readonly string[],
    tables: string[],
    send: () => Promise<{ status: number; json: Record<string, unknown> | null }>,
  ) {
    const before = await state(tables);
    const r = await send();
    expect(r.status).toBe(400);
    const sentence = String(r.json?.error ?? r.json?.message ?? "");
    expect(sentence).toBe(`${field} must be one of: ${list.join(", ")}`);
    expect(r.json?.field).toBe(field);
    expect(await state(tables)).toEqual(before);
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.JWT_SECRET = "made-up-secret-for-the-out-of-list-test";
    process.env.FIRSTLINE_SERVICE_KEY = SERVICE_KEY;
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({
      cookies: async () => ({ get: () => undefined }),
      headers: async () => new Headers(),
    }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));

    dbm = await import("@/db");
    sql = (await import("drizzle-orm")).sql;
    schema = await import("@/db/schema");
    NextRequestCtor = (await import("next/server")).NextRequest;
    const { signSessionToken } = await import("@/lib/sessionToken");
    const { startedSessionId } = await import("@/lib/testing/sessionTokens");
    for (const name of ["omar", "amira", "james"]) {
      const row = await one<{ id: string; email: string; token_version: number }>(
        sql`select id, email, token_version from users where email = ${`${name}@demo.firstline.local`}`,
      );
      people[name] = row.id;
      const token = await signSessionToken({ id: row.id, email: row.email, sessionId: await startedSessionId(row.id) }, row.token_version);
      auth[name] = { authorization: `Bearer ${token}` };
    }
    patientId = (
      await one<{ id: string }>(sql`
        select p.id from patients p join patient_care_team c on c.patient_id = p.id
        where c.user_id = ${people.omar} and c.removed_at is null order by p.created_at limit 1`)
    ).id;
    noteId = (await one<{ id: string }>(sql`select id from notes where patient_id = ${patientId} limit 1`))?.id ?? "";
    missionId = (await one<{ id: string }>(sql`select id from missions order by created_at limit 1`)).id;
    chatId = (await one<{ chat_id: string }>(sql`select chat_id from telegram_threads limit 1`)).chat_id;
  });

  afterAll(async () => {
    for (const id of made.drafts) await exec(sql`delete from patient_drafts where id = ${id}`);
    for (const id of made.users) await exec(sql`delete from users where id = ${id}`);
    for (const [name, value] of [
      ["JWT_SECRET", saved.jwt],
      ["DATABASE_URL", saved.db],
      ["FIRSTLINE_SERVICE_KEY", saved.key],
    ] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  const newPatient = { firstName: "Testa", lastName: "Outlist", dob: "1990-01-01", phone: "+15550100" };

  describe("creating a patient (POST /api/patient)", () => {
    for (const field of ["priority", "status", "baselineAmbu"] as const) {
      test(field, async () => {
        await refused(field, schema.patients[field].enumValues, ["patients", "patient_care_team"], () =>
          call("@/app/api/patient/route", "POST", "/api/patient", { who: "omar", body: { ...newPatient, [field]: BAD } }),
        );
      });
    }
  });

  describe("publishing a draft (POST /api/patient/drafts/publish)", () => {
    for (const field of ["status", "priority"] as const) {
      test(field, async () => {
        const draftId = randomUUID();
        made.drafts.push(draftId);
        await exec(sql`
          insert into patient_drafts (id, first_name, last_name, created_by_id, created_at, updated_at)
          values (${draftId}, 'Testa', 'Draft', ${people.omar}, now(), now())`);
        await refused(field, schema.patients[field].enumValues, ["patients", "patient_drafts"], () =>
          call("@/app/api/patient/drafts/publish/route", "POST", "/api/patient/drafts/publish", {
            who: "omar",
            body: { draftId, [field]: BAD },
          }),
        );
      });
    }
  });

  describe("a doctor's note (POST and PATCH /api/patient/{id}/notes/doctor-notes)", () => {
    const route = "@/app/api/patient/[id]/notes/doctor-notes/route";
    const note = { content: { text: "made-up" }, email: "omar@demo.firstline.local", authorName: "Omar", draft: true };
    test("noteType on a new note", async () => {
      await refused("noteType", schema.notes.noteType.enumValues, ["notes", "note_edits"], () =>
        call(route, "POST", `/api/patient/${patientId}/notes/doctor-notes`, {
          who: "omar",
          body: { ...note, noteType: BAD },
          params: { id: patientId },
        }),
      );
    });
    test("noteType on an edit", async () => {
      expect(noteId).not.toBe("");
      await refused("noteType", schema.notes.noteType.enumValues, ["notes", "note_edits"], () =>
        call(route, "PATCH", `/api/patient/${patientId}/notes/doctor-notes`, {
          who: "omar",
          body: { ...note, noteId, noteType: BAD },
          params: { id: patientId },
        }),
      );
    });
  });

  describe("missions", () => {
    test("status on create (POST /api/admin/POST/create-mission)", async () => {
      await refused("status", schema.missions.status.enumValues, ["missions"], () =>
        call("@/app/api/admin/POST/create-mission/route", "POST", "/api/admin/POST/create-mission", {
          who: "omar",
          body: { name: "Made-up mission", country: "Jordan", city: "Amman", status: BAD },
        }),
      );
    });
    test("status on update (POST /api/admin/POST/update-mission)", async () => {
      await refused("status", schema.missions.status.enumValues, ["missions"], () =>
        call("@/app/api/admin/POST/update-mission/route", "POST", "/api/admin/POST/update-mission", {
          who: "omar",
          body: { missionId, status: BAD },
        }),
      );
    });
  });

  describe("accounts: gender", () => {
    const person = () => ({
      email: `outlist-${randomUUID().slice(0, 8)}@example.test`,
      firstName: "Testa",
      lastName: "Outlist",
      accountType: TRIAGE,
      languages: ["English"],
      gender: BAD,
    });
    test("an admin creating a user (POST /api/admin/POST/create-user)", async () => {
      await refused("gender", schema.users.gender.enumValues, ["users"], () =>
        call("@/app/api/admin/POST/create-user/route", "POST", "/api/admin/POST/create-user", { who: "omar", body: person() }),
      );
    });
    test("signing up (POST /api/auth/signup)", async () => {
      await refused("gender", schema.users.gender.enumValues, ["users"], () =>
        call("@/app/api/auth/signup/route", "POST", "/api/auth/signup", {
          body: { ...person(), password: "made-up-Passw0rd!" },
        }),
      );
    });
    test("confirming an account an admin made (POST /api/admin-signup/confirm-account)", async () => {
      const id = randomUUID();
      const token = `made-up-${randomUUID()}`;
      made.users.push(id);
      await exec(sql`
        insert into users (id, email, first_name, last_name, account_type, is_admin_created, account_confirmed,
                           confirmation_token, confirmation_token_expiry)
        values (${id}, ${`outlist-${id.slice(0, 8)}@example.test`}, 'Testa', 'Outlist', ${TRIAGE}, true, false,
                ${token}, now() + interval '1 hour')`);
      await refused("gender", schema.users.gender.enumValues, ["users"], () =>
        call("@/app/api/admin-signup/confirm-account/route", "POST", "/api/admin-signup/confirm-account", {
          body: { token, password: "made-up-Passw0rd!", userData: { gender: BAD } },
        }),
      );
    });
  });

  describe("filters (GET /api/feedback)", () => {
    for (const [field, column] of [
      ["status", "status"],
      ["category", "category"],
    ] as const) {
      test(field, async () => {
        await refused(field, schema.userFeedback[column].enumValues, [], () =>
          call("@/app/api/feedback/route", "GET", `/api/feedback?${field}=${BAD}`, { who: "omar" }),
        );
      });
    }
  });

  test("a phone's sign-out of its push token (DELETE /api/user/device-token): platform", async () => {
    await refused("platform", schema.pushDevices.platform.enumValues, ["push_devices"], () =>
      call("@/app/api/user/device-token/route", "DELETE", "/api/user/device-token", {
        who: "omar",
        body: { token: "made-up-token", platform: BAD },
      }),
    );
  });

  describe("notices", () => {
    test("an admin's notice to staff (POST /api/notifications/admin): type", async () => {
      await refused("type", schema.adminNotifications.type.enumValues, ["admin_notifications"], () =>
        call("@/app/api/notifications/admin/route", "POST", "/api/notifications/admin", {
          who: "omar",
          body: { message: "made-up", type: BAD, notifyDoctors: true },
        }),
      );
    });
    test("an admin's notification (POST /api/admin/POST/notifications): type", async () => {
      await refused("type", schema.notifications.type.enumValues, ["notifications"], () =>
        call("@/app/api/admin/POST/notifications/route", "POST", "/api/admin/POST/notifications", {
          who: "omar",
          body: { message: "made-up", type: BAD },
        }),
      );
    });
  });

  describe("messages", () => {
    test("a staff message (POST /api/internal-messages/{id}): type", async () => {
      const direct = await call("@/app/api/internal-messages/direct/route", "POST", "/api/internal-messages/direct", {
        who: "amira",
        body: { participantId: people.james },
      });
      expect(direct.status).toBeLessThan(300);
      const thread = (direct.json?.thread as { id?: string } | undefined)?.id ?? (direct.json?.id as string);
      expect(thread).toBeTruthy();
      await refused("type", schema.internalMessages.type.enumValues, ["internal_messages"], () =>
        call("@/app/api/internal-messages/[id]/route", "POST", `/api/internal-messages/${thread}`, {
          who: "amira",
          body: { text: "made-up", type: BAD },
          params: { id: thread },
        }),
      );
    });
    test("a patient's Telegram message saved by the bot (PATCH .../save-message): type", async () => {
      await refused("type", schema.telegramMessages.type.enumValues, ["telegram_messages", "telegram_threads"], () =>
        call(
          "@/app/api/telegram-thread/[telegramChatId]/save-message/route",
          "PATCH",
          `/api/telegram-thread/${chatId}/save-message`,
          { bearer: SERVICE_KEY, body: { id: randomUUID(), text: "made-up", sender: "patient", type: BAD } },
        ),
      );
    });
  });

  test("a backup sent from a phone (POST /api/admin/POST/backups/upload): backupMode", async () => {
    const form = new FormData();
    // A well-formed backup with no rows: the mode is the only thing wrong with it.
    form.set("file", new File([JSON.stringify({ version: "1", tables: {} })], "backup.json", { type: "application/json" }));
    form.set("tables", "[]");
    form.set("totalRecords", "0");
    form.set("backupMode", BAD);
    await refused("backupMode", schema.backups.backupMode.enumValues, ["backups"], () =>
      call("@/app/api/admin/POST/backups/upload/route", "POST", "/api/admin/POST/backups/upload", { who: "omar", form }),
    );
  });

  test("a value of the list still goes through (create a patient with each priority)", async () => {
    for (const priority of schema.patients.priority.enumValues) {
      const r = await call("@/app/api/patient/route", "POST", "/api/patient", {
        who: "omar",
        body: { ...newPatient, firstName: `Testa ${priority}`, priority },
      });
      expect(r.status).toBe(201);
    }
  });
});
