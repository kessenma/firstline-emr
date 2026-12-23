// apps/web/lib/portal/noteShares.db.test.ts
//
// Sharing notes with portal patients on the real tables (docs/features/patient-portal/phases/
// 14-shared-notes.md): the sharing rules, the record (note_edits + chart_access_log), the
// author's notice, and isolation: each patient reads only notes shared with them, through the
// lib and through the portal routes with a real portal sign-in. The isolation check is run
// against a deliberately leaky reader too, to show it catches a leak (the bite test).
//
// Runs only when NOTE_SHARES_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` (seeded or not). It makes its own mission, people
// and made-up patients, puts the organization's sharing switch back as it found it, and deletes
// all of it at the end. Run it in its own `bun test` process: it ends the app's connection pool.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { Pool } from "pg";
import { CLINICIAN } from "@firstline/shared/user";

const url = process.env.NOTE_SHARES_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const BASE = process.env.NEXTAUTH_URL ?? "http://localhost:3000";

type Json = Record<string, unknown>;

describe.skipIf(!url)("sharing notes with portal patients on the real tables", () => {
  let pool: Pool;
  let lib: typeof import("./noteShares");
  let cookieName: string;
  let routes: {
    list: typeof import("@/app/api/portal/notes/route");
    one: typeof import("@/app/api/portal/notes/[id]/route");
  };

  const q = async <T = Json>(text: string, values: unknown[] = []) => (await pool.query(text, values)).rows as T[];

  const run = crypto.randomUUID().slice(0, 8);
  const patientIds: string[] = [];
  const userIds: string[] = [];
  let missionId = "";
  let settingBefore = false;
  let chatSeq = 0;
  const newChat = () => `7${String(parseInt(run, 16) % 1e8).padStart(8, "0")}${String(chatSeq++).padStart(3, "0")}`;

  let author = "";
  let sharer = "";
  const people: Record<string, import("./noteShares").ShareActor> = {};

  interface Seeded {
    id: string;
    chat: string;
    token: string | null;
    soap: string;
    draft: string;
    call: string;
    procedure: string;
  }
  let A: Seeded;
  let B: Seeded;
  let T: Seeded; // a Telegram patient (no portal)

  const secret = (who: string, field: string) => `${field} text of ${who} ${run}`;

  async function person(first: string, last: string): Promise<string> {
    const [u] = await q<{ id: string }>(
      `insert into users (email, first_name, last_name, account_type, authorized)
       values ($1, $2, $3, $4, true) returning id`,
      [`${first.toLowerCase()}-${run}@example.test`, first, last, CLINICIAN],
    );
    userIds.push(u!.id);
    return u!.id;
  }

  async function note(patientId: string, f: { type: string; draft?: boolean; authorId: string; content: Json; day: number }) {
    const [n] = await q<{ id: string }>(
      `insert into notes (patient_id, email, note_type, date, author_name, author_id, content, draft)
       values ($1, 'made-up@example.invalid', $2, $3, $4, $5, $6::json, $7) returning id`,
      [
        patientId,
        f.type,
        `2026-12-${String(f.day).padStart(2, "0")}T09:00:00Z`,
        f.authorId === author ? "Dr. Ada Author" : "Dr. Sam Sharer",
        f.authorId,
        JSON.stringify(f.content),
        f.draft ?? false,
      ],
    );
    return n!.id;
  }

  async function seedPatient(who: "A" | "B" | "T"): Promise<Seeded> {
    const chat = newChat();
    const [p] = await q<{ id: string }>(
      `insert into patients (first_name, last_name, language, mission_id, telegram_chat_id)
       values ($1, $2, 'English', $3, $4) returning id`,
      [`Notes${who}`, `Share ${run}`, who === "T" ? null : missionId, chat],
    );
    const id = p!.id;
    patientIds.push(id);
    const soap = await note(id, {
      type: "subjective",
      authorId: author,
      day: 10,
      content: {
        subjective: secret(who, "subjective"),
        objective: secret(who, "objective"),
        assessment: secret(who, "assessment"),
        plan: secret(who, "plan"),
        icd10Codes: [{ code: "J45.909", description: "Asthma, made up" }],
        privateExtra: "never shown",
      },
    });
    const draft = await note(id, { type: "blank", draft: true, authorId: author, day: 11, content: { noteField: secret(who, "draft") } });
    const call = await note(id, {
      type: "patient_call",
      authorId: author,
      day: 12,
      content: { segments: [{ speaker: "patient", text: secret(who, "call"), startMs: 0, endMs: 1 }] },
    });
    const procedure = await note(id, {
      type: "procedure",
      authorId: sharer,
      day: 13,
      content: { procedureName: secret(who, "procedure"), diagnosis: "Made-up diagnosis", notes: "", plan: secret(who, "procedure plan") },
    });
    let token: string | null = null;
    if (who !== "T") {
      const { issueLink, signInWithLink } = await import("./session/links");
      const signIn = await signInWithLink(await issueLink(id, chat), `test ${run} ${who}`);
      if (!signIn.ok) throw new Error(`sign-in failed for ${who}: ${signIn.code}`);
      token = signIn.session.token;
    }
    return { id, chat, token, soap, draft, call, procedure };
  }

  const request = (path: string, who: Seeded | null) => {
    const headers: Record<string, string> = {};
    if (who?.token) headers.cookie = `${cookieName}=${who.token}`;
    return new NextRequest(`${BASE}${path}`, { method: "GET", headers });
  };
  const params = (id: string) => ({ params: Promise.resolve({ id }) });

  const share = (p: Seeded, noteId: string, by: string) =>
    lib.shareNote({ patientId: p.id, noteId, actor: people[by]!, source: "web" });
  const unshare = (p: Seeded, noteId: string, by: string) =>
    lib.unshareNote({ patientId: p.id, noteId, actor: people[by]!, source: "web" });

  const recordCounts = async (noteIds: string[]) => {
    const [r] = await q<{ edits: number; access: number }>(
      `select (select count(*)::int from note_edits where note_id = any($1::uuid[]) and edit_type in ('shared', 'unshared')) as edits,
              (select count(*)::int from chart_access_log where patient_id = any($2::uuid[]) and action in ('share-note', 'unshare-note')) as access`,
      [noteIds, patientIds],
    );
    return r!;
  };

  const allNoteIds = () => [A, B, T].flatMap((p) => [p.soap, p.draft, p.call, p.procedure]);

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 10 });
    const { getPool } = await import("@/db/connection");
    const shared = getPool() as unknown as { ending?: boolean; ended?: boolean };
    if (shared.ending) {
      shared.ending = false;
      shared.ended = false;
    }
    lib = await import("./noteShares");
    cookieName = (await import("./session/cookie")).sessionCookieName();
    routes = {
      list: await import("@/app/api/portal/notes/route"),
      one: await import("@/app/api/portal/notes/[id]/route"),
    };
    settingBefore = await lib.readNoteSharingSetting();
    await lib.saveNoteSharingSetting(false, null);
    author = await person("Ada", "Author");
    sharer = await person("Sam", "Sharer");
    people.author = await lib.shareActor(author, "00000000-0000-4000-8000-000000000000");
    people.sharer = await lib.shareActor(sharer, "00000000-0000-4000-8000-000000000000");
    const [m] = await q<{ id: string }>(`insert into missions (name, country) values ($1, 'Testland') returning id`, [`Notes test ${run}`]);
    missionId = m!.id;
    await q(`insert into portal_mission_settings (mission_id, mode) values ($1, 'portal')`, [missionId]);
    A = await seedPatient("A");
    B = await seedPatient("B");
    T = await seedPatient("T");
  });

  afterAll(async () => {
    await lib.saveNoteSharingSetting(settingBefore, null);
    const noteIds = allNoteIds();
    await q(`delete from notifications where source_id = any($1::uuid[])`, [noteIds]).catch(() => undefined);
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query(`select set_config('firstline.chart_access_purge', 'on', true)`);
      await client.query(`delete from chart_access_log where patient_id = any($1::uuid[])`, [patientIds]);
      await client.query("commit");
    } finally {
      client.release();
    }
    if (patientIds.length) await q(`delete from patients where id = any($1::uuid[])`, [patientIds]);
    if (missionId) await q(`delete from missions where id = $1`, [missionId]);
    if (userIds.length) await q(`delete from users where id = any($1::uuid[])`, [userIds]);
    await pool.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  describe("off until an admin turns it on", () => {
    test("with the switch off, nothing can be shared and nothing is recorded", async () => {
      expect(await lib.readNoteSharingSetting()).toBe(false);
      const before = await recordCounts(allNoteIds());
      expect(await share(A, A.soap, "sharer")).toEqual({ ok: false, status: 409, code: "sharing_off" });
      expect(await recordCounts(allNoteIds())).toEqual(before);
      const chart = await lib.readStaffNoteShares(A.id);
      expect(chart).toMatchObject({ sharingOn: false, channel: "portal", refusal: "sharing_off", shares: {} });
      expect(await lib.listPortalNotes(A.id)).toEqual([]);
    });

    test("the admin switch turns it on", async () => {
      expect(await lib.saveNoteSharingSetting(true, author)).toBe(true);
      expect(await lib.readNoteSharingSetting()).toBe(true);
    });
  });

  describe("sharing rules", () => {
    test("drafts, call transcripts, Telegram patients and other patients' notes are refused, unrecorded", async () => {
      const before = await recordCounts(allNoteIds());
      expect(await share(A, A.draft, "sharer")).toEqual({ ok: false, status: 409, code: "draft" });
      expect(await share(A, A.call, "sharer")).toEqual({ ok: false, status: 409, code: "not_shareable" });
      expect(await share(T, T.soap, "sharer")).toEqual({ ok: false, status: 409, code: "not_portal" });
      expect(await share(A, B.soap, "sharer")).toEqual({ ok: false, status: 404 });
      expect(await share(A, "not-an-id", "sharer")).toEqual({ ok: false, status: 404 });
      expect(await unshare(A, A.soap, "sharer")).toEqual({ ok: false, status: 409, code: "not_shared" });
      expect(await recordCounts(allNoteIds())).toEqual(before);
      expect((await lib.readStaffNoteShares(T.id)).refusal).toBe("not_portal");
    });

    test("sharing someone else's note: one note_edits entry, one chart access row, the author told without the text", async () => {
      const outcome = await share(A, A.soap, "sharer");
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) return;
      expect(outcome.authorNotified).toBe(true);
      const edits = await q<{ id: string; edit_type: string; editor_id: string; editor_name: string; content_snapshot: Json }>(
        `select id, edit_type, editor_id, editor_name, content_snapshot from note_edits where note_id = $1 and edit_type in ('shared', 'unshared')`,
        [A.soap],
      );
      expect(edits).toHaveLength(1);
      expect(edits[0]).toMatchObject({ edit_type: "shared", editor_id: sharer, editor_name: "Dr. Sam Sharer" });
      expect(edits[0]!.content_snapshot.subjective).toBe(secret("A", "subjective"));
      expect(outcome.share?.versionId).toBe(edits[0]!.id);

      const access = await q<{ user_id: string; action: string; source: string; reason: string }>(
        `select user_id, action, source, reason from chart_access_log where patient_id = $1 and action like '%share-note'`,
        [A.id],
      );
      expect(access).toHaveLength(1);
      expect(access[0]).toMatchObject({ user_id: sharer, action: "share-note", source: "web" });
      expect(access[0]!.reason).toContain(`note ${A.soap}`);
      expect(access[0]!.reason).toContain(`version ${edits[0]!.id}`);
      expect(access[0]!.reason).not.toContain(run);

      const notices = await q<{ message: string; subject: string | null; type: string; recipient: string }>(
        `select n.message, n.subject, n.type, r.user_id as recipient
           from notifications n join notification_recipients r on r.notification_id = n.id
          where n.source_id = $1`,
        [A.soap],
      );
      expect(notices).toHaveLength(1);
      expect(notices[0]).toMatchObject({ type: "patient_update", recipient: author });
      expect(notices[0]!.message).toContain("Dr. Sam Sharer");
      expect(notices[0]!.message).toContain("SOAP note of 2026-12-10");
      expect(JSON.stringify(notices)).not.toContain(run);
    });

    test("sharing one's own note tells nobody", async () => {
      const outcome = await share(A, A.procedure, "sharer");
      expect(outcome).toMatchObject({ ok: true, authorNotified: false });
      const [n] = await q<{ n: number }>(`select count(*)::int as n from notifications where source_id = $1`, [A.procedure]);
      expect(n!.n).toBe(0);
    });

    test("the chart shows who shared and when", async () => {
      const chart = await lib.readStaffNoteShares(A.id);
      expect(chart.refusal).toBeNull();
      expect(Object.keys(chart.shares).sort()).toEqual([A.soap, A.procedure].sort());
      expect(chart.shares[A.soap]).toMatchObject({ sharedById: sharer, sharedByName: "Dr. Sam Sharer", editedSinceShared: false });
    });
  });

  describe("what the patient reads", () => {
    test("the shared version, as headed sections, named fields only", async () => {
      const list = await lib.listPortalNotes(A.id);
      expect(list.map((n) => n.id)).toEqual([A.procedure, A.soap]);
      expect(list[1]).toMatchObject({ kind: "subjective", author: "Dr. Ada Author", writtenAt: "2026-12-10T09:00:00.000Z" });
      const note = await lib.getPortalNote(A.id, A.soap);
      expect(note?.sections).toEqual([
        { heading: "noteSubjective", text: secret("A", "subjective") },
        { heading: "noteObjective", text: secret("A", "objective") },
        { heading: "noteAssessment", text: secret("A", "assessment") },
        { heading: "notePlan", text: secret("A", "plan") },
        { heading: "noteDiagnosisCodes", codes: [{ code: "J45.909", description: "Asthma, made up" }] },
      ]);
      expect(JSON.stringify(note)).not.toContain("never shown");
    });

    test("an edit after sharing: the patient keeps the shared version, the chart says edited since shared", async () => {
      await q(`update notes set content = $2::json where id = $1`, [
        A.soap,
        JSON.stringify({ subjective: "changed later", objective: "", assessment: "", plan: "" }),
      ]);
      expect((await lib.readStaffNoteShares(A.id)).shares[A.soap]?.editedSinceShared).toBe(true);
      expect((await lib.getPortalNote(A.id, A.soap))?.sections[0]?.text).toBe(secret("A", "subjective"));
      // Sharing again shares the current version.
      expect((await share(A, A.soap, "author")).ok).toBe(true);
      expect((await lib.readStaffNoteShares(A.id)).shares[A.soap]?.editedSinceShared).toBe(false);
      expect((await lib.getPortalNote(A.id, A.soap))?.sections).toEqual([{ heading: "noteSubjective", text: "changed later" }]);
    });

    test("unsharing hides it at once, is recorded, tells nobody; unsharing again is refused", async () => {
      const notices = async () =>
        (await q<{ n: number }>(`select count(*)::int as n from notifications where source_id = $1`, [A.soap]))[0]!.n;
      const before = await notices();
      expect(await unshare(A, A.soap, "sharer")).toEqual({ ok: true, share: null, authorNotified: false });
      expect(await notices()).toBe(before);
      expect(await lib.getPortalNote(A.id, A.soap)).toBeNull();
      expect((await lib.listPortalNotes(A.id)).map((n) => n.id)).toEqual([A.procedure]);
      expect((await lib.readStaffNoteShares(A.id)).shares[A.soap]).toBeUndefined();
      const [edits] = await q<{ kinds: string[] }>(
        `select array_agg(edit_type::text order by created_at) as kinds from note_edits where note_id = $1 and edit_type in ('shared', 'unshared')`,
        [A.soap],
      );
      expect(edits!.kinds).toEqual(["shared", "shared", "unshared"]);
      const access = await q<{ action: string; reason: string }>(
        `select action, reason from chart_access_log where patient_id = $1 and reason like $2 order by occurred_at`,
        [A.id, `%note ${A.soap}%`],
      );
      expect(access.map((r) => r.action)).toEqual(["share-note", "share-note", "unshare-note"]);
      // The unshare row names the version it withdrew: the second share.
      expect(access[2]!.reason).toBe(access[1]!.reason);
      const counts = await recordCounts(allNoteIds());
      expect(await unshare(A, A.soap, "sharer")).toEqual({ ok: false, status: 409, code: "not_shared" });
      expect(await recordCounts(allNoteIds())).toEqual(counts);
    });

    test("a published note turned back into a draft is not shown", async () => {
      expect((await share(B, B.soap, "sharer")).ok).toBe(true);
      await q(`update notes set draft = true where id = $1`, [B.soap]);
      try {
        expect(await lib.getPortalNote(B.id, B.soap)).toBeNull();
      } finally {
        await q(`update notes set draft = false where id = $1`, [B.soap]);
      }
      expect(await lib.getPortalNote(B.id, B.soap)).not.toBeNull();
    });
  });

  describe("isolation: each patient reads only their own shared notes", () => {
    type Reader = (patientId: string, noteId: string) => Promise<unknown | null>;

    /** Every (patient, note) pair where a patient reads a note that isn't shared with them. */
    async function leaks(read: Reader): Promise<string[]> {
      const found: string[] = [];
      const mine: Record<string, Set<string>> = {
        [A.id]: new Set((await lib.listPortalNotes(A.id)).map((n) => n.id)),
        [B.id]: new Set((await lib.listPortalNotes(B.id)).map((n) => n.id)),
      };
      for (const reader of [A, B]) {
        for (const owner of [A, B, T]) {
          for (const noteId of [owner.soap, owner.draft, owner.call, owner.procedure]) {
            const allowed = owner.id === reader.id && mine[reader.id]!.has(noteId);
            const got = await read(reader.id, noteId);
            if (!allowed && got !== null) found.push(`${reader === A ? "A" : "B"} read ${noteId}`);
          }
        }
      }
      return found;
    }

    test("the real reader leaks nothing", async () => {
      expect((await lib.listPortalNotes(B.id)).map((n) => n.id)).toEqual([B.soap]);
      expect(await leaks((p, n) => lib.getPortalNote(p, n))).toEqual([]);
    });

    test("bite: the same check catches a reader that ignores whose note it is", async () => {
      // A reader with the patient check taken out: it answers any shared note to anyone.
      const owners = new Map([A, B, T].flatMap((p) => [p.soap, p.draft, p.call, p.procedure].map((n) => [n, p.id] as const)));
      const leaky: Reader = (_patientId, noteId) => lib.getPortalNote(owners.get(noteId)!, noteId);
      const found = await leaks(leaky);
      expect(found).toContain(`A read ${B.soap}`);
      expect(found).toContain(`B read ${A.procedure}`);
    });

    test("sharing switched off hides every note; shares stay listed in the chart and can still be stopped", async () => {
      await lib.saveNoteSharingSetting(false, author);
      try {
        expect(await lib.listPortalNotes(B.id)).toEqual([]);
        expect(await lib.getPortalNote(B.id, B.soap)).toBeNull();
        const chart = await lib.readStaffNoteShares(B.id);
        expect(chart.refusal).toBe("sharing_off");
        expect(Object.keys(chart.shares)).toEqual([B.soap]);
        expect(await share(B, B.procedure, "sharer")).toEqual({ ok: false, status: 409, code: "sharing_off" });
      } finally {
        await lib.saveNoteSharingSetting(true, author);
      }
    });
  });

  describe("the portal routes answer only for the signed-in patient", () => {
    test("no session: 401 on both routes", async () => {
      expect((await routes.list.GET(request("/api/portal/notes", null))).status).toBe(401);
      expect((await routes.one.GET(request(`/api/portal/notes/${A.procedure}`, null), params(A.procedure))).status).toBe(401);
    });

    test("GET /notes: each patient's own list, none of the other's ids", async () => {
      const a = (await (await routes.list.GET(request("/api/portal/notes", A))).json()) as { notes: { id: string }[] };
      expect(a.notes.map((n) => n.id)).toEqual([A.procedure]);
      const b = (await (await routes.list.GET(request("/api/portal/notes", B))).json()) as { notes: { id: string }[] };
      expect(b.notes.map((n) => n.id)).toEqual([B.soap]);
      expect(JSON.stringify(a)).not.toContain(B.soap);
    });

    test("GET /notes/{id}: A gets A's shared note; B's note, an unshared one, drafts and junk get the same 404", async () => {
      const mine = await routes.one.GET(request(`/api/portal/notes/${A.procedure}`, A), params(A.procedure));
      expect(mine.status).toBe(200);
      expect(((await mine.json()) as Json).id).toBe(A.procedure);
      for (const other of [B.soap, A.soap, A.draft, A.call, T.soap, "nope", crypto.randomUUID()]) {
        const res = await routes.one.GET(request(`/api/portal/notes/${other}`, A), params(other));
        expect(res.status).toBe(404);
        expect(await res.json()).toEqual({ code: "not_found" });
      }
      const theirs = await routes.one.GET(request(`/api/portal/notes/${A.procedure}`, B), params(A.procedure));
      expect(theirs.status).toBe(404);
    });
  });
});
