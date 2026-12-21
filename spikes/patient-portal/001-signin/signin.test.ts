// bun test spikes/patient-portal/001-signin  (needs SPIKE_DB, see ../README.md)
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { SQL } from "bun";
import { Portal, MAX_BAD_CODES, MAX_LIVE_LINKS } from "./signin";

const url = process.env.SPIKE_DB ?? "postgres://postgres@127.0.0.1:5513/pp_spike";
const sql = new SQL(url, { max: 30 });
const portal = new Portal(sql);
const patient = crypto.randomUUID();
const chat = "100200300";

beforeAll(async () => {
  await portal.install();
});
afterAll(async () => {
  await sql.close();
});

describe("A. one-time link from the bot", () => {
  test("works once, then never again", async () => {
    const t = await portal.issueLink(patient, chat);
    const first = await portal.redeemLink(t);
    expect(first?.patientId).toBe(patient);
    expect(await portal.redeemLink(t)).toBeNull();
  });

  test("20 browsers racing for the same link: exactly one gets in", async () => {
    const t = await portal.issueLink(patient, chat);
    const results = await Promise.all(Array.from({ length: 20 }, () => portal.redeemLink(t)));
    expect(results.filter(Boolean).length).toBe(1);
  });

  test("expired link is refused", async () => {
    const t = await portal.issueLink(patient, chat);
    await sql`update pp.signin_links set expires_at = now() - interval '1 second'
              where created_at = (select max(created_at) from pp.signin_links)`;
    expect(await portal.redeemLink(t)).toBeNull();
  });

  test("wrong, short and odd tokens are refused", async () => {
    expect(await portal.redeemLink("x".repeat(43))).toBeNull();
    expect(await portal.redeemLink("short")).toBeNull();
    expect(await portal.redeemLink(undefined as any)).toBeNull();
  });

  test(`asking for a ${MAX_LIVE_LINKS + 1}th link revokes the oldest live one`, async () => {
    const p = crypto.randomUUID();
    const links = [];
    for (let i = 0; i <= MAX_LIVE_LINKS; i++) {
      links.push(await portal.issueLink(p, chat));
      await Bun.sleep(5); // distinct created_at for the ordering
    }
    expect(await portal.redeemLink(links[0])).toBeNull();
    expect(await portal.redeemLink(links[MAX_LIVE_LINKS])).not.toBeNull();
  });

  test("the database holds hashes only", async () => {
    const t = await portal.issueLink(patient, chat);
    const hits = await sql`select count(*)::int as n from pp.signin_links where token_hash = ${t}`;
    expect(hits[0].n).toBe(0);
  });
});

describe("sessions", () => {
  test("idle for longer than the limit: signed out", async () => {
    const p = crypto.randomUUID();
    const s = await portal.startSession(p, "t");
    expect(await portal.checkSession(s)).toBe(p);
    await sql`update pp.sessions set last_seen_at = now() - interval '31 minutes' where patient_id = ${p}`;
    expect(await portal.checkSession(s)).toBeNull();
  });

  test("past the absolute limit: signed out even if active", async () => {
    const p = crypto.randomUUID();
    const s = await portal.startSession(p, "t");
    await sql`update pp.sessions set expires_at = now() - interval '1 second' where patient_id = ${p}`;
    expect(await portal.checkSession(s)).toBeNull();
  });

  test("sign out everywhere ends every device", async () => {
    const p = crypto.randomUUID();
    const a = await portal.startSession(p, "phone");
    const b = await portal.startSession(p, "laptop");
    expect(await portal.endAllSessions(p)).toBe(2);
    expect(await portal.checkSession(a)).toBeNull();
    expect(await portal.checkSession(b)).toBeNull();
  });
});

describe("B. another device: code on screen, approve in Telegram", () => {
  test("happy path: code typed in the bot, Yes, browser gets a session once", async () => {
    const p = crypto.randomUUID();
    const { pairingId, code, browserSecret } = await portal.startPairing("Chrome on Windows");
    expect((await portal.pollPairing(pairingId, browserSecret)).status).toBe("waiting");
    const claim = await portal.claimCode("555", p, code);
    expect(claim.ok && claim.device).toBe("Chrome on Windows");
    expect(await portal.answerPairing("555", pairingId, true)).toBe(true);
    const got = await portal.pollPairing(pairingId, browserSecret);
    expect(got.status).toBe("signed_in");
    if (got.status === "signed_in") expect(await portal.checkSession(got.sessionToken)).toBe(p);
    expect((await portal.pollPairing(pairingId, browserSecret)).status).toBe("gone");
  });

  test("another browser that saw the pairing id but not the secret gets nothing", async () => {
    const { pairingId, code } = await portal.startPairing("x");
    await portal.claimCode("556", crypto.randomUUID(), code);
    await portal.answerPairing("556", pairingId, true);
    expect((await portal.pollPairing(pairingId, "y".repeat(43))).status).toBe("gone");
  });

  test("No in Telegram: the browser is told, and a later Yes does nothing", async () => {
    const { pairingId, code, browserSecret } = await portal.startPairing("x");
    await portal.claimCode("557", crypto.randomUUID(), code);
    expect(await portal.answerPairing("557", pairingId, false)).toBe(true);
    expect(await portal.answerPairing("557", pairingId, true)).toBe(false);
    expect((await portal.pollPairing(pairingId, browserSecret)).status).toBe("denied");
  });

  test("another chat can't answer a pairing it didn't claim", async () => {
    const { pairingId, code } = await portal.startPairing("x");
    await portal.claimCode("558", crypto.randomUUID(), code);
    expect(await portal.answerPairing("999", pairingId, true)).toBe(false);
  });

  test("a code can be claimed once", async () => {
    const { code } = await portal.startPairing("x");
    expect((await portal.claimCode("559", crypto.randomUUID(), code)).ok).toBe(true);
    expect((await portal.claimCode("560", crypto.randomUUID(), code)).ok).toBe(false);
  });

  test(`guessing: after ${MAX_BAD_CODES} wrong codes the chat is paused`, async () => {
    const chatId = "561";
    for (let i = 0; i < MAX_BAD_CODES; i++) {
      const r = await portal.claimCode(chatId, crypto.randomUUID(), "000000".slice(0, 5) + i);
      expect(r.ok).toBe(false);
    }
    const { code } = await portal.startPairing("x");
    const r = await portal.claimCode(chatId, crypto.randomUUID(), code);
    expect(r).toEqual({ ok: false, reason: "too_many" });
  });

  test("expired pairing: code no longer works, browser told", async () => {
    const { pairingId, code, browserSecret } = await portal.startPairing("x");
    await sql`update pp.pairings set expires_at = now() - interval '1 second' where id = ${pairingId}`;
    expect((await portal.claimCode("562", crypto.randomUUID(), code)).ok).toBe(false);
    expect((await portal.pollPairing(pairingId, browserSecret)).status).toBe("expired");
  });

  test("500 pairings started at once all get distinct live codes", async () => {
    await sql`update pp.pairings set status = 'expired' where status in ('pending','claimed')`;
    const all = await Promise.all(Array.from({ length: 500 }, () => portal.startPairing("load")));
    expect(new Set(all.map((p) => p.code)).size).toBe(500);
  });
});
