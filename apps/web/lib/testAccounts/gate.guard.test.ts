// apps/web/lib/testAccounts/gate.guard.test.ts
//
// Where a temporary test account's end is enforced, held as lists so a new way in can't be
// added without a decision:
//   ASKS    files that ask the gate themselves, and how often;
//   BEHIND  files that sign something for an account another check has already let through,
//           with the gated check they must call;
//   OTHER   files that sign or compare something that is not a session for an account.
// The last test scans the server's source for every file that checks a password or signs a
// token; each must be in exactly one list.
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const WEB = join(import.meta.dir, "..", "..");
const read = (file: string) => readFileSync(join(WEB, file), "utf8");
const count = (text: string, needle: string) => text.split(needle).length - 1;

/** file → how many times it asks (testAccountEnded( or testAccountOver(). */
const ASKS: Record<string, { times: number; what: string }> = {
  "lib/dal.ts": { times: 2, what: "every web and phone session check, and the reason a session ended" },
  "lib/sessionTokenAccount.ts": { times: 1, what: "a phone's session token (sync token refresh, approval check)" },
  "lib/webSessions.ts": { times: 1, what: "whether a web session is still current" },
  "lib/auth.ts": { times: 1, what: "web sign-in (password, passkey, second step)" },
  "app/api/auth/mobile-login/route.ts": { times: 1, what: "phone sign-in" },
  "app/api/auth/mobile-login/verify-2fa/route.ts": { times: 1, what: "phone sign-in, second step" },
  "app/api/auth/powersync-token/route.ts": { times: 1, what: "a sync token for the web session" },
  "app/api/auth/webauthn/authenticate/verify/route.ts": { times: 1, what: "the passkey check before sign-in" },
  "lib/oidc-provider.ts": { times: 3, what: "admin sign-in for outside services: the account lookup and both ways to sign in" },
  "app/api/oidc/[...oidc]/route.ts": { times: 2, what: "what outside services are told about a signed-in admin" },
  "lib/confirmations/loginToken.ts": { times: 1, what: "the sign-in token of the second step by Telegram" },
  "lib/cli/keys/store.ts": { times: 1, what: "whether a command-line key's owner is still an active admin" },
};

/** file → the gated check it calls before it signs anything. */
const BEHIND: Record<string, { calls: string; in: string }> = {
  "app/api/auth/refresh-powersync/route.ts": { calls: "checkSessionToken(", in: "lib/sessionTokenAccount.ts" },
  "app/api/user/change-password/route.ts": { calls: "verifySessionFromRequest(", in: "lib/dal.ts" },
  "app/api/auth/totp/route.ts": { calls: "verifySessionFromRequest(", in: "lib/dal.ts" },
  "app/api/user/recovery-codes/route.ts": { calls: "verifySessionFromRequest(", in: "lib/dal.ts" },
  "lib/mobileSession.ts": { calls: "syncTokenLifetime(", in: "lib/testAccounts/gate.ts" },
};

/** Signs or compares something that is not a session for an account. */
const OTHER: Record<string, string> = {
  "lib/sessionToken.ts": "The signer itself; who gets a token is decided by its callers above.",
  "lib/signInSecondStep.ts": "Signs the 5-minute second-step token; it is exchanged at sign-in, which asks the gate.",
  "app/api/auth/totp/verify/route.ts": "Checks a code and signs a 5-minute proof; it is exchanged at lib/auth.ts, which asks the gate.",
  "app/api/auth/2fa/recovery/route.ts": "Checks a recovery code and signs a 5-minute proof; it is exchanged at lib/auth.ts, which asks the gate.",
  "lib/recoveryCodes.ts": "Compares a recovery code; sign-in with one finishes at lib/auth.ts or the phone's verify-2fa, which ask the gate.",
  "app/api/oidc/interaction/route.ts": "Signs the second-step token after lib/oidc-provider.ts let the account sign in.",
  "lib/confirmations/signIn.ts": "Signs the proof of a Telegram confirmation for a token lib/confirmations/loginToken.ts accepted.",
  "app/api/auth/webauthn/authenticate/options/route.ts": "Signs a passkey challenge; no account is let in here.",
  "lib/passkeyRegistration.ts": "Signs a passkey registration challenge for a signed-in or just signed-in account.",
  "lib/authenticatorSetup.ts": "Signs an authenticator setup step; it gives no session.",
  "lib/secondStepSetup.ts": "Signs the setup token of the second step; every route that takes it gives no session.",
  "lib/passwordResetProof.ts": "Proof of a reset code; a new password is not a session.",
  "lib/signInAnswers.ts": "Compares a password with a stand-in when there is no account, for the same work; lets no one in.",
  "app/api/demo/session/route.ts": "A demo server's own entry; test accounts are never on there (switch.ts).",
  "lib/rx-access-gate.ts": "A patient's prescription link, not an account.",
  "lib/anesthesia/drugReportProof.ts": "A link for local staff to report a clinic's drugs, not an account.",
  "lib/server/videoCall.ts": "A single upload credential inside a call, not an account.",
  "lib/fhir/api/auth/testKeys.ts": "Keys for the FHIR API's own tests.",
};

