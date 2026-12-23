// apps/web/lib/demo/visitorCheck.test.ts
//
// "Is this visitor known?" (POST /api/demo/visitor), without a database: whose id is read, what
// the answer says and what it never says, and that nothing answers on a server that isn't a
// demo. The lookup itself runs against a database in entryChoice.db.test.ts.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { setDemoMarkerLookupForTests } from "./config";
import { DEMO_BODY_MAX_BYTES } from "./entryChoice";
import { hashVisitorKey } from "./visitorRules";
import { DEMO_VISITOR_CHECK_LIMIT, checkVisitor, visitorAnswer, type LastCopyFacts } from "./visitorCheck";
import { CLINICIAN } from "@firstline/shared/user";

const PHONE_ID = "A".repeat(22);
const BROWSER_ID = "B".repeat(22);
const USED = new Date("2026-12-22T09:30:00.000Z");
const clinician: LastCopyFacts = {
  role: "doctor",
  accountType: CLINICIAN,
  specialties: ["Spine"],
  adminRights: true,
  lastSeenAt: USED,
};

let savedMode: string | undefined;
let markerLookups = 0;
let nextAddress = 0;

function server(mode: string | undefined, marker: boolean) {
  if (mode === undefined) delete process.env.DEMO_MODE;
  else process.env.DEMO_MODE = mode;
  markerLookups = 0;
  setDemoMarkerLookupForTests(
    async () => {
      markerLookups += 1;
      return marker;
    },
    () => {},
  );
}

/** A lookup that knows the given ids and records what it was asked for. */
function finder(known: Record<string, LastCopyFacts> = {}) {
  const asked: string[] = [];
  const byHash = new Map(Object.entries(known).map(([id, facts]) => [hashVisitorKey(id), facts]));
  const lookUp = async (keyHash: string) => {
    asked.push(keyHash);
    return byHash.get(keyHash) ?? null;
  };
  return { asked, lookUp };
}

const check = (
  f: ReturnType<typeof finder>,
  body: unknown,
  cookieHeader: string | null = null,
  address = `203.0.113.${(nextAddress += 1)}`,
) =>
  checkVisitor({
    bodyText: typeof body === "string" ? body : JSON.stringify(body),
    cookieHeader,
    address,
    lookUp: f.lookUp,
  });

beforeEach(() => {
  savedMode = process.env.DEMO_MODE;
  server("true", true);
});
afterEach(() => {
  if (savedMode === undefined) delete process.env.DEMO_MODE;
  else process.env.DEMO_MODE = savedMode;
  setDemoMarkerLookupForTests(null);
});

