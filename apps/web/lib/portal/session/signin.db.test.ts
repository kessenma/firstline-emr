// apps/web/lib/portal/session/signin.db.test.ts
//
// Portal sign-in on the real tables (docs/features/patient-portal/phases/2-sign-in.md): the 17
// checks of spikes/patient-portal/001-signin, ported, plus what the phase adds on top (session
// lengths from the mission, the channel check, relinking, the reader's end reasons, the sweep).
//
// Runs only when PORTAL_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` (seeded or not). It makes its own mission and
// made-up patients, switches only that mission to the portal, and deletes all of it at the end.
// Run it in its own `bun test` process: it ends the app's connection pool when it finishes.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";

const url = process.env.PORTAL_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("portal sign-in on the real tables", () => {
  let pool: Pool;
  let links: typeof import("./links");
  let pairing: typeof import("./pairing");
  let sessions: typeof import("./sessions");
  let read: typeof import("./read");
  let sweep: typeof import("./sweep");
  let tokens: typeof import("./tokens");
  let timings: typeof import("@firstline/shared/patient-portal")["PORTAL_TIMINGS"];

  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];

  const run = crypto.randomUUID().slice(0, 8);
  const missions: string[] = [];
  const patientIds: string[] = [];
  const chats: string[] = [];
  let chatSeq = 0;
  const newChat = () => {
    // Made-up Telegram chat ids: 9 digits from the run, 3 from a counter.
    const chat = `7${String(parseInt(run, 16) % 1e8).padStart(8, "0")}${String(chatSeq++).padStart(3, "0")}`;
    chats.push(chat);
    return chat;
  };

  async function newMission(mode: "telegram" | "portal" | "chooser" | null, lengths?: { idle: number | null; max: number | null }) {
    const [m] = await q<{ id: string }>(
      `insert into missions (name, country) values ($1, 'Testland') returning id`,
      [`Portal test ${run} ${missions.length}`],
    );
    missions.push(m!.id);
    if (mode) {
      await q(
        `insert into portal_mission_settings (mission_id, mode, idle_minutes, max_hours) values ($1, $2, $3, $4)`,
        [m!.id, mode, lengths?.idle ?? null, lengths?.max ?? null],
      );
    }
    return m!.id;
  }

  let portalMission: string;

  async function newPatient(missionId: string = portalMission, chat: string | null = newChat()) {
    const [p] = await q<{ id: string }>(
      `insert into patients (first_name, last_name, language, mission_id, telegram_chat_id)
       values ('Test', $1, 'Arabic', $2, $3) returning id`,
      [`Portal ${run}`, missionId, chat],
    );
    patientIds.push(p!.id);
    return { id: p!.id, chat: chat! };
  }

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 30 });
    // Another suite of this group (lib/patient-channel/decide.db.test.ts) ends the app's shared
    // pool in its afterAll, and bun runs the group's files in one process. Let the pool take new
    // connections again so this file passes after it too (it is ended again below).
    const { getPool } = await import("@/db/connection");
    const shared = getPool() as unknown as { ending?: boolean; ended?: boolean };
    if (shared.ending) {
      shared.ending = false;
      shared.ended = false;
    }
    links = await import("./links");
    pairing = await import("./pairing");
    sessions = await import("./sessions");
    read = await import("./read");
    sweep = await import("./sweep");
    tokens = await import("./tokens");
    timings = (await import("@firstline/shared/patient-portal")).PORTAL_TIMINGS;
    portalMission = await newMission("portal");
  });

  afterAll(async () => {
    if (patientIds.length) await q(`delete from patients where id = any($1::uuid[])`, [patientIds]);
    if (chats.length) {
      await q(`delete from portal_code_attempts where chat_id = any($1)`, [chats]);
      await q(`delete from portal_pairings where chat_id = any($1)`, [chats]);
      await q(`delete from telegram_threads where chat_id = any($1)`, [chats]);
    }
    await q(`delete from portal_pairings where device_label like $1`, [`test ${run}%`]);
    if (missions.length) await q(`delete from missions where id = any($1::uuid[])`, [missions]);
    await pool.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  const signIn = async (patient: { id: string; chat: string }) => {
    const t = await links.issueLink(patient.id, patient.chat);
    const result = await links.signInWithLink(t, "test device");
    if (!result.ok) throw new Error(`sign-in failed: ${result.code}`);
    return result.session;
  };

  // ── A. one-time link from the bot (spike checks 1-6) ──────────────────────────────────────

  describe("A. one-time link from the bot", () => {
    test("1. works once, then never again", async () => {
      const p = await newPatient();
      const t = await links.issueLink(p.id, p.chat);
      const first = await links.signInWithLink(t, "test");
      expect(first.ok && first.patientId).toBe(p.id);
      expect(await links.signInWithLink(t, "test")).toEqual({ ok: false, code: "link_not_usable" });
    });

    test("2. 20 browsers racing for the same link: exactly one gets in", async () => {
      const p = await newPatient();
      const t = await links.issueLink(p.id, p.chat);
      const results = await Promise.all(Array.from({ length: 20 }, () => links.signInWithLink(t, "race")));
      expect(results.filter((r) => r.ok).length).toBe(1);
      const [{ n }] = await q<{ n: number }>(
        `select count(*)::int as n from portal_sessions where patient_id = $1`,
        [p.id],
      );
      expect(n).toBe(1);
    });

    test("3. an expired link is refused", async () => {
      const p = await newPatient();
      const t = await links.issueLink(p.id, p.chat);
      await q(`update portal_signin_links set expires_at = now() - interval '1 second' where token_hash = $1`, [
        tokens.hashToken(t),
      ]);
      expect(await links.signInWithLink(t, "test")).toEqual({ ok: false, code: "link_not_usable" });
    });

    test("4. wrong, short and odd tokens are refused", async () => {
      expect(await links.claimLink("x".repeat(43))).toBeNull();
      expect(await links.claimLink("short")).toBeNull();
      expect(await links.claimLink(undefined)).toBeNull();
      expect(await links.claimLink({ token: "x" })).toBeNull();
      expect(await links.claimLink("'; drop table patients; --".padEnd(43, "a"))).toBeNull();
    });

    test("5. asking for a 4th link revokes the oldest live one", async () => {
      const p = await newPatient();
      const issued: string[] = [];
      for (let i = 0; i <= timings.maxLiveLinks; i++) {
        issued.push(await links.issueLink(p.id, p.chat));
        await Bun.sleep(5);
      }
      expect((await links.signInWithLink(issued[0], "test")).ok).toBe(false);
      expect((await links.signInWithLink(issued[timings.maxLiveLinks]!, "test")).ok).toBe(true);
    });

    test("6. the database holds hashes only", async () => {
      const p = await newPatient();
      const t = await links.issueLink(p.id, p.chat);
      const [{ n }] = await q<{ n: number }>(
        `select count(*)::int as n from portal_signin_links where token_hash = $1`,
        [t],
      );
      expect(n).toBe(0);
      const s = await signIn(p);
      const [{ m }] = await q<{ m: number }>(`select count(*)::int as m from portal_sessions where token_hash = $1`, [
        s.token,
      ]);
      expect(m).toBe(0);
    });
  });

  // ── Sessions (spike checks 7-9, and the phase's reader) ───────────────────────────────────

  describe("sessions", () => {
    test("7. idle for longer than the session's own length: signed out with reason idle", async () => {
      const p = await newPatient();
      const s = await signIn(p);
      expect((await read.checkPortalSession(s.token)).ok).toBe(true);
      await q(
        `update portal_sessions set last_seen_at = now() - make_interval(mins => idle_minutes + 1) where id = $1`,
        [s.sessionId],
      );
      expect(await read.checkPortalSession(s.token)).toEqual({ ok: false, reason: "idle" });
      // The row is ended once; asking again gives the same reason.
      expect(await read.checkPortalSession(s.token)).toEqual({ ok: false, reason: "idle" });
      const [row] = await q<{ end_reason: string }>(`select end_reason from portal_sessions where id = $1`, [s.sessionId]);
      expect(row!.end_reason).toBe("idle");
    });

    test("8. past the absolute limit: signed out even if active (max_age)", async () => {
      const p = await newPatient();
      const s = await signIn(p);
      await q(`update portal_sessions set expires_at = now() - interval '1 second' where id = $1`, [s.sessionId]);
      expect(await read.checkPortalSession(s.token)).toEqual({ ok: false, reason: "max_age" });
    });

    test("9. sign out everywhere ends every device", async () => {
      const p = await newPatient();
      const a = await signIn(p);
      const b = await signIn(p);
      expect(await sessions.endPatientSessions(p.id, "signed_out_everywhere")).toBe(2);
      expect(await read.checkPortalSession(a.token)).toEqual({ ok: false, reason: "signed_out_everywhere" });
      expect(await read.checkPortalSession(b.token)).toEqual({ ok: false, reason: "signed_out_everywhere" });
    });

    test("sign out ends only this device", async () => {
      const p = await newPatient();
      const a = await signIn(p);
      const b = await signIn(p);
      expect(await sessions.endSession(a.sessionId, "signed_out")).toBe(true);
      expect(await sessions.endSession(a.sessionId, "idle")).toBe(false);
      expect(await read.checkPortalSession(a.token)).toEqual({ ok: false, reason: "signed_out" });
      expect((await read.checkPortalSession(b.token)).ok).toBe(true);
    });

    test("signed out from another device: the ended device says so, the one that pressed it its own text", async () => {
      const { NextRequest } = await import("next/server");
      const { sessionCookieName } = await import("./cookie");
      const { serverOrigin } = await import("./requestChecks");
      const { endTextFor, signedOutReason } = await import("./endTexts");
      const { signOutDevice } = await import("../me");
      const signOutRoute = await import("@/app/api/portal/sign-out/route");
      const cookie = sessionCookieName();
      // What /portal/signed-out says for a browser holding `token` (null: its cookie was cleared)
      // that was sent there with `?reason=` (app/portal/signed-out/page.tsx).
      const pageText = async (token: string | null, addressReason: "signed_out" | "signed_out_everywhere" | null) => {
        const facts = token ? await read.peekPortalSession({ get: () => ({ value: token }) }) : null;
        const ended = signedOutReason(facts?.reason, addressReason);
        return endTextFor({ ...ended, idleMinutes: 30, maxHours: 12, clinic: "Hope Clinic", language: "English" });
      };
      const pressSignOut = async (token: string, everywhere: boolean) => {
        const res = await signOutRoute.POST(
          new NextRequest("http://localhost:3590/api/portal/sign-out", {
            method: "POST",
            headers: { cookie: `${cookie}=${token}`, origin: serverOrigin()!, "content-type": "application/json" },
            body: JSON.stringify({ everywhere }),
          }),
        );
        expect(res.status).toBe(204);
        // The browser that pressed it loses its cookie, so its page reads the address.
        expect(res.headers.get("set-cookie") ?? "").toContain(`${cookie}=;`);
        expect(res.headers.get("set-cookie") ?? "").toContain("Max-Age=0");
      };
      const elsewhere = "You were signed out from another device.";

      const p = await newPatient();
      // Sign out on another device's row of the devices list (Me → Your devices).
      const a = await signIn(p);
      const b = await signIn(p);
      const check = await read.checkPortalSession(a.token);
      if (!check.ok) throw new Error("device A should be signed in");
      expect(await signOutDevice(check.session, b.sessionId)).toBe(true);
      expect(await pageText(b.token, null)).toBe(elsewhere);
      expect((await read.checkPortalSession(a.token)).ok).toBe(true);

      // Sign out everywhere, pressed on A: A reads its own text, C the other-device one.
      const c = await signIn(p);
      await pressSignOut(a.token, true);
      expect(await pageText(null, "signed_out_everywhere")).toBe("You signed out on every device.");
      expect(await pageText(c.token, null)).toBe(elsewhere);

      // Sign out on this device only: its own text, as before.
      const d = await signIn(p);
      await pressSignOut(d.token, false);
      expect(await pageText(null, "signed_out")).toBe("You signed out.");
    });

    test("a live check slides last_seen_at and stamps last_opened_at", async () => {
      const p = await newPatient();
      const s = await signIn(p);
      await q(`update portal_sessions set last_seen_at = now() - interval '10 minutes' where id = $1`, [s.sessionId]);
      const check = await read.checkPortalSession(s.token);
      expect(check.ok).toBe(true);
      const [row] = await q<{ fresh: boolean }>(
        `select last_seen_at > now() - interval '5 seconds' as fresh from portal_sessions where id = $1`,
        [s.sessionId],
      );
      expect(row!.fresh).toBe(true);
      const [state] = await q<{ fresh: boolean }>(
        `select last_opened_at > now() - interval '5 seconds' as fresh from portal_patient_state where patient_id = $1`,
        [p.id],
      );
      expect(state!.fresh).toBe(true);
      if (check.ok) {
        expect(check.session.patientId).toBe(p.id);
        expect(check.session.channel).toBe("portal");
        expect(check.session.mode).toBe("portal");
      }
    });

    test("no cookie, an unknown token: signed out without a reason", async () => {
      expect(await read.checkPortalSession(null)).toEqual({ ok: false, reason: null });
      expect(await read.checkPortalSession(tokens.newToken())).toEqual({ ok: false, reason: null });
    });

    test("session lengths come from the mission, else the organization, clamped", async () => {
      const own = await newMission("portal", { idle: 1, max: 500 });
      const p1 = await newPatient(own);
      const s1 = await signIn(p1);
      expect({ idle: s1.idleMinutes, max: s1.maxHours }).toEqual({ idle: 5, max: 72 });
      const [row] = await q<{ idle_minutes: number; hours: number }>(
        `select idle_minutes, round(extract(epoch from (expires_at - created_at)) / 3600)::int as hours
           from portal_sessions where id = $1`,
        [s1.sessionId],
      );
      expect(row).toEqual({ idle_minutes: 5, hours: 72 });

      const followsOrg = await newMission("portal", { idle: null, max: 3 });
      const [org] = await q<{ idle_minutes: number }>(`select idle_minutes from portal_settings where id = 'org'`);
      const p2 = await newPatient(followsOrg);
      const s2 = await signIn(p2);
      expect(s2.idleMinutes).toBe(org?.idle_minutes ?? 30);
      expect(s2.maxHours).toBe(3);
    });

    test("the mission switched back to Telegram: the next request ends the session (mode_changed)", async () => {
      const m = await newMission("portal");
      const p = await newPatient(m);
      const s = await signIn(p);
      await q(`update portal_mission_settings set mode = 'telegram' where mission_id = $1`, [m]);
      expect(await read.checkPortalSession(s.token)).toEqual({ ok: false, reason: "mode_changed" });
      // And no new sign-in: a link still issued is refused as not_found.
      await q(`update portal_mission_settings set mode = 'portal' where mission_id = $1`, [m]);
      const t = await links.issueLink(p.id, p.chat);
      await q(`update portal_mission_settings set mode = 'telegram' where mission_id = $1`, [m]);
      expect(await links.signInWithLink(t, "test")).toEqual({ ok: false, code: "not_found" });
    });

    test("chooser missions may sign in (to choose); Telegram missions and no settings row may not", async () => {
      const access = await import("./access");
      const chooser = await newPatient(await newMission("chooser"));
      const telegram = await newPatient(await newMission("telegram"));
      const noRow = await newPatient(await newMission(null));
      const noChat = await newPatient(portalMission, null);
      expect((await access.portalAccessFor(chooser.id)).allowed).toBe(true);
      expect((await access.portalAccessFor(telegram.id)).allowed).toBe(false);
      expect((await access.portalAccessFor(noRow.id)).allowed).toBe(false);
      expect((await access.portalAccessFor(noChat.id)).allowed).toBe(false);
    });

    test("the patient's chat changed by another path: the next request ends the session (relinked)", async () => {
      const p = await newPatient();
      const s = await signIn(p);
      await q(`update patients set telegram_chat_id = $2 where id = $1`, [p.id, newChat()]);
      expect(await read.checkPortalSession(s.token)).toEqual({ ok: false, reason: "relinked" });
    });

    test("redeeming a link code to another chat ends sessions and live links (relinked)", async () => {
      const { redeemLinkCode } = await import("@/lib/telegram-db-helpers");
      const p = await newPatient();
      const s = await signIn(p);
      const liveLink = await links.issueLink(p.id, p.chat);
      const code = `T${run.slice(0, 5).toUpperCase()}`;
      await q(
        `insert into telegram_link_codes (code, patient_id, expires_at) values ($1, $2, now() + interval '1 day')`,
        [code, p.id],
      );
      const newChatId = newChat();
      const redeemed = await redeemLinkCode(code, newChatId);
      expect(redeemed?.patientId).toBe(p.id);
      const [row] = await q<{ end_reason: string }>(`select end_reason from portal_sessions where id = $1`, [s.sessionId]);
      expect(row!.end_reason).toBe("relinked");
      expect(await links.claimLink(liveLink)).toBeNull();
      await q(`delete from telegram_link_codes where code = $1`, [code]);
    });

    test("a deleted patient's open page gets signed out (rows cascade)", async () => {
      const p = await newPatient();
      const s = await signIn(p);
      await q(`delete from patients where id = $1`, [p.id]);
      expect(await read.checkPortalSession(s.token)).toEqual({ ok: false, reason: null });
    });
  });

  // ── B. another device (spike checks 10-17) ────────────────────────────────────────────────

  describe("B. another device: code on screen, approve in Telegram", () => {
    test("10. happy path: code typed in the bot, Yes, browser gets a session once", async () => {
      const p = await newPatient();
      const started = await pairing.startPairing(`test ${run} Chrome · Windows`);
      expect((await pairing.pollPairing(started.pairingId, started.browserSecret)).status).toBe("waiting");
      const claim = await pairing.claimPairingCode(p.chat, p.id, started.code);
      expect(claim.ok && claim.deviceLabel).toBe(`test ${run} Chrome · Windows`);
      expect(await pairing.answerPairing(p.chat, started.pairingId, true)).toEqual({
        deviceLabel: `test ${run} Chrome · Windows`,
      });
      const got = await pairing.pollPairing(started.pairingId, started.browserSecret);
      expect(got.status).toBe("signed_in");
      if (got.status === "signed_in") {
        const check = await read.checkPortalSession(got.session.token);
        expect(check.ok && check.session.patientId).toBe(p.id);
        expect(check.ok && check.session.deviceLabel).toBe(`test ${run} Chrome · Windows`);
      }
      expect((await pairing.pollPairing(started.pairingId, started.browserSecret)).status).toBe("gone");
    });

    test("11. another browser that saw the pairing id but not the secret gets nothing", async () => {
      const p = await newPatient();
      const started = await pairing.startPairing(`test ${run}`);
      await pairing.claimPairingCode(p.chat, p.id, started.code);
      await pairing.answerPairing(p.chat, started.pairingId, true);
      expect((await pairing.pollPairing(started.pairingId, tokens.newToken())).status).toBe("gone");
      expect((await pairing.pollPairing(started.pairingId, undefined)).status).toBe("gone");
      // The right browser still gets in.
      expect((await pairing.pollPairing(started.pairingId, started.browserSecret)).status).toBe("signed_in");
    });

    test("12. No in Telegram: the browser is told, and a later Yes does nothing", async () => {
      const p = await newPatient();
      const started = await pairing.startPairing(`test ${run}`);
      await pairing.claimPairingCode(p.chat, p.id, started.code);
      expect(await pairing.answerPairing(p.chat, started.pairingId, false)).not.toBeNull();
      expect(await pairing.answerPairing(p.chat, started.pairingId, true)).toBeNull();
      expect((await pairing.pollPairing(started.pairingId, started.browserSecret)).status).toBe("denied");
    });

    test("13. another chat can't answer a pairing it didn't claim", async () => {
      const p = await newPatient();
      const other = await newPatient();
      const started = await pairing.startPairing(`test ${run}`);
      await pairing.claimPairingCode(p.chat, p.id, started.code);
      expect(await pairing.answerPairing(other.chat, started.pairingId, true)).toBeNull();
      expect((await pairing.pollPairing(started.pairingId, started.browserSecret)).status).toBe("waiting");
    });

    test("14. a code can be claimed once", async () => {
      const p = await newPatient();
      const other = await newPatient();
      const started = await pairing.startPairing(`test ${run}`);
      expect((await pairing.claimPairingCode(p.chat, p.id, started.code)).ok).toBe(true);
      expect((await pairing.claimPairingCode(other.chat, other.id, started.code)).ok).toBe(false);
    });

    test(`15. guessing: after 5 wrong codes the chat is paused`, async () => {
      const p = await newPatient();
      for (let i = 0; i < timings.maxBadCodes; i++) {
        const r = await pairing.claimPairingCode(p.chat, p.id, `99999${i}`);
        expect(r).toEqual({ ok: false, reason: "bad_code" });
      }
      const started = await pairing.startPairing(`test ${run}`);
      expect(await pairing.claimPairingCode(p.chat, p.id, started.code)).toEqual({ ok: false, reason: "too_many" });
      // Attempts older than the window no longer count.
      await q(`update portal_code_attempts set at = now() - interval '16 minutes' where chat_id = $1`, [p.chat]);
      expect((await pairing.claimPairingCode(p.chat, p.id, started.code)).ok).toBe(true);
    });

    test("16. an expired pairing: the code no longer works, the browser is told", async () => {
      const p = await newPatient();
      const started = await pairing.startPairing(`test ${run}`);
      await q(`update portal_pairings set expires_at = now() - interval '1 second' where id = $1`, [started.pairingId]);
      expect((await pairing.claimPairingCode(p.chat, p.id, started.code)).ok).toBe(false);
      expect((await pairing.pollPairing(started.pairingId, started.browserSecret)).status).toBe("expired");
    });

    test("17. 500 pairings started at once all get distinct live codes", async () => {
      await q(`update portal_pairings set status = 'expired' where status in ('pending', 'claimed')`);
      const all = await Promise.all(Array.from({ length: 500 }, () => pairing.startPairing(`test ${run} load`)));
      expect(new Set(all.map((x) => x.code)).size).toBe(500);
      expect(all.every((x) => /^[0-9]{6}$/.test(x.code))).toBe(true);
    });

    test("approved, but the patient left the portal meanwhile: no session (not_found)", async () => {
      const m = await newMission("portal");
      const p = await newPatient(m);
      const started = await pairing.startPairing(`test ${run}`);
      await pairing.claimPairingCode(p.chat, p.id, started.code);
      await pairing.answerPairing(p.chat, started.pairingId, true);
      await q(`update portal_mission_settings set mode = 'telegram' where mission_id = $1`, [m]);
      expect((await pairing.pollPairing(started.pairingId, started.browserSecret)).status).toBe("not_found");
    });
  });

  // ── The bot routes' answers (lib/portal/bot/) ─────────────────────────────────────────────

  describe("bot answers", () => {
    let botLink: typeof import("../bot/link");
    let botPairing: typeof import("../bot/pairing");
    let botCallback: typeof import("../bot/callback");
    beforeAll(async () => {
      botLink = await import("../bot/link");
      botPairing = await import("../bot/pairing");
      botCallback = await import("../bot/callback");
    });

    test("/portal from a portal patient: a link in their language on a URL button, the token in the fragment", async () => {
      const p = await newPatient();
      const reply = await botLink.answerLinkRequest(p.chat);
      expect(reply.urlButton?.label).toBe("افتح بوابتي");
      expect(reply.text).toContain("10");
      const url = reply.urlButton!.url;
      expect(url).toMatch(/\/portal\/open\?lang=ar#[A-Za-z0-9_-]{43}$/);
      const token = url.split("#")[1]!;
      const signedIn = await links.signInWithLink(token, "test");
      expect(signedIn.ok).toBe(true);
    });

    test("/portal from a Telegram-mission patient or an unknown chat: 'not used', no link", async () => {
      const p = await newPatient(await newMission("telegram"));
      const reply = await botLink.answerLinkRequest(p.chat);
      expect(reply.urlButton).toBeUndefined();
      expect(reply.text).toBe("لا تُستخدم البوابة لرعايتك حالياً.");
      const unknown = await botLink.answerLinkRequest(newChat());
      expect(unknown).toEqual({ text: "The portal isn't used for your care right now." });
      const [{ n }] = await q<{ n: number }>(`select count(*)::int as n from portal_signin_links where patient_id = $1`, [
        p.id,
      ]);
      expect(n).toBe(0);
    });

    test("claim: not linked, or no portal → {matched: false} with no reply and nothing counted (D23)", async () => {
      const started = await pairing.startPairing(`test ${run}`);
      const stranger = newChat();
      expect(await botPairing.answerPairingClaim(stranger, started.code)).toEqual({ matched: false });
      const tg = await newPatient(await newMission("telegram"));
      expect(await botPairing.answerPairingClaim(tg.chat, started.code)).toEqual({ matched: false });
      const [{ n }] = await q<{ n: number }>(
        `select count(*)::int as n from portal_code_attempts where chat_id = any($1)`,
        [[stranger, tg.chat]],
      );
      expect(n).toBe(0);
      // The code is still free for its patient.
      expect((await pairing.pollPairing(started.pairingId, started.browserSecret)).status).toBe("waiting");
    });

    test("claim with Arabic-Indic digits and spaces: the question with Yes / No; then Yes signs the browser in", async () => {
      const p = await newPatient();
      const started = await pairing.startPairing(`test ${run} Safari · iPhone`);
      const arabic = started.code.replace(/[0-9]/g, (d) => String.fromCharCode(0x0660 + Number(d)));
      const typed = `${arabic.slice(0, 3)} ${arabic.slice(3)}`;
      const claim = await botPairing.answerPairingClaim(p.chat, typed);
      expect(claim.matched).toBe(true);
      expect(claim.reply?.text).toContain(`test ${run} Safari · iPhone`);
      const buttons = claim.reply!.callbackButtons![0]!;
      expect(buttons.map((b) => b.data)).toEqual([`pp:y:${started.pairingId}`, `pp:n:${started.pairingId}`]);
      expect(buttons[0]!.text).toBe("نعم، هذا أنا");

      // Another chat taps Yes: refused, nothing changes.
      const other = await newPatient();
      const refused = await botCallback.answerCallback({ chatId: other.chat, fromId: other.chat, data: buttons[0]!.data });
      expect(refused.editText).toBe("طلب تسجيل الدخول هذا لم يعد مفتوحاً. ابدأ من جديد على الشاشة الأخرى.");
      // The right chat taps Yes.
      const yes = await botCallback.answerCallback({ chatId: p.chat, fromId: p.chat, data: buttons[0]!.data });
      expect(yes.editText).toBe(`تم تسجيل الدخول على test ${run} Safari · iPhone.`);
      // A second tap finds nothing open.
      const again = await botCallback.answerCallback({ chatId: p.chat, fromId: p.chat, data: buttons[1]!.data });
      expect(again.editText).toBe("طلب تسجيل الدخول هذا لم يعد مفتوحاً. ابدأ من جديد على الشاشة الأخرى.");
      expect((await pairing.pollPairing(started.pairingId, started.browserSecret)).status).toBe("signed_in");
    });

    test("a wrong code from a portal patient: counted, the 'doesn't match' reply, then a pause after 5", async () => {
      const p = await newPatient();
      for (let i = 0; i < timings.maxBadCodes; i++) {
        const r = await botPairing.answerPairingClaim(p.chat, `88888${i}`);
        expect(r.matched).toBe(false);
        expect(r.reply?.text).toBe("هذا الرقم لا يطابق أي شاشة تسجيل دخول. تحقّق من الرقم الظاهر على الشاشة وأرسله مرة أخرى.");
      }
      const paused = await botPairing.answerPairingClaim(p.chat, "123456");
      expect(paused.matched).toBe(false);
      expect(paused.reply?.text).toContain("15");
    });

    test("a tap that isn't a portal answer gets an empty answer", async () => {
      const p = await newPatient();
      // `pp:ch:*` (channel choice, Phase 5) and `pp:open` (Phase 6) are answered elsewhere.
      expect(await botCallback.answerCallback({ chatId: p.chat, fromId: p.chat, data: "pp:zz" })).toEqual({ answer: "" });
      expect(await botCallback.answerCallback({ chatId: p.chat, fromId: p.chat, data: "staff:x" })).toEqual({ answer: "" });
    });
  });

  // ── Sweep ─────────────────────────────────────────────────────────────────────────────────

  test("sweepPortalSignIn deletes what is a day past use, keeps what is live", async () => {
    const p = await newPatient();
    const old = await links.issueLink(p.id, p.chat);
    const live = await links.issueLink(p.id, p.chat);
    await q(`update portal_signin_links set expires_at = now() - interval '25 hours' where token_hash = $1`, [
      tokens.hashToken(old),
    ]);
    const oldPairing = await pairing.startPairing(`test ${run}`);
    const livePairing = await pairing.startPairing(`test ${run}`);
    await q(`update portal_pairings set expires_at = now() - interval '25 hours' where id = $1`, [oldPairing.pairingId]);
    await q(`insert into portal_code_attempts (chat_id, at) values ($1, now() - interval '25 hours'), ($1, now())`, [
      p.chat,
    ]);
    const ended = await signIn(p);
    await q(`update portal_sessions set ended_at = now() - interval '31 days', end_reason = 'idle' where id = $1`, [
      ended.sessionId,
    ]);
    const kept = await signIn(p);

    const result = await sweep.sweepPortalSignIn();
    expect(result.links).toBeGreaterThanOrEqual(1);
    expect(result.pairings).toBeGreaterThanOrEqual(1);
    expect(result.attempts).toBeGreaterThanOrEqual(1);
    expect(result.sessions).toBeGreaterThanOrEqual(1);

    const linkRows = await q<{ token_hash: string }>(`select token_hash from portal_signin_links where patient_id = $1`, [p.id]);
    expect(linkRows.map((r) => r.token_hash)).not.toContain(tokens.hashToken(old));
    expect(linkRows.map((r) => r.token_hash)).toContain(tokens.hashToken(live));
    expect(await q(`select id from portal_pairings where id = $1`, [oldPairing.pairingId])).toEqual([]);
    expect((await q(`select id from portal_pairings where id = $1`, [livePairing.pairingId])).length).toBe(1);
    const [{ n }] = await q<{ n: number }>(`select count(*)::int as n from portal_code_attempts where chat_id = $1`, [p.chat]);
    expect(n).toBe(1);
    expect(await q(`select id from portal_sessions where id = $1`, [ended.sessionId])).toEqual([]);
    expect((await q(`select id from portal_sessions where id = $1`, [kept.sessionId])).length).toBe(1);
  });
});
