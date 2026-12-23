// apps/web/lib/testAccounts/switch.ts
//
// Are temporary test accounts switched on here? The only place that reads the switch.
//
// The rule, in one sentence: test accounts exist only on a server whose operator set
// ALLOW_TEST_ACCOUNTS_ON to that server's own address, and never on a demo server.
//
//   - Unset (every server until its operator decides otherwise): off. The routes answer like
//     any address that has no route (noRoute.ts), nothing is written, and no test account can
//     sign in.
//   - The value must name this very server (NEXTAUTH_URL's origin). A settings file copied from
//     a test server to another server names the wrong address there, so it switches nothing on.
//   - DEMO_MODE=true: off, whatever else is set. A public demo lets anyone in as an admin.
//
// No database call and no import, so every session check can ask it on each request.
//
// Docs: https://docs.firstline.care/command-line/test-accounts/

/** A URL's origin in lower case, or null when the text isn't an http(s) address. */
export function originOf(value: string | null | undefined): string | null {
  const text = (value ?? "").trim();
  if (!text) return null;
  try {
    const url = new URL(text);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin.toLowerCase();
  } catch {
    return null;
  }
}

/** The rule on plain values, for tests. */
export function testAccountsAllowed(env: {
  ALLOW_TEST_ACCOUNTS_ON?: string;
  NEXTAUTH_URL?: string;
  DEMO_MODE?: string;
}): boolean {
  if (env.DEMO_MODE === "true") return false;
  const named = originOf(env.ALLOW_TEST_ACCOUNTS_ON);
  if (!named) return false;
  return named === originOf(env.NEXTAUTH_URL);
}

/** True when this server's operator switched test accounts on. Read on every call. */
export function testAccountsOn(): boolean {
  return testAccountsAllowed({
    ALLOW_TEST_ACCOUNTS_ON: process.env.ALLOW_TEST_ACCOUNTS_ON,
    NEXTAUTH_URL: process.env.NEXTAUTH_URL,
    DEMO_MODE: process.env.DEMO_MODE,
  });
}
