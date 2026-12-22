import { describe, expect, test } from "bun:test";
import {
  demoBlockedBody,
  isDemoBlocked,
  isDemoProfile,
  isDemoVisitorEmail,
  isOtherDemoVisitor,
  hiddenFromDemoViewer,
  demoVisitorRole,
  DEMO_ENTRY_NOTE,
  DEMO_NOTICE,
  DEMO_VISITOR_EMAIL_DOMAIN,
} from "./types";

describe("demo contract", () => {
  test("the blocked answer is recognised", () => {
    expect(isDemoBlocked(403, demoBlockedBody())).toBe(true);
  });

  test("an ordinary 403 is not a demo block", () => {
    expect(isDemoBlocked(403, { error: "Forbidden" })).toBe(false);
    expect(isDemoBlocked(403, null)).toBe(false);
    expect(isDemoBlocked(403, "Not available in the demo")).toBe(false);
  });

  test("the same body with another status is not a demo block", () => {
    expect(isDemoBlocked(401, demoBlockedBody())).toBe(false);
    expect(isDemoBlocked(200, demoBlockedBody())).toBe(false);
  });

  test("a profile without the field is not a demo (older servers)", () => {
    expect(isDemoProfile({})).toBe(false);
    expect(isDemoProfile({ demo: null })).toBe(false);
    expect(isDemoProfile(null)).toBe(false);
    expect(isDemoProfile(undefined)).toBe(false);
  });

  test("a profile with the field is a demo", () => {
    expect(isDemoProfile({ demo: { roles: ["admin"], notice: DEMO_NOTICE } })).toBe(true);
  });
});

describe("the banner line", () => {
  test("says the made-up patients are the visitor's own and when they are cleared", () => {
    expect(DEMO_NOTICE).toBe("Made-up patients. Yours alone, cleared after a day without use.");
  });
});

describe("visitors' own demo accounts", () => {
  const viewer = "11111111-1111-4111-8111-111111111111";
  const other = "22222222-2222-4222-8222-222222222222";
  const visitorMail = (who: string) => `admin-${who.slice(0, 4)}@${DEMO_VISITOR_EMAIL_DOMAIN}`;

  test("a visitor's account is told apart by its e-mail domain only", () => {
    expect(isDemoVisitorEmail(visitorMail(viewer))).toBe(true);
    expect(isDemoVisitorEmail(visitorMail(viewer).toUpperCase())).toBe(true);
    expect(isDemoVisitorEmail("amira@demo.firstline.local")).toBe(false);
    expect(isDemoVisitorEmail(`x@evil-${DEMO_VISITOR_EMAIL_DOMAIN}`)).toBe(false);
    expect(isDemoVisitorEmail(null)).toBe(false);
  });

  test("lists leave out other visitors, never the viewer or a seeded or real account", () => {
    expect(isOtherDemoVisitor({ id: other, email: visitorMail(other) }, viewer)).toBe(true);
    expect(isOtherDemoVisitor({ userId: viewer, email: visitorMail(viewer) }, viewer)).toBe(false);
    expect(isOtherDemoVisitor({ id: other, email: "omar@demo.firstline.local" }, viewer)).toBe(false);
    expect(isOtherDemoVisitor({ id: other, email: "someone@clinic.org" }, viewer)).toBe(false);
  });

  test("a visitor's role comes from the start of their account's e-mail", () => {
    expect(demoVisitorRole(`doctor-ab12@${DEMO_VISITOR_EMAIL_DOMAIN}`)).toBe("doctor");
    expect(demoVisitorRole(`admin-ab12@${DEMO_VISITOR_EMAIL_DOMAIN}`)).toBe("admin");
    expect(demoVisitorRole(`owner-ab12@${DEMO_VISITOR_EMAIL_DOMAIN}`)).toBeNull();
    // The kinds of account the entry offers are role words too.
    for (const role of ["triage", "anesthesia", "mental"]) {
      expect(demoVisitorRole(`${role}-ab12@${DEMO_VISITOR_EMAIL_DOMAIN}`)).toBe(role);
    }
    expect(demoVisitorRole(`constructor-ab12@${DEMO_VISITOR_EMAIL_DOMAIN}`)).toBeNull();
    expect(demoVisitorRole("doctor-ab12@clinic.org")).toBeNull();
  });

  test("a visitor's lists leave out the seeded account they were copied from, and others' copies", () => {
    const me = { id: viewer, email: visitorMail(viewer) };
    expect(hiddenFromDemoViewer({ id: "t", email: "amira@demo.firstline.local" }, me)).toBe(true);
    expect(hiddenFromDemoViewer({ id: "t", email: "sara@demo.firstline.local" }, me)).toBe(false);
    expect(hiddenFromDemoViewer({ id: other, email: visitorMail(other) }, me)).toBe(true);
    expect(hiddenFromDemoViewer({ id: viewer, email: visitorMail(viewer) }, me)).toBe(false);
    // A visitor who came in as the Triage kind is the same seeded person as the `admin` role.
    const triage = { id: viewer, email: `triage-ab12@${DEMO_VISITOR_EMAIL_DOMAIN}` };
    expect(hiddenFromDemoViewer({ id: "t", email: "amira@demo.firstline.local" }, triage)).toBe(true);
    expect(hiddenFromDemoViewer({ id: "t", email: "sara@demo.firstline.local" }, triage)).toBe(false);
    // Anyone who isn't a visitor (the reviewer account, every organization) sees everyone but copies.
    const seeded = { id: "o", email: "omar@demo.firstline.local" };
    expect(hiddenFromDemoViewer({ id: "t", email: "amira@demo.firstline.local" }, seeded)).toBe(false);
    expect(hiddenFromDemoViewer({ id: "t", email: "x@clinic.org" }, null)).toBe(false);
  });

  test("the entry line says the demo is the visitor's own and when it is cleared", () => {
    expect(DEMO_ENTRY_NOTE).toBe("Your demo is yours alone and is cleared after a day without use.");
    // Patients are the visitor's own copy now: nothing is said to be shared.
    expect(DEMO_ENTRY_NOTE).not.toMatch(/shared/);
  });
});
