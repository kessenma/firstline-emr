// apps/web/lib/demo/addPatients.test.ts
//
// "Add demo patients" (GET and POST /api/demo/patients/add) without a database: who may, which
// pool, the language choice, no repeats until the pool is used up, what each patient is made of,
// that MedGemma is asked for exactly those patients, and that the pool's test labels reach no
// answer. The old POST /api/demo/sample-intake answers through the same code in its old shape.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import {
  ADD_DEMO_PATIENTS_COUNT,
  ADD_DEMO_PATIENTS_TEXT as T,
  DEMO_PATIENTS_CHOICES,
  DEMO_PATIENTS_MIX,
  isDemoBlocked,
  type AddDemoPatientsAnswer,
  type DemoPatientsState,
  type DemoPoolKind,
} from "@firstline/shared/demo";
import { validateCreateListItems } from "@firstline/shared/clinical";
import { intakeListItems } from "@/app/api/telegram-intake-form/[token]/intakeListItems";
import { setDemoMarkerLookupForTests } from "./config";
import {
  addDemoPatients,
  demoPatientsState,
  dobForAge,
  languagesFor,
  patientPlan,
  pickAtRandom,
  planListItems,
  readAddRequest,
  sendSampleIntake,
  type AddPatientsDeps,
  type PoolCase,
} from "./addPatients";
import { POOL_FILES, poolTableRows } from "./poolTable";
import { POOL_LANGUAGE_NAMES } from "./pool/pool";

const VISITOR = "c0ffee00-0000-4000-8000-000000000001";
const SEEDED = "c0ffee00-0000-4000-8000-000000000002";
const SPACE = "5bace000-0000-4000-8000-000000000001";
const WEB = join(import.meta.dir, "../..");

let savedMode: string | undefined;
function server(mode: string | undefined, marker: boolean) {
  if (mode === undefined) delete process.env.DEMO_MODE;
  else process.env.DEMO_MODE = mode;
  setDemoMarkerLookupForTests(async () => marker, () => {});
}

/** The pool as the table holds it, without labels (what `load` answers). */
const CASES: PoolCase[] = (Object.values(POOL_FILES) as (typeof POOL_FILES)[DemoPoolKind][]).flatMap((doc) =>
  poolTableRows(doc).map((r) => ({ caseKey: r.caseKey, kind: r.kind, text: r.text as PoolCase["text"], facts: r.facts })),
);
const LABELS = (Object.values(POOL_FILES) as (typeof POOL_FILES)[DemoPoolKind][]).flatMap((doc) => poolTableRows(doc).map((r) => r.labels));

function fakes(kind: DemoPoolKind = "telehealth", opts: { runNowOk?: boolean; steal?: (keys: string[]) => string[] } = {}) {
  const draws: Array<{ caseKey: string; choice: string; language: string; at: number }> = [];
  const created: Array<{ caseKey: string; language: string; userId: string; space: string }> = [];
  const asked: string[][] = [];
  let tick = 0;
  const deps: AddPatientsDeps = {
    account: async (id) =>
      id === VISITOR ? { demoSpace: SPACE, visitorId: "v1" } : id === SEEDED ? { demoSpace: null, visitorId: null } : null,
    kindOfSpace: async () => kind,
    ensurePool: async () => {},
    poolKeys: async (k) => CASES.filter((c) => c.kind === k).map((c) => ({ caseKey: c.caseKey, languages: Object.keys(c.text) })),
    drawn: async () => {
      const latest = [...draws].sort((a, b) => b.at - a.at)[0];
      return { keys: new Set(draws.map((d) => d.caseKey)), lastChoice: latest?.choice ?? null };
    },
    reserve: async (_space, picks, choice) => {
      const at = ++tick;
      const stolen = new Set(opts.steal?.(picks.map((p) => p.caseKey)) ?? []);
      const got: string[] = [];
      for (const p of picks) {
        if (stolen.has(p.caseKey) || draws.some((d) => d.caseKey === p.caseKey)) continue;
        draws.push({ caseKey: p.caseKey, choice, language: p.language, at });
        got.push(p.caseKey);
      }
      return got;
    },
    load: async (keys) => CASES.filter((c) => keys.includes(c.caseKey)),
    create: async (c, language, creator) => {
      created.push({ caseKey: c.caseKey, language, userId: creator.userId, space: creator.demoSpace });
      return `p-${created.length}`;
    },
    link: async () => {},
    runNow: async (ids) => {
      asked.push([...ids]);
      return { ok: opts.runNowOk ?? true };
    },
  };
  return { deps, draws, created, asked };
}

