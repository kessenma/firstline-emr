import { describe, expect, test } from "bun:test";
import {
  demoBlockedBody,
  isDemoBlocked,
  isDemoProfile,
  isDemoVisitorEmail,
  isOtherDemoVisitor,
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

  test("the entry line says what is the visitor's and what is shared", () => {
    expect(DEMO_ENTRY_NOTE).toMatch(/yours alone/);
    expect(DEMO_ENTRY_NOTE).toMatch(/after a day without use/);
    expect(DEMO_ENTRY_NOTE).toMatch(/shared with other visitors/);
  });
});
