// apps/web/lib/portal/documents.db.test.ts
//
// Documents and My health on the real tables (docs/features/patient-portal/phases/
// 7-documents-and-health.md): each patient gets only their own rows, through the lib and
// through the four routes with a real portal sign-in. Patient A asks for patient B's ids and
// gets nothing.
//
// Runs only when PORTAL_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` (seeded or not). It makes its own mission and
// made-up patients, switches only that mission to the portal, and deletes all of it at the end.
// Run it in its own `bun test` process: it ends the app's connection pool when it finishes.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { Pool } from "pg";
import { NO_KNOWN_ALLERGIES } from "@firstline/shared/clinical";

const url = process.env.PORTAL_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const BASE = process.env.NEXTAUTH_URL ?? "http://localhost:3000";

type Json = Record<string, unknown>;

describe.skipIf(!url)("portal documents and My health on the real tables", () => {
  let pool: Pool;
  let docs: typeof import("./documents");
  let cookieName: string;
  let origin: string;
  let routes: {
    documents: typeof import("@/app/api/portal/documents/route");
    prescription: typeof import("@/app/api/portal/prescriptions/[id]/route");
    intake: typeof import("@/app/api/portal/intake/route");
    health: typeof import("@/app/api/portal/health/route");
  };

  const q = async <T = Json>(text: string, values: unknown[] = []) => (await pool.query(text, values)).rows as T[];

  const run = crypto.randomUUID().slice(0, 8);
  const patientIds: string[] = [];
  let missionId = "";
  let chatSeq = 0;
  const newChat = () => `6${String(parseInt(run, 16) % 1e8).padStart(8, "0")}${String(chatSeq++).padStart(3, "0")}`;

  interface Seeded {
    id: string;
    chat: string;
    token: string;
    rxSent: string;
    rxCancelled: string;
    rxUnsent: string;
    visitNew: string;
    visitOld: string;
    visitRemoved: string;
    items: { allergy: string; nka: string; inactive: string; medication: string; problem: string; surgery: string };
  }
  let A: Seeded;
  let B: Seeded;

  // Made-up QR payload: only the shape the pages check.
  const qrOf = (who: string) => ["data:image/png;base64", Buffer.from(`qr-${who}-${run}`).toString("base64")].join(",");

  async function seedPatient(who: "A" | "B"): Promise<Seeded> {
    const chat = newChat();
    const [p] = await q<{ id: string }>(
      `insert into patients (first_name, last_name, language, mission_id, telegram_chat_id)
       values ($1, $2, 'French', $3, $4) returning id`,
      [`Docs${who}`, `Portal ${run}`, missionId, chat],
    );
    const id = p!.id;
    patientIds.push(id);

    const rx = async (opts: { sent: boolean; cancelled?: boolean; medicine: string; day: number }) => {
      const [r] = await q<{ id: string }>(
        `insert into rx_orders (patient_id, rx_order_id, prescribing_dr, dr_email, dr_id, prescribed_date,
           valid_till, city, prescriptions, pharmacy_qr_code, rx_status, patient_link_sent_at, cancelled_at)
         values ($1, $2, $3, 'dr@example.test', 'dr-1', $4, $4::timestamptz + interval '30 days', 'Testville',
           $5::json, $6, 'not reviewed', $7, $8) returning id`,
        [
          id,
          crypto.randomUUID(),
          `Dr. ${who}`,
          `2026-12-${String(opts.day).padStart(2, "0")}T10:00:00Z`,
          JSON.stringify([{ medication: opts.medicine, dosage: "1 tablet", frequency: "twice a day", diagnosis: `diag ${who}` }]),
          qrOf(who),
          opts.sent ? `2026-12-${String(opts.day).padStart(2, "0")}T11:00:00Z` : null,
          opts.cancelled ? `2026-12-${String(opts.day + 1).padStart(2, "0")}T10:00:00Z` : null,
        ],
      );
      return r!.id;
    };
    const rxSent = await rx({ sent: true, medicine: `Medicine ${who} sent`, day: 10 });
    const rxCancelled = await rx({ sent: true, cancelled: true, medicine: `Medicine ${who} cancelled`, day: 5 });
    const rxUnsent = await rx({ sent: false, medicine: `Medicine ${who} unsent`, day: 12 });

    const visit = async (cls: string, status: string, day: number, reason: string) => {
      const [v] = await q<{ id: string }>(
        `insert into patient_encounters (patient_id, class, status, start_at, reason_text, recorded_by_name, note)
         values ($1, $2, $3, $4, $5, $6, $7) returning id`,
        [id, cls, status, `2026-12-${String(day).padStart(2, "0")}T09:00:00Z`, reason, `Clinician ${who}`, `secret note ${who} ${run}`],
      );
      return v!.id;
    };
    const visitNew = await visit("VR", "finished", 15, `Reason ${who} new`);
    const visitOld = await visit("AMB", "finished", 3, `Reason ${who} old`);
    const visitRemoved = await visit("HH", "entered_in_error", 8, `Reason ${who} removed`);

    const obs = async (encounterId: string, category: string, code: string, text: string, value: number | null, unit: string, extra: Json = {}) =>
      q(
        `insert into patient_observations (patient_id, encounter_id, category, code_system, code, text, value_num, unit,
           components, effective_at, status, note)
         values ($1, $2, $3, 'http://loinc.org', $4, $5, $6, $7, $8::jsonb, now(), $9, $10)`,
        [id, encounterId, category, code, text, value, unit, extra.components ? JSON.stringify(extra.components) : null, extra.status ?? "final", `obs note ${run}`],
      );
    await obs(visitNew, "vital_signs", "8310-5", "Temperature", 37.4, "Cel");
    await obs(visitNew, "vital_signs", "85354-9", "Blood pressure", null, "mm[Hg]", {
      components: [
        { code: "8480-6", value: 121, unit: "mm[Hg]" },
        { code: "8462-4", value: 79, unit: "mm[Hg]" },
      ],
    });
    await obs(visitNew, "laboratory", "718-7", "Hemoglobin", 13.1, "g/dL");
    await obs(visitOld, "vital_signs", "29463-7", "Weight", 154, "[lb_av]");
    await obs(visitOld, "vital_signs", "8867-4", "Pulse", 70, "/min", { status: "entered_in_error" });

    const item = async (kind: string, text: string, extra: Json = {}) => {
      const [r] = await q<{ id: string }>(
        `insert into patient_list_items (patient_id, kind, text, status, reaction, dose_text, source, code, code_system, note)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
        [
          id,
          kind,
          text,
          extra.status ?? "active",
          extra.reaction ?? null,
          extra.doseText ?? null,
          extra.source ?? "clinician",
          extra.code ?? null,
          extra.codeSystem ?? null,
          `item note ${run}`,
        ],
      );
      return r!.id;
    };
    const items = {
      allergy: await item("allergy", `Allergy ${who}`, { reaction: "Rash", source: "patient" }),
      nka: await item("allergy", NO_KNOWN_ALLERGIES.text, { code: NO_KNOWN_ALLERGIES.code, codeSystem: NO_KNOWN_ALLERGIES.codeSystem }),
      inactive: await item("allergy", `Old allergy ${who}`, { status: "inactive" }),
      medication: await item("medication", `Medicine ${who} daily`, { doseText: "500 mg" }),
      problem: await item("problem", `Problem ${who}`),
      surgery: await item("surgery", `Surgery ${who}`),
    };

    const { issueLink, signInWithLink } = await import("./session/links");
    const signIn = await signInWithLink(await issueLink(id, chat), `test ${run} ${who}`);
    if (!signIn.ok) throw new Error(`sign-in failed for ${who}: ${signIn.code}`);
    return { id, chat, token: signIn.session.token, rxSent, rxCancelled, rxUnsent, visitNew, visitOld, visitRemoved, items };
  }

  const request = (path: string, who: Seeded | null, init: { method?: string; origin?: string | null } = {}) => {
    const headers: Record<string, string> = {};
    if (who) headers.cookie = `${cookieName}=${who.token}`;
    if (init.origin) headers.origin = init.origin;
    return new NextRequest(`${BASE}${path}`, { method: init.method ?? "GET", headers });
  };
  const params = (id: string) => ({ params: Promise.resolve({ id }) });

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 10 });
    // Another suite in the same bun process may have ended the app's shared pool (see
    // signin.db.test.ts): let it take connections again; it is ended again below.
    const { getPool } = await import("@/db/connection");
    const shared = getPool() as unknown as { ending?: boolean; ended?: boolean };
    if (shared.ending) {
      shared.ending = false;
      shared.ended = false;
    }
    docs = await import("./documents");
    cookieName = (await import("./session/cookie")).sessionCookieName();
    origin = (await import("./session/requestChecks")).serverOrigin()!;
    routes = {
      documents: await import("@/app/api/portal/documents/route"),
      prescription: await import("@/app/api/portal/prescriptions/[id]/route"),
      intake: await import("@/app/api/portal/intake/route"),
      health: await import("@/app/api/portal/health/route"),
    };
    const [m] = await q<{ id: string }>(`insert into missions (name, country) values ($1, 'Testland') returning id`, [
      `Docs test ${run}`,
    ]);
    missionId = m!.id;
    await q(`insert into portal_mission_settings (mission_id, mode) values ($1, 'portal')`, [missionId]);
    A = await seedPatient("A");
    B = await seedPatient("B");
    // B was sent the intake form; A never was.
    await q(
      `insert into telegram_intake_tokens (token, patient_id, telegram_chat_id, created_at, expires_at, is_valid, submitted, submitted_at)
       values ($1, $2, $3, '2026-12-01T08:00:00Z', now() + interval '1 day', false, true, '2026-12-02T08:00:00Z')`,
      [`tok-b-${run}`, B.id, B.chat],
    );
  });

  afterAll(async () => {
    if (patientIds.length) await q(`delete from patients where id = any($1::uuid[])`, [patientIds]);
    if (missionId) await q(`delete from missions where id = $1`, [missionId]);
    await pool.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  describe("the lib reads one patient's rows", () => {
    test("prescriptions: only the ones sent to this patient, newest first", async () => {
      const list = await docs.listPortalPrescriptions(A.id);
      expect(list.map((p) => p.id)).toEqual([A.rxSent, A.rxCancelled]);
      expect(list.map((p) => p.status)).toEqual(["ready", "cancelled"]);
      expect(list[0]!.medicines).toEqual(["Medicine A sent"]);
      expect(JSON.stringify(list)).not.toContain("data:image");
    });

    test("a prescription of another patient, an unsent one, or a non-id is not found", async () => {
      expect(await docs.getPortalPrescription(A.id, B.rxSent)).toBeNull();
      expect(await docs.getPortalPrescription(A.id, A.rxUnsent)).toBeNull();
      expect(await docs.getPortalPrescription(A.id, "not-an-id")).toBeNull();
      expect(await docs.getPortalPrescription(A.id, "' or 1=1 --")).toBeNull();
      const mine = await docs.getPortalPrescription(A.id, A.rxSent);
      expect(mine?.pharmacyQr).toBe(qrOf("A"));
      expect((await docs.getPortalPrescription(A.id, A.rxCancelled))?.pharmacyQr).toBeNull();
    });

    test("visits: removed ones out, vital signs only, never a note", async () => {
      const visits = await docs.listPortalVisits(A.id);
      expect(visits.map((v) => v.id)).toEqual([A.visitNew, A.visitOld]);
      expect(visits[0]).toMatchObject({ kind: "VR", reason: "Reason A new", clinician: "Clinician A" });
      expect(visits[0]!.readings.map((r) => r.code).sort()).toEqual(["8310-5", "85354-9"]);
      expect(visits[1]!.readings.map((r) => [r.code, r.valueNum, r.unit])).toEqual([["29463-7", 154, "[lb_av]"]]);
      const text = JSON.stringify(visits);
      for (const hidden of ["secret note", "obs note", "Hemoglobin", B.visitNew, "Reason B"]) expect(text).not.toContain(hidden);
    });

    test("intake: sent and answered dates from the patient's own tokens; answered as the form decides", async () => {
      expect(await docs.portalIntakeState(A.id)).toEqual({ sentAt: null, submittedAt: null, answered: false });
      expect(await docs.portalIntakeState(B.id)).toEqual({
        sentAt: "2026-12-01T08:00:00.000Z",
        submittedAt: "2026-12-02T08:00:00.000Z",
        answered: false,
      });
      await q(`update patients set has_submitted_info = true where id = $1`, [B.id]);
      try {
        expect((await docs.portalIntakeState(B.id)).answered).toBe(true);
      } finally {
        await q(`update patients set has_submitted_info = false where id = $1`, [B.id]);
      }
    });

    test("My health: active allergies (no known allergies in French), medicines, problems; patient items marked", async () => {
      const health = await docs.portalHealth({ patientId: A.id, language: null });
      expect(health.allergies.map((i) => [i.id, i.text, i.fromPatient])).toEqual([
        [A.items.allergy, "Allergy A", true],
        [A.items.nka, "Aucune allergie connue", false],
      ]);
      expect(health.medications.map((i) => [i.id, i.doseText])).toEqual([[A.items.medication, "500 mg"]]);
      expect(health.problems.map((i) => i.id)).toEqual([A.items.problem]);
      const text = JSON.stringify(health);
      for (const hidden of ["item note", "Old allergy", "Surgery", "Allergy B", B.items.problem]) expect(text).not.toContain(hidden);
      const english = await docs.portalHealth({ patientId: A.id, language: "English" });
      expect(english.allergies[1]!.text).toBe("No known allergies");
    });
  });

  describe("the routes answer only for the signed-in patient", () => {
    test("no session: 401 signed_out on every route", async () => {
      expect((await routes.documents.GET(request("/api/portal/documents", null))).status).toBe(401);
      expect((await routes.health.GET(request("/api/portal/health", null))).status).toBe(401);
      expect((await routes.prescription.GET(request(`/api/portal/prescriptions/${A.rxSent}`, null), params(A.rxSent))).status).toBe(401);
      const intake = await routes.intake.POST(request("/api/portal/intake", null, { method: "POST", origin }));
      expect(intake.status).toBe(401);
      expect(await intake.json()).toEqual({ code: "signed_out" });
    });

    test("GET /documents: A's prescriptions and visits, none of B's ids", async () => {
      const res = await routes.documents.GET(request("/api/portal/documents", A));
      expect(res.status).toBe(200);
      const body = (await res.json()) as { prescriptions: { id: string }[]; visits: { id: string }[]; intake: Json };
      expect(body.prescriptions.map((p) => p.id)).toEqual([A.rxSent, A.rxCancelled]);
      expect(body.visits.map((v) => v.id)).toEqual([A.visitNew, A.visitOld]);
      expect(body.intake).toEqual({ sentAt: null, submittedAt: null, answered: false });
      const text = JSON.stringify(body);
      for (const id of [B.rxSent, B.rxCancelled, B.rxUnsent, B.visitNew, B.visitOld, A.rxUnsent, A.visitRemoved]) {
        expect(text).not.toContain(id);
      }
    });

    test("GET /prescriptions/{id}: A gets A's; B's ids, an unsent one and junk get the same 404", async () => {
      const mine = await routes.prescription.GET(request(`/api/portal/prescriptions/${A.rxSent}`, A), params(A.rxSent));
      expect(mine.status).toBe(200);
      const body = (await mine.json()) as Json;
      expect(body.id).toBe(A.rxSent);
      expect(body.pharmacyQr).toBe(qrOf("A"));
      for (const other of [B.rxSent, B.rxCancelled, B.rxUnsent, A.rxUnsent, "nope", crypto.randomUUID()]) {
        const res = await routes.prescription.GET(request(`/api/portal/prescriptions/${other}`, A), params(other));
        expect(res.status).toBe(404);
        expect(await res.json()).toEqual({ code: "not_found" });
      }
      // And the other way round.
      const theirs = await routes.prescription.GET(request(`/api/portal/prescriptions/${A.rxSent}`, B), params(A.rxSent));
      expect(theirs.status).toBe(404);
    });

    test("opening a prescription in the portal doesn't stamp it as opened through the code page", async () => {
      const before = await q(
        `select patient_link_opened_at, patient_link_open_count, patient_link_failed_count, updated_at from rx_orders where id = $1`,
        [A.rxSent],
      );
      await routes.prescription.GET(request(`/api/portal/prescriptions/${A.rxSent}`, A), params(A.rxSent));
      const after = await q(
        `select patient_link_opened_at, patient_link_open_count, patient_link_failed_count, updated_at from rx_orders where id = $1`,
        [A.rxSent],
      );
      expect(after).toEqual(before);
      expect(before[0]!.patient_link_opened_at).toBeNull();
    });

    test("GET /health: A's items only", async () => {
      const res = await routes.health.GET(request("/api/portal/health", A));
      expect(res.status).toBe(200);
      const body = (await res.json()) as Record<string, { id: string }[]>;
      expect(body.allergies!.map((i) => i.id)).toEqual([A.items.allergy, A.items.nka]);
      const text = JSON.stringify(body);
      for (const id of Object.values(B.items)) expect(text).not.toContain(id);
    });

    test("POST /intake: 403 from another origin; else the form's address, the same token on the next tap", async () => {
      expect((await routes.intake.POST(request("/api/portal/intake", A, { method: "POST" }))).status).toBe(403);
      expect(
        (await routes.intake.POST(request("/api/portal/intake", A, { method: "POST", origin: "https://elsewhere.example" }))).status,
      ).toBe(403);
      const first = await routes.intake.POST(request("/api/portal/intake", A, { method: "POST", origin }));
      expect(first.status).toBe(200);
      const { url: formUrl } = (await first.json()) as { url: string };
      expect(formUrl).toMatch(/^\/telegram-patient\/[0-9a-f]{64}$/);
      const second = (await (await routes.intake.POST(request("/api/portal/intake", A, { method: "POST", origin }))).json()) as { url: string };
      expect(second.url).toBe(formUrl);
      const tokens = await q<{ patient_id: string; telegram_chat_id: string }>(
        `select patient_id, telegram_chat_id from telegram_intake_tokens where token = $1`,
        [formUrl.split("/").pop()],
      );
      expect(tokens).toEqual([{ patient_id: A.id, telegram_chat_id: A.chat }]);
      // B's used-up token is not reused for B either: B gets a fresh one of B's own.
      const forB = (await (await routes.intake.POST(request("/api/portal/intake", B, { method: "POST", origin }))).json()) as { url: string };
      expect(forB.url).not.toBe(formUrl);
      expect(forB.url).not.toContain(`tok-b-${run}`);
      const bTokens = await q<{ patient_id: string }>(`select patient_id from telegram_intake_tokens where token = $1`, [
        forB.url.split("/").pop(),
      ]);
      expect(bTokens).toEqual([{ patient_id: B.id }]);
    });

    test("a patient whose mission goes back to Telegram is signed out of these routes", async () => {
      await q(`update portal_mission_settings set mode = 'telegram' where mission_id = $1`, [missionId]);
      try {
        const res = await routes.documents.GET(request("/api/portal/documents", A));
        expect(res.status).toBe(401);
        expect(await res.json()).toEqual({ code: "signed_out", reason: "mode_changed" });
      } finally {
        await q(`update portal_mission_settings set mode = 'portal' where mission_id = $1`, [missionId]);
      }
    });
  });
});