const add = (deps: AddPatientsDeps, body: unknown = {}, userId: string | null = VISITOR) => addDemoPatients({ userId, body, deps });

beforeEach(() => {
  savedMode = process.env.DEMO_MODE;
  server("true", true);
});
afterEach(() => {
  if (savedMode === undefined) delete process.env.DEMO_MODE;
  else process.env.DEMO_MODE = savedMode;
  setDemoMarkerLookupForTests(null);
});

describe("who may add them", () => {
  test("a visitor: five patients in their own space, then MedGemma for exactly those", async () => {
    const f = fakes();
    const out = await add(f.deps, { language: "ar" });
    expect(out.status).toBe(200);
    expect(f.created).toHaveLength(ADD_DEMO_PATIENTS_COUNT);
    for (const c of f.created) expect(c).toMatchObject({ userId: VISITOR, space: SPACE, language: "ar" });
    expect(f.asked).toEqual([["p-1", "p-2", "p-3", "p-4", "p-5"]]);
    const body = out.body as AddDemoPatientsAnswer;
    expect(body).toMatchObject({ ok: true, patientIds: ["p-1", "p-2", "p-3", "p-4", "p-5"], medgemmaAsked: true, kind: "telehealth", language: "ar", remaining: 95, total: 100 });
    expect(body.message).toBe(T.added(5, true, "telehealth"));
  });

  test("MedGemma not connected: the patients still arrive, and the answer says it was not asked", async () => {
    const out = await add(fakes("telehealth", { runNowOk: false }).deps);
    expect(out.status).toBe(200);
    expect(out.body).toMatchObject({ medgemmaAsked: false, message: T.added(5, false, "telehealth") });
  });

  test("the reviewer or seeded staff: the demo's refusal; nobody: 401; off a demo: 404; nothing created", async () => {
    const f = fakes();
    const refused = await add(f.deps, {}, SEEDED);
    expect(refused.status).toBe(403);
    expect(isDemoBlocked(403, refused.body)).toBe(true);
    expect((await add(f.deps, {}, null)).status).toBe(401);
    expect((await demoPatientsState({ userId: SEEDED, deps: f.deps })).status).toBe(403);
    server(undefined, false);
    expect((await add(f.deps)).status).toBe(404);
    expect((await demoPatientsState({ userId: VISITOR, deps: f.deps })).status).toBe(404);
    expect(f.created).toEqual([]);
    expect(f.draws).toEqual([]);
  });

  test("the routes take the account from the session and name no space", () => {
    for (const path of ["app/api/demo/patients/add/route.ts", "app/api/demo/sample-intake/route.ts"]) {
      const route = readFileSync(join(WEB, path), "utf8");
      expect(route).toContain("session?.userId");
      expect(route).toContain("if (!(await isDemo())) notFound();");
      expect(route).not.toMatch(/body\??\.(userId|demoSpace|space|visitor)/);
    }
  });
});