const SKIP = new Set(["node_modules", ".next", "public", "coverage", "dist", "migrations", "baseline"]);
function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) sources(full, out);
    else if (/\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name)) out.push(relative(WEB, full));
  }
  return out;
}

describe("where a test account's end is enforced", () => {
  test("every file on the list asks the gate, as often as the list says", () => {
    for (const [file, entry] of Object.entries(ASKS)) {
      const text = read(file);
      const asked = count(text, "testAccountEnded(") + count(text, "testAccountOver(");
      expect(`${file}: ${asked}`).toBe(`${file}: ${entry.times}`);
      expect(entry.what.length).toBeGreaterThan(10);
    }
  });

  test("a check that reads the account through db.query.users also reads its test_accounts row", () => {
    // testAccountEnded() without the row would end every test account at once (no row = ended).
    for (const file of Object.keys(ASKS)) {
      const text = read(file);
      if (!text.includes("testAccountEnded(") || !text.includes("db.query.users")) continue;
      const loads = count(text, "testAccount: TEST_ACCOUNT_GATE");
      expect(`${file}: ${loads >= 1}`).toBe(`${file}: true`);
    }
  });

  test("no check takes an empty end for a missing row (a kept account has a row and no end)", () => {
    for (const file of Object.keys(ASKS)) {
      const text = read(file);
      expect(`${file}: ${/ExpiresAt\s*\?\s*\{/.test(text)}`).toBe(`${file}: false`);
      // A check that joins test_accounts by hand hands both columns to joinedTestAccount().
      if (text.includes("leftJoin(testAccounts")) {
        expect(`${file} joinedTestAccount: ${text.includes("joinedTestAccount(")}`).toBe(`${file} joinedTestAccount: true`);
      }
    }
  });

  test("an accepted session or token is noted as the account's last use where sessions are checked", () => {
    const NOTES: Record<string, number> = { "lib/dal.ts": 1, "lib/sessionTokenAccount.ts": 1 };
    for (const [file, times] of Object.entries(NOTES)) {
      expect(`${file}: ${count(read(file), "noteTestAccountUse(")}`).toBe(`${file}: ${times}`);
    }
    // The row a check reads carries what the note needs: no second read.
    expect(read("lib/testAccounts/gate.ts")).toContain("columns: { expiresAt: true, lastUsedAt: true }");
  });

  test("files that sign behind another check call that check, and that check asks the gate", () => {
    for (const [file, entry] of Object.entries(BEHIND)) {
      expect(`${file} calls ${entry.calls}: ${read(file).includes(entry.calls)}`).toBe(`${file} calls ${entry.calls}: true`);
      if (entry.in !== "lib/testAccounts/gate.ts") expect(entry.in in ASKS).toBe(true);
    }
  });

  test("every sync token is cut to what a test account has left", () => {
    const signers = sources(join(WEB, "app"))
      .concat(sources(join(WEB, "lib")))
      .filter((file) => {
        const text = read(file);
        // A sync token is the one signed for the sync service's audience.
        return text.includes("jwt.sign(") && text.includes("JWT_CONFIG.AUDIENCE") && !file.startsWith("lib/testAccounts/");
      })
      .sort();
    expect(signers).toEqual(["app/api/auth/powersync-token/route.ts", "app/api/auth/refresh-powersync/route.ts", "lib/mobileSession.ts"]);
    for (const file of signers) expect(`${file}: ${read(file).includes("syncTokenLifetime(")}`).toBe(`${file}: true`);
  });

  test("every file that checks a password or signs a token is on exactly one list", () => {
    const found = sources(join(WEB, "app"))
      .concat(sources(join(WEB, "lib")))
      .filter((file) => /bcrypt\.compare\(|signSessionToken\(|mobileSessionBody\(|startPhoneSession\(|jwt\.sign\(/.test(read(file)))
      .filter((file) => !file.startsWith("lib/testAccounts/"))
      .sort();
    expect(found.length).toBeGreaterThan(20);
    const listed = [...Object.keys(ASKS), ...Object.keys(BEHIND), ...Object.keys(OTHER)];
    expect(new Set(listed).size).toBe(listed.length);
    const unlisted = found.filter((file) => !listed.includes(file));
    expect(unlisted).toEqual([]);
    // No stale line in the two lists the scan fills.
    const stale = [...Object.keys(BEHIND), ...Object.keys(OTHER)].filter((file) => !found.includes(file));
    expect(stale).toEqual([]);
    for (const why of Object.values(OTHER)) expect(why.length).toBeGreaterThan(25);
  });
});
