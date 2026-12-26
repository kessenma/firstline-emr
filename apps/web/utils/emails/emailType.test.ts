// Email type (design-system Phase 10, W16): every email the server sends draws in the shared
// font stack at the shared sizes, loads no web font, and its colours read on their backgrounds.
// Nothing is sent: fetch, which the mail library calls, is replaced by a recorder.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { contrastRatio } from "@firstline/shared/org";
import { EMAIL_FONT_STACK, EMAIL_MIN_PX, EMAIL_MONO_STACK, emailRoles } from "@firstline/shared/theme";
import { EMAIL_COLORS } from "./emailStyle";

const realFetch = globalThis.fetch;
const realConsole = { log: console.log, error: console.error };
const savedEnv = { key: process.env.RESEND_API_KEY, demo: process.env.DEMO_MODE };
const sent: Record<string, string> = {};

beforeAll(async () => {
  process.env.RESEND_API_KEY = "re_test";
  process.env.DEMO_MODE = "";
  console.log = () => {};
  console.error = () => {};
  let last = "";
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof init?.body === "string") last = JSON.parse(init.body).html;
    return Response.json({ id: "recorded" });
  }) as typeof fetch;
  const { sendWelcomeEmail } = await import("./user-signup");
  const { sendNewUserEmail } = await import("./new-user-admin-email");
  const { sendVerificationEmail } = await import("./forgot-password");
  const { sendTwoFactorResetEmail } = await import("./two-factor-reset");
  await sendWelcomeEmail("ann@example.test", "Ann", "Lee", "Triage");
  sent.signup = last;
  await sendNewUserEmail({
    email: "ann@example.test",
    firstName: "Ann",
    lastName: "Lee",
    confirmationToken: "token",
    accountType: "Triage",
    verificationCode: "A1B2C3",
    adminSender: { firstName: "Ada", lastName: "Admin", email: "admin@example.test" },
  });
  sent.newUser = last;
  await sendVerificationEmail("ann@example.test", "A1B2C3", "@amira");
  sent.resetCode = last;
  await sendTwoFactorResetEmail("ann@example.test");
  sent.twoFactorReset = last;
});

afterAll(() => {
  globalThis.fetch = realFetch;
  Object.assign(console, realConsole);
  process.env.RESEND_API_KEY = savedEnv.key;
  process.env.DEMO_MODE = savedEnv.demo;
});

const names = ["signup", "newUser", "resetCode", "twoFactorReset"];
const styleValues = (html: string) => [...html.matchAll(/style="([^"]*)"/g)].map((m) => m[1]);
const declarations = (html: string, prop: string) =>
  styleValues(html).flatMap((s) =>
    s
      .split(";")
      .map((d) => d.trim())
      .filter((d) => d.startsWith(`${prop}:`))
      .map((d) => d.slice(prop.length + 1).trim()),
  );

describe("the emails the server sends: type", () => {
  test("all four were rendered", () => {
    for (const n of names) expect(sent[n]?.length ?? 0, n).toBeGreaterThan(100);
  });

  test.each(names)("%s: the outer box sets the shared stack, the body size and a text colour", (n) => {
    const outer = styleValues(sent[n])[0];
    expect(outer).toContain(`font-family: ${EMAIL_FONT_STACK};`);
    expect(outer).toContain(`font-size: ${emailRoles.body.fontSize}px;`);
    expect(outer).toContain(`line-height: ${emailRoles.body.lineHeight}px;`);
    expect(outer).toMatch(/(^|; )color: #[0-9a-f]{6};/);
  });

  test.each(names)("%s: only the shared stacks, no Arial-only or Times fallback", (n) => {
    for (const family of declarations(sent[n], "font-family")) {
      expect([EMAIL_FONT_STACK, EMAIL_MONO_STACK]).toContain(family);
    }
  });

  test.each(names)("%s: no text under the email minimum, sizes in px", (n) => {
    const sizes = declarations(sent[n], "font-size");
    expect(sizes.length).toBeGreaterThan(0);
    for (const s of sizes) {
      expect(s).toMatch(/^\d+px$/);
      expect(Number.parseInt(s, 10)).toBeGreaterThanOrEqual(EMAIL_MIN_PX);
    }
  });

  test.each(names)("%s: no web font is loaded", (n) => {
    expect(sent[n]).not.toMatch(/<link\b|@import|@font-face|fonts\.googleapis/i);
  });

  test("codes people type are in the mono stack, so 0/O and 1/l/I differ", () => {
    for (const n of ["newUser", "resetCode"]) {
      const code = styleValues(sent[n]).find((s) => s.includes(EMAIL_MONO_STACK));
      expect(code, n).toBeDefined();
    }
  });

  test("the account email has no white text on its white page (the 'Next Steps' line was invisible)", () => {
    const outer = styleValues(sent.newUser)[0];
    expect(outer).toContain("background-color: #ffffff;");
    expect(outer).not.toMatch(/(^|; )color: #ffffff;/);
    expect(outer).toContain(`; color: ${EMAIL_COLORS.text};`);
    expect(sent.newUser).toContain("<strong>Next Steps:</strong>");
  });
});

describe("email colours read on their backgrounds (4.5:1)", () => {
  const C = EMAIL_COLORS;
  const pairs: [string, string, string][] = [
    ["text on white", C.text, "#ffffff"],
    ["muted on white", C.muted, "#ffffff"],
    ["accent (headings, links, code) on white", C.accent, "#ffffff"],
    ["accent on the code box", C.accent, C.accentTint],
    ["button label on the accent", C.onAccent, C.accent],
    ["warning on white", C.warning, "#ffffff"],
    ["text on the dark box", C.textOnDark, C.dark],
    ["muted on the dark box", C.mutedOnDark, C.dark],
    ["links on the dark box", C.accentOnDark, C.dark],
    ["links on the dark page", C.accentOnDark, C.darkPage],
  ];
  test.each(pairs)("%s", (_name, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  test("the old orange no longer sits on white (3:1)", () => {
    expect(contrastRatio("#ff5722", "#ffffff")).toBeLessThan(4.5);
    for (const n of ["newUser", "resetCode", "twoFactorReset"]) {
      // On the white emails the bright orange only appears inside the dark boxes.
      const onWhite = sent[n].split(`background-color: ${C.dark}`)[0];
      expect(onWhite, n).not.toContain("#ff5722");
    }
  });
});