describe("which pool", () => {
  test("a telehealth visitor draws telehealth cases, everyone else surgical ones", async () => {
    const t = fakes("telehealth");
    await add(t.deps);
    expect(t.created.every((c) => c.caseKey.startsWith("th-"))).toBe(true);
    const s = fakes("surgical");
    const out = await add(s.deps);
    expect(s.created.every((c) => c.caseKey.startsWith("sx-"))).toBe(true);
    expect(out.body).toMatchObject({ kind: "surgical", total: 100, message: T.added(5, true, "surgical") });
  });

  test("the clinicians of a telehealth visitor are made sure of first, and a failure there stops nothing", async () => {
    const order: string[] = [];
    const f = fakes("telehealth");
    const create = f.deps.create;
    f.deps.create = async (...args) => {
      order.push("create");
      return create(...args);
    };
    f.deps.clinicians = async (space) => {
      order.push(`clinicians ${space}`);
    };
    expect((await add(f.deps)).status).toBe(200);
    expect(order[0]).toBe(`clinicians ${SPACE}`);
    const g = fakes("telehealth");
    g.deps.clinicians = async () => {
      throw new Error("no database");
    };
    expect((await add(g.deps)).status).toBe(200);
    expect(g.created).toHaveLength(5);
    const s = fakes("surgical");
    let called = false;
    s.deps.clinicians = async () => {
      called = true;
    };
    await add(s.deps);
    expect(called).toBe(false);
  });
});

describe("no repeats until the pool is used up", () => {
  test("twenty taps take all hundred cases once each; the next says the pool is used up", async () => {
    const f = fakes("surgical");
    for (let i = 0; i < 20; i++) {
      const out = await add(f.deps);
      expect(out.status).toBe(200);
      expect((out.body as AddDemoPatientsAnswer).remaining).toBe(100 - 5 * (i + 1));
    }
    expect(new Set(f.created.map((c) => c.caseKey)).size).toBe(100);
    const done = await add(f.deps);
    expect(done.status).toBe(409);
    expect(done.body).toMatchObject({ error: T.usedUp(100), remaining: 0, total: 100 });
    expect(f.created).toHaveLength(100);
    expect((await demoPatientsState({ userId: VISITOR, deps: f.deps })).body).toMatchObject({ remaining: 0, total: 100 });
  });

  test("the last tap takes what is left", async () => {
    const f = fakes("telehealth");
    for (let i = 0; i < 33; i++) await add(f.deps, { count: 3 });
    const out = await add(f.deps, { count: 3 });
    expect((out.body as AddDemoPatientsAnswer).patientIds).toHaveLength(1);
    expect((out.body as AddDemoPatientsAnswer).remaining).toBe(0);
  });

  test("cases another tap claimed in the same moment are left out; none left at all is a 409", async () => {
    const some = fakes("telehealth", { steal: (keys) => keys.slice(0, 2) });
    const out = await add(some.deps);
    expect((out.body as AddDemoPatientsAnswer).patientIds).toHaveLength(3);
    expect(some.created).toHaveLength(3);
    const all = fakes("telehealth", { steal: (keys) => keys });
    expect((await add(all.deps)).status).toBe(409);
    expect(all.created).toEqual([]);
  });
});

