// Spike 001: patient portal sign-in with Telegram as the proof of identity.
// Throwaway code. Runs with Bun against a scratch Postgres (see ../README.md).
//
// Two ways in, no passwords:
//   A. Link from the bot chat: the bot sends a one-time link (button). The landing page
//      POSTs the token, the server swaps it for a session. Works once, 10 minutes.
//   B. Another device: the browser shows a 6-digit code; the patient types it to the bot;
//      the bot asks "Sign in on <device>? [Yes] [No]"; the waiting browser gets a session.
//
// Tokens are stored only as SHA-256 hashes. "Works once" is one atomic UPDATE.
import { SQL } from "bun";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export const LINK_TTL_MIN = 10;
export const MAX_LIVE_LINKS = 3; // per patient; a 4th revokes the oldest
export const SESSION_IDLE_MIN = 30;
export const SESSION_MAX_HOURS = 12;
export const PAIRING_TTL_MIN = 5;
export const MAX_BAD_CODES = 5; // per chat per 15 minutes

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const token = () => randomBytes(32).toString("base64url");

export class Portal {
  constructor(readonly sql: SQL) {}

  async install(): Promise<void> {
    const ddl = await Bun.file(new URL("./schema.sql", import.meta.url)).text();
    await this.sql.unsafe(ddl);
  }

  // ---------- A. one-time link from the bot ----------

  /** Bot side: the patient asked for a link (/portal or a button). */
  async issueLink(patientId: string, chatId: string): Promise<string> {
    const t = token();
    await this.sql.begin(async (tx) => {
      await tx`insert into pp.signin_links (token_hash, patient_id, chat_id, expires_at)
               values (${hash(t)}, ${patientId}, ${chatId},
                       now() + make_interval(mins => ${LINK_TTL_MIN}))`;
      // Keep at most MAX_LIVE_LINKS unused links: revoke the oldest ones.
      await tx`update pp.signin_links set revoked_at = now()
               where id in (select id from pp.signin_links
                            where patient_id = ${patientId} and used_at is null
                              and revoked_at is null and expires_at > now()
                            order by created_at desc offset ${MAX_LIVE_LINKS})`;
    });
    return t;
  }

  /** Landing page POST: swap a link for a session. Null when used, expired, revoked or wrong. */
  async redeemLink(t: string, userAgent = "test"): Promise<{ sessionToken: string; patientId: string } | null> {
    if (typeof t !== "string" || t.length < 40 || t.length > 64) return null;
    const rows = await this.sql`
      update pp.signin_links set used_at = now()
      where token_hash = ${hash(t)} and used_at is null and revoked_at is null
        and expires_at > now()
      returning patient_id`;
    if (rows.length !== 1) return null;
    const patientId = rows[0].patient_id as string;
    return { sessionToken: await this.startSession(patientId, userAgent), patientId };
  }

  // ---------- sessions ----------

  async startSession(patientId: string, userAgent: string): Promise<string> {
    const t = token();
    await this.sql`insert into pp.sessions (token_hash, patient_id, user_agent, expires_at)
                   values (${hash(t)}, ${patientId}, ${userAgent},
                           now() + make_interval(hours => ${SESSION_MAX_HOURS}))`;
    return t;
  }

  /** Every portal request: the patient behind a cookie, sliding the idle timer. */
  async checkSession(t: string): Promise<string | null> {
    const rows = await this.sql`
      update pp.sessions set last_seen_at = now()
      where token_hash = ${hash(t)} and ended_at is null and expires_at > now()
        and last_seen_at > now() - make_interval(mins => ${SESSION_IDLE_MIN})
      returning patient_id`;
    return rows.length === 1 ? (rows[0].patient_id as string) : null;
  }

  /** "Sign out everywhere" (patient), or staff unlinking Telegram, or moving the patient off the portal. */
  async endAllSessions(patientId: string): Promise<number> {
    const rows = await this.sql`update pp.sessions set ended_at = now()
                                where patient_id = ${patientId} and ended_at is null returning id`;
    return rows.length;
  }

