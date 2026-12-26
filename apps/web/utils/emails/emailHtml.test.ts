// Email bodies: every value placed in an email's HTML is escaped in one place,
// the `emailHtml` template tag (utils/emails/escape.ts). A name that holds
// markup shows as the characters it holds, in each email the server sends, and
// the email's own markup is the same whatever the name is.
//
// Nothing is sent: fetch, which the mail library calls, is replaced by a recorder.

import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { EmailHtml, emailHtml } from "./escape";

const realFetch = globalThis.fetch;
const realConsole = { log: console.log, error: console.error };
const savedEnv = { key: process.env.RESEND_API_KEY, demo: process.env.DEMO_MODE };
let sent: { to: string[]; subject: string; html: string }[] = [];

beforeEach(() => {
  sent = [];
  process.env.RESEND_API_KEY = "re_test";
  process.env.DEMO_MODE = "";
  console.log = () => {};
  console.error = () => {};
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof init?.body === "string") sent.push(JSON.parse(init.body));
    return Response.json({ id: "recorded" });
  }) as typeof fetch;
});

afterAll(() => {
  globalThis.fetch = realFetch;
  Object.assign(console, realConsole);
  process.env.RESEND_API_KEY = savedEnv.key;
  process.env.DEMO_MODE = savedEnv.demo;
});

/** The tags of an HTML text, in order, without their attributes' values. */
const tagsOf = (html: string) => (html.match(/<\/?[a-zA-Z][a-zA-Z0-9]*/g) ?? []).join(" ");

const MARKUP = `<img src=x onerror="alert(1)"> & <a href='https://example.test'>click</a>`;
const SHOWN = "&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &lt;a href=&#39;https://example.test&#39;&gt;click&lt;/a&gt;";

describe("emailHtml", () => {
  test("a value is escaped as text", () => {
    expect(String(emailHtml`<p>Hello ${MARKUP},</p>`)).toBe(`<p>Hello ${SHOWN},</p>`);
  });

  test("a value inside an attribute cannot end the attribute", () => {
    const html = String(emailHtml`<a href="${'https://example.test/?a=1&b="><b>x'}">link</a>`);
    expect(html).toBe('<a href="https://example.test/?a=1&amp;b=&quot;&gt;&lt;b&gt;x">link</a>');
    expect(tagsOf(html)).toBe("<a </a");
  });

  test("a piece made with emailHtml goes in as it is, and its own values are escaped once", () => {
    const piece = emailHtml`<strong>${"Tom & Ann"}</strong>`;
    expect(piece).toBeInstanceOf(EmailHtml);
    expect(String(emailHtml`<p>${piece}</p>`)).toBe("<p><strong>Tom &amp; Ann</strong></p>");
  });

  test("a plain string that looks like markup is text, wherever it comes from", () => {
    expect(String(emailHtml`${"<strong>x</strong>"}`)).toBe("&lt;strong&gt;x&lt;/strong&gt;");
  });

  test("numbers show; null, undefined and false add nothing", () => {
    expect(String(emailHtml`a${1}b${0}c${null}d${undefined}e${false}f${""}g`)).toBe("a1b0cdefg");
  });
});

describe("the emails the server sends", () => {
  test("sign-up: a name with markup shows as text, for a clinician and for anyone else", async () => {
    const { sendWelcomeEmail } = await import("./user-signup");
    await sendWelcomeEmail("a@example.test", MARKUP, MARKUP, "Doctor-Pending");
    await sendWelcomeEmail("a@example.test", MARKUP, MARKUP, "Triage");
    await sendWelcomeEmail("a@example.test", "Ann", "Lee", "Triage");
    expect(sent).toHaveLength(3);
    const [doctor, triage, plain] = sent.map((m) => m.html);
    for (const html of [doctor, triage]) {
      expect(html).toContain(SHOWN);
      expect(html).not.toContain("<img");
      expect(html).not.toContain("onerror=\"");
      expect(tagsOf(html)).toBe(tagsOf(plain));
    }
    expect(plain).toContain("Hello Ann,");
  });

  test("an account an admin made: the person's and the admin's names and addresses show as text", async () => {
    const { sendNewUserEmail } = await import("./new-user-admin-email");
    const base = { confirmationToken: "token", accountType: "Triage", verificationCode: "A1B2C3" };
    await sendNewUserEmail({
      ...base,
      email: `"><b>x</b>@example.test`,
      firstName: MARKUP,
      lastName: MARKUP,
      adminSender: { firstName: MARKUP, lastName: "<i>Admin</i>", email: "<u>admin</u>@example.test" },
    });
    await sendNewUserEmail({
      ...base,
      email: "ann@example.test",
      firstName: "Ann",
      lastName: "Lee",
      adminSender: { firstName: "Ada", lastName: "Admin", email: "admin@example.test" },
    });
    expect(sent).toHaveLength(2);
    const [marked, plain] = sent.map((m) => m.html);
    expect(marked).toContain(SHOWN);
    expect(marked).toContain("&lt;i&gt;Admin&lt;/i&gt;");
    expect(marked).toContain("&lt;u&gt;admin&lt;/u&gt;@example.test");
    for (const raw of ["<img", "<i>", "<u>", "<b>x</b>"]) expect(marked).not.toContain(raw);
    expect(tagsOf(marked)).toBe(tagsOf(plain));
    // The code and the plain parts are as they were.
    expect(plain).toContain("Hello Ann,");
    expect(plain).toContain(">A1B2C3</p>");
    expect(plain).toContain("This account was created by Ada Admin (admin@example.test) from the admin dashboard.");
  });

  test("the reset code email: the code and the linked Telegram account show as text", async () => {
    const { sendVerificationEmail } = await import("./forgot-password");
    await sendVerificationEmail("a@example.test", "<b>1</b>", "@<i>amira</i>");
    await sendVerificationEmail("a@example.test", "A1B2C3", "@amira");
    await sendVerificationEmail("a@example.test", "A1B2C3");
    const [marked, plain, noTelegram] = sent.map((m) => m.html);
    expect(marked).toContain("&lt;b&gt;1&lt;/b&gt;");
    expect(marked).toContain("@&lt;i&gt;amira&lt;/i&gt;");
    expect(tagsOf(marked)).toBe(tagsOf(plain));
    // The code as its own line, in the code role (emailType.test.ts checks the type).
    expect(plain).toMatch(/<h2 style="[^"]*">A1B2C3<\/h2>/);
    expect(plain).toContain("<strong>@amira</strong>");
    expect(noTelegram).not.toContain("Telegram");
  });

  test("these templates build their body with emailHtml", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    for (const f of ["forgot-password.ts", "new-user-admin-email.ts", "user-signup.ts", "two-factor-reset.ts"]) {
      const source = readFileSync(join(import.meta.dir, f), "utf8");
      expect(source).toContain("html: emailHtml`");
      // One body per file, and no second, untagged template next to it.
      expect(source.match(/html:\s*`/g)).toBeNull();
    }
  });
});