describe("the language", () => {
  test("Arabic or English: every patient in it; Mix: both, three and two", async () => {
    for (const lang of ["ar", "en"]) {
      const f = fakes();
      await add(f.deps, { language: lang });
      expect(f.created.map((c) => c.language)).toEqual(Array(5).fill(lang));
    }
    const m = fakes();
    const out = await add(m.deps, { language: DEMO_PATIENTS_MIX });
    const counts = m.created.reduce<Record<string, number>>((a, c) => ({ ...a, [c.language]: (a[c.language] ?? 0) + 1 }), {});
    expect(Object.values(counts).sort()).toEqual([2, 3]);
    expect(Object.keys(counts).sort()).toEqual(["ar", "en"]);
    expect(out.body).toMatchObject({ language: "mix" });
  });

  test("left out: the visitor's last choice, else Arabic for telehealth and English for surgical", async () => {
    const t = fakes("telehealth");
    expect((await demoPatientsState({ userId: VISITOR, deps: t.deps })).body).toMatchObject({ language: "ar", remaining: 100, total: 100 } satisfies Partial<DemoPatientsState>);
    await add(t.deps);
    expect(t.created.every((c) => c.language === "ar")).toBe(true);
    const s = fakes("surgical");
    expect((await demoPatientsState({ userId: VISITOR, deps: s.deps })).body).toMatchObject({ language: "en", kind: "surgical" });
    await add(s.deps, { language: "mix" });
    await add(s.deps);
    expect(s.draws.slice(5).every((d) => d.choice === "mix")).toBe(true);
    expect((await demoPatientsState({ userId: VISITOR, deps: s.deps })).body).toMatchObject({ language: "mix", remaining: 90 });
  });

  test("a language the pool isn't written in, a bad count or a bad body: 400, nothing drawn", async () => {
    const f = fakes();
    expect((await add(f.deps, { language: "fr" })).status).toBe(400);
    expect((await add(f.deps, { language: "Arabic" })).status).toBe(400);
    expect((await add(f.deps, { language: 3 })).status).toBe(400);
    for (const count of [0, 6, 2.5, "5"]) expect((await add(f.deps, { count })).status).toBe(400);
    expect(f.draws).toEqual([]);
    expect(readAddRequest(null)).toEqual({ ok: true, language: null, count: 5 });
    expect(readAddRequest("text")).toEqual({ ok: true, language: null, count: 5 });
    expect(readAddRequest({ language: "en", count: 2 })).toEqual({ ok: true, language: "en", count: 2 });
  });

  test("the buttons offer each language of the pool and the mix, nothing else", () => {
    const poolLangs = [...new Set(Object.values(POOL_FILES).flatMap((d) => d.languages))].sort();
    expect(DEMO_PATIENTS_CHOICES.map((c) => c.key).filter((k) => k !== DEMO_PATIENTS_MIX).sort()).toEqual(poolLangs);
    expect(DEMO_PATIENTS_CHOICES.map((c) => c.key)).toContain(DEMO_PATIENTS_MIX);
    for (const c of DEMO_PATIENTS_CHOICES) if (c.key !== DEMO_PATIENTS_MIX) expect(c.label).toBe(POOL_LANGUAGE_NAMES[c.key]);
  });

  test("picking and mixing are random but fair", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const picked = pickAtRandom([1, 2, 3, 4, 5, 6], 4, rnd);
    expect(new Set(picked).size).toBe(4);
    expect(pickAtRandom([1, 2], 5, rnd).sort()).toEqual([1, 2]);
    expect(languagesFor("en", 3, ["ar", "en"])).toEqual(["en", "en", "en"]);
    const three = languagesFor("mix", 6, ["ar", "en", "fr"], rnd);
    expect(three.filter((l) => l === "fr")).toHaveLength(2);
    expect(languagesFor("mix", 1, ["ar", "en"], rnd)).toHaveLength(1);
  });
});