  // ---------- B. another device: code on screen, approve in Telegram ----------

  /** Browser: start. Returns the code to show and a secret only this browser holds. */
  async startPairing(userAgent: string): Promise<{ pairingId: string; code: string; browserSecret: string }> {
    // Free the codes of pairings that ran out, so the unique index only holds live ones.
    await this.sql`update pp.pairings set status = 'expired'
                   where status in ('pending', 'claimed') and expires_at < now()`;
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
      const browserSecret = token();
      try {
        const [row] = await this.sql`
          insert into pp.pairings (code, browser_secret_hash, user_agent, expires_at)
          values (${code}, ${hash(browserSecret)}, ${userAgent},
                  now() + make_interval(mins => ${PAIRING_TTL_MIN}))
          returning id`;
        return { pairingId: row.id, code, browserSecret };
      } catch (e: any) {
        // unique index on live codes: draw again
        if (!String(e?.message ?? e).includes("pairings_live_code")) throw e;
      }
    }
    throw new Error("could not draw a free code");
  }

  /**
   * Bot side: a linked chat typed a 6-digit code. Returns what the bot should ask
   * ("Sign in on <device>?") or why not. Wrong codes count against the chat.
   */
  async claimCode(chatId: string, patientId: string, code: string):
    Promise<{ ok: true; pairingId: string; device: string } | { ok: false; reason: "bad_code" | "too_many" }> {
    const [{ n }] = await this.sql`select count(*)::int as n from pp.bad_codes
                                   where chat_id = ${chatId} and at > now() - interval '15 minutes'`;
    if (n >= MAX_BAD_CODES) return { ok: false, reason: "too_many" };
    const rows = await this.sql`
      update pp.pairings set chat_id = ${chatId}, patient_id = ${patientId}, status = 'claimed'
      where code = ${code} and status = 'pending' and expires_at > now()
      returning id, user_agent`;
    if (rows.length !== 1) {
      await this.sql`insert into pp.bad_codes (chat_id) values (${chatId})`;
      return { ok: false, reason: "bad_code" };
    }
    return { ok: true, pairingId: rows[0].id, device: rows[0].user_agent };
  }

  /** Bot side: the patient pressed Yes / No under "Sign in on <device>?". */
  async answerPairing(chatId: string, pairingId: string, approve: boolean): Promise<boolean> {
    const rows = await this.sql`
      update pp.pairings set status = ${approve ? "approved" : "denied"}
      where id = ${pairingId} and chat_id = ${chatId} and status = 'claimed' and expires_at > now()
      returning id`;
    return rows.length === 1;
  }

  /** Browser polls. A session comes out exactly once, and only to the browser holding the secret. */
  async pollPairing(pairingId: string, browserSecret: string):
    Promise<{ status: "waiting" | "denied" | "expired" | "gone" } | { status: "signed_in"; sessionToken: string }> {
    const [row] = await this.sql`select status, browser_secret_hash, expires_at < now() as expired, patient_id
                                 from pp.pairings where id = ${pairingId}`;
    if (!row) return { status: "gone" };
    const a = Buffer.from(row.browser_secret_hash, "hex");
    const b = Buffer.from(hash(browserSecret), "hex");
    if (a.length !== b.length || !timingSafeEqual(a, b)) return { status: "gone" };
    if (row.status === "denied") return { status: "denied" };
    if (row.status === "approved") {
      const done = await this.sql`update pp.pairings set status = 'done'
                                  where id = ${pairingId} and status = 'approved' returning patient_id`;
      if (done.length !== 1) return { status: "gone" };
      return { status: "signed_in", sessionToken: await this.startSession(done[0].patient_id, "paired") };
    }
    if (row.expired) return { status: "expired" };
    if (row.status === "done") return { status: "gone" };
    return { status: "waiting" };
  }
}