describe("POST /api/demo/visitor (lib/demo/visitorCheck.ts)", () => {
  test("a server that isn't a demo answers 404 and looks nothing up", async () => {
    const f = finder({ [PHONE_ID]: clinician });
    server(undefined, true);
    expect((await check(f, { visitor: PHONE_ID })).status).toBe(404);
    expect((await check(f, {}, `fl_demo_visitor=${BROWSER_ID}`)).status).toBe(404);
    expect((await check(f, "{oops")).status).toBe(404);
    expect(markerLookups).toBe(0);
    server("true", false);
    expect((await check(f, { visitor: PHONE_ID })).status).toBe(404);
    expect(f.asked).toEqual([]);
  });

  test("the phone's body id is used; the cookie is not read then", async () => {
    const f = finder({ [PHONE_ID]: clinician });
    const out = await check(f, { visitor: PHONE_ID }, `fl_demo_visitor=${BROWSER_ID}`);
    expect(out).toEqual({
      status: 200,
      body: {
        known: true,
        label: "Clinician",
        field: "Orthopedics",
        specialty: "Spine",
        adminRights: true,
        lastUsed: "2026-12-22T09:30:00.000Z",
      },
    });
    expect(f.asked).toEqual([hashVisitorKey(PHONE_ID)]);
  });

  test("the web sends no id: the cookie names the account", async () => {
    const f = finder({ [BROWSER_ID]: { ...clinician, adminRights: false } });
    const out = await check(f, "", `theme=dark; fl_demo_visitor=${BROWSER_ID}; other=1`);
    expect(out.status).toBe(200);
    expect(out.body).toMatchObject({ known: true, adminRights: false });
    expect((await check(f, {}, `fl_demo_visitor=${BROWSER_ID}`)).body).toMatchObject({ known: true });
    expect(f.asked).toEqual([hashVisitorKey(BROWSER_ID), hashVisitorKey(BROWSER_ID)]);
  });

  test("no id anywhere, or one that finds nothing: not known, and that is all it says", async () => {
    const f = finder({ [PHONE_ID]: clinician });
    expect(await check(f, {})).toEqual({ status: 200, body: { known: false } });
    expect(await check(f, {}, "fl_demo_visitor=short")).toEqual({ status: 200, body: { known: false } });
    expect(f.asked).toEqual([]);
    expect(await check(f, { visitor: "C".repeat(22) })).toEqual({ status: 200, body: { known: false } });
    expect(await check(f, {}, `fl_demo_visitor=${"C".repeat(22)}`)).toEqual({ status: 200, body: { known: false } });
  });

  test("anything else in the body is refused, and nothing is looked up", async () => {
    const f = finder({ [PHONE_ID]: clinician });
    const refused: unknown[] = [
      { visitor: "not an id!" },
      { visitor: 7 },
      { visitor: null },
      { visitor: [PHONE_ID] },
      { visitor: PHONE_ID, userId: "c0ffee00-0000-4000-8000-000000000001" },
      { email: "sara@demo.firstline.local" },
      { id: "c0ffee00-0000-4000-8000-000000000001" },
      { role: "doctor" },
      null,
      [PHONE_ID],
      PHONE_ID,
      "{oops",
      JSON.stringify({ visitor: "a".repeat(DEMO_BODY_MAX_BYTES) }),
    ];
    for (const body of refused) {
      const out = await check(f, body, `fl_demo_visitor=${PHONE_ID}`);
      expect(`${JSON.stringify(body).slice(0, 60)}: ${out.status}`).toBe(`${JSON.stringify(body).slice(0, 60)}: 400`);
    }
    expect(f.asked).toEqual([]);
  });

  test("only a visitor id finds an account: a hash, an e-mail or a user id does not", async () => {
    const f = finder({ [PHONE_ID]: clinician });
    // Of the right form, so they are looked up, as themselves: each is hashed and finds nothing.
    for (const guess of [hashVisitorKey(PHONE_ID), "c0ffee00-0000-4000-8000-000000000001"]) {
      expect((await check(f, { visitor: guess })).body).toEqual({ known: false });
    }
    expect((await check(f, { visitor: "doctor-ab12@visitor.demo.firstline.local" })).status).toBe(400);
  });

  test("limited per address, in a count of its own", async () => {
    const f = finder({ [PHONE_ID]: clinician });
    const address = "203.0.113.250";
    for (let i = 0; i < DEMO_VISITOR_CHECK_LIMIT.max; i++) {
      expect((await check(f, { visitor: PHONE_ID }, null, address)).status).toBe(200);
    }
    const limited = await check(f, { visitor: PHONE_ID }, null, address);
    expect(limited.status).toBe(429);
    expect(limited.body).toEqual({ error: "Too many tries. Wait a minute." });
    expect(f.asked.length).toBe(DEMO_VISITOR_CHECK_LIMIT.max);
    // Another address is not held back by it.
    expect((await check(f, { visitor: PHONE_ID }, null, "203.0.113.251")).status).toBe(200);
  });
});

describe("what the answer says", () => {
  test("the account as it is now: type, field, first specialty, admin rights, last use", () => {
    expect(visitorAnswer(null)).toEqual({ known: false });
    expect(visitorAnswer({ role: "triage", accountType: "Triage", specialties: [], adminRights: true, lastSeenAt: USED })).toEqual({
      known: true,
      label: "Triage",
      field: null,
      specialty: null,
      adminRights: true,
      lastUsed: USED.toISOString(),
    });
    expect(visitorAnswer({ role: "admin", accountType: "Triage", specialties: [], adminRights: true, lastSeenAt: USED })).toMatchObject({
      label: "Triage",
      field: null,
    });
    expect(visitorAnswer({ ...clinician, specialties: ["Foot & Ankle", "Spine"], adminRights: false })).toMatchObject({
      label: "Clinician",
      field: "Orthopedics",
      specialty: "Foot & Ankle",
      adminRights: false,
    });
  });

  test("an account its visitor changed is described as it is, not as it was made", () => {
    // Made as a clinician, now a triage account: no field, no specialty, whatever is left in the names.
    expect(visitorAnswer({ ...clinician, accountType: "Triage" })).toMatchObject({
      label: "Triage",
      field: null,
      specialty: null,
    });
    // Made as triage, now a clinician with a specialty of the orthopedic list.
    expect(
      visitorAnswer({ role: "admin", accountType: CLINICIAN, specialties: ["Spine"], adminRights: true, lastSeenAt: USED }),
    ).toMatchObject({ label: "Clinician", field: "Orthopedics", specialty: "Spine" });
    // A clinician with no specialty, or one no list has: no field is claimed.
    expect(visitorAnswer({ ...clinician, specialties: [] })).toMatchObject({ field: null, specialty: null });
    expect(visitorAnswer({ ...clinician, specialties: ["Cardiology"] })).toMatchObject({
      field: null,
      specialty: "Cardiology",
    });
  });

  test("it names no account: no id, no e-mail, no name, no role word", () => {
    const answer = visitorAnswer(clinician);
    expect(Object.keys(answer).sort()).toEqual(["adminRights", "field", "known", "label", "lastUsed", "specialty"]);
  });
});