describe("the pool's test labels stay on the server", () => {
  test("no answer carries a label", async () => {
    const f = fakes("telehealth");
    const answers = [
      await add(f.deps, { language: "mix" }),
      await demoPatientsState({ userId: VISITOR, deps: f.deps }),
      await sendSampleIntake({ userId: VISITOR, deps: f.deps }),
    ].map((o) => JSON.stringify(o.body));
    for (const a of answers) {
      for (const k of ["expectedSpecialty", "acceptableSpecialties", "lookFirst", "dangerSign", "rationale", "labels"]) expect(a.includes(k)).toBe(false);
    }
  });

  test("the add flow never selects the labels column, and only the pool's own code names the table", () => {
    const source = readFileSync(join(WEB, "lib/demo/addPatients.ts"), "utf8");
    const code = source
      .split("\n")
      .filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*") && !l.trim().startsWith("/*"))
      .join("\n");
    expect(code).not.toMatch(/\blabels\b/);
    // Every file outside tests, the schema and migrations that names the pool's table.
    const named: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        if (name === "node_modules" || name.startsWith(".")) continue;
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) && readFileSync(path, "utf8").includes("demo_patient_pool")) {
          named.push(relative(WEB, path));
        }
      }
    };
    for (const dir of ["app", "components", "lib", "utils", "hooks"]) walk(join(WEB, dir));
    expect(named.sort()).toEqual(["lib/demo/addPatients.ts", "lib/demo/poolTable.ts", "lib/demo/resetPlan.ts", "lib/testAccounts/removalPlan.ts"]);
    expect(LABELS.length).toBe(200);
  });
});

describe("what each patient is made of", () => {
  const now = new Date("2026-12-31T12:00:00Z");
  const tele = CASES.find((c) => c.caseKey === "th-001")!;
  const surg = CASES.find((c) => c.caseKey === "sx-001")!;

  test("a telehealth patient: the intake form's fields in the chosen language, no gender (the form doesn't ask it)", () => {
    const plan = patientPlan(tele, "en", now);
    const t = tele.text.en;
    expect(plan.columns).toMatchObject({
      firstName: t.firstName,
      lastName: t.lastName,
      city: t.city,
      chiefComplaint: t.chiefComplaint,
      country: "Palestine - Gaza",
      language: "English",
      isPatient: false,
      patientRelation: "Mother",
      phone: { countryCode: "+970", phoneNumber: "000000001" },
      weightValue: 11,
      weightUnit: "kg",
    });
    expect("gender" in plan.columns).toBe(false);
    expect(patientPlan(tele, "ar", now).columns).toMatchObject({ firstName: tele.text.ar.firstName, language: "Arabic" });
    // The telehealth form's answers with no column are not written.
    for (const k of ["severity", "hba1c", "bloodPressure", "consent", "goodInternet", "region", "intake"]) expect(k in plan.columns).toBe(false);
  });

  test("a surgical patient: the screening's gender, diagnosis, planned operation, walking aid and past operations", () => {
    const plan = patientPlan(surg, "en", now);
    expect(plan.columns).toMatchObject({
      gender: "Male",
      diagnosis: "Malunited left femoral shaft fracture",
      plannedOperation: "Corrective osteotomy and nailing",
      baselineAmbu: "Crutches",
      country: "Jordan",
    });
    expect(plan.lists.noKnownAllergies).toBe(true);
    const withOps = CASES.find((c) => c.kind === "surgical" && (c.text.en as { pastSurgicalHistory: string[] }).pastSurgicalHistory.length > 0)!;
    const items = planListItems(patientPlan(withOps, "ar", now), intakeListItems);
    expect(items.some((i) => i.kind === "surgery")).toBe(true);
  });

  test("every case in every language makes list rows the list service accepts", () => {
    let rows = 0;
    for (const c of CASES) {
      for (const lang of Object.keys(c.text)) {
        const plan = patientPlan(c, lang, now);
        const items = planListItems(plan, intakeListItems);
        const t = c.text[lang];
        expect(items.filter((i) => i.kind === "problem").map((i) => i.text)).toEqual(t.chronicDiseases);
        expect(items.filter((i) => i.kind === "medication").map((i) => i.text)).toEqual(t.medications);
        if (items.length > 0) {
          const checked = validateCreateListItems({ items });
          expect(checked.ok ? "ok" : `${c.caseKey}.${lang}: ${checked.errors.join("; ")}`).toBe("ok");
        }
        rows += items.length;
      }
    }
    expect(rows).toBeGreaterThan(200);
  });

  test("an age gives a date of birth that reads as that age all year; a baby gets four weeks", () => {
    for (const day of ["2026-01-01T12:00:00Z", "2026-06-30T12:00:00Z", "2026-12-31T12:00:00Z"]) {
      const at = new Date(day);
      const dob = dobForAge(55, at);
      expect(at.getUTCFullYear() - dob.getUTCFullYear()).toBe(55);
      expect(dob.getUTCMonth()).toBe(0);
      expect((at.getTime() - dobForAge(0, at).getTime()) / 86_400_000).toBe(28);
    }
  });
});

describe("the old sample intake route", () => {
  test("five Arabic patients from the pool, answered in the old shape", async () => {
    const f = fakes("telehealth");
    const out = await sendSampleIntake({ userId: VISITOR, deps: f.deps });
    expect(out.status).toBe(200);
    expect(Object.keys(out.body).sort()).toEqual(["medgemmaAsked", "message", "ok", "patientIds"]);
    expect(f.created.map((c) => c.language)).toEqual(Array(5).fill("ar"));
    expect((await sendSampleIntake({ userId: SEEDED, deps: f.deps })).status).toBe(403);
  });
});
