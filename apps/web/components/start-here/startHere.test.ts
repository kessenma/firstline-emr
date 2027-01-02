// apps/web/components/start-here/startHere.test.ts
//
// "Start here" on the web (./startHere.ts), without a browser:
// - the steps are the plan's words, read out of the plan's own table;
// - which steps an account gets: by its type and field, and nobody can get the anesthesia or
//   mental-health steps on a server as it is today;
// - every link leads to a page that exists and that this account may open, and never to a
//   patient on an organization's server;
// - the guides are pages the docs have today;
// - the card: only on a demo, only for a visitor who asked, and closed stays closed.

import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ANESTHESIA_BETA_NOTE } from "@firstline/shared/beta-features";
import { evaluateChartAccess } from "@firstline/shared/care-team";
import { DoctorSpecialties } from "@firstline/shared/constants";
import { statusSetFor } from "@firstline/shared/patient";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";
import { DEMO_GUIDES, demoEntryInfo } from "@/lib/demo/info";
import { BUILTIN_SPECIALTY_FIELDS } from "@/lib/specialties/builtin";
import { WIZARD_TEXT } from "@/components/demo/demoEntry";
import {
  ADMIN_GUIDE,
  ADMIN_PATH,
  ADMIN_STEP,
  CREATE_PATIENT_PATH,
  DASHBOARD_PATH,
  EMERGENCY_MANUAL_ON_THE_WEB,
  FIELD_SPECIALTIES,
  START_HERE_ANCHOR,
  START_HERE_CARD_KEY,
  START_HERE_INTRO,
  START_HERE_KINDS,
  START_HERE_LABEL,
  START_HERE_PROFILE_PATH,
  START_HERE_TEXT,
  chartPath,
  fieldOfSpecialties,
  guideFor,
  hasStartHere,
  needsPatients,
  pickPatient,
  rememberCardAnswer,
  rememberCardClosed,
  showsCard,
  shownStartHere,
  startHereContent,
  startHereKind,
  type ShownStartHere,
  type StartHereKind,
  type StartHerePatient,
  type StartHereServer,
  type StartHereViewer,
} from "./startHere";

const REPO = join(import.meta.dir, "..", "..", "..", "..");
const WEB = join(REPO, "apps", "web");

// ─── Servers and made-up accounts ───────────────────────────────────────────────────────────

/** An organization's server, with the anesthesia record off and on. */
const ORG: StartHereServer = { demoRoles: null, anesthesiaOn: false };
const ORG_ANESTHESIA_ON: StartHereServer = { demoRoles: null, anesthesiaOn: true };
/** The demo as it is today: what its entry lists (triage, orthopedics, anesthesia). */
const DEMO_TODAY = { demoRoles: demoEntryInfo().kinds.map((kind) => kind.role as string), anesthesiaOn: true, demoGuides: DEMO_GUIDES };
/** The demo before its entry listed the anesthesia clinician. */
const DEMO_BEFORE = { ...DEMO_TODAY, demoRoles: DEMO_TODAY.demoRoles.filter((role) => role !== "anesthesia") };
/** A demo of a later day, that lists the two beta kinds (mental health as well). */
const DEMO_LATER = { ...DEMO_TODAY, demoRoles: [...new Set([...DEMO_TODAY.demoRoles, "anesthesia", "mental"])] };

const VISITOR = "doctor-0123456789ab@visitor.demo.firstline.local";
/** A made-up id in the shape of a patient's or a person's (built from parts: no long literal). */
const id = (n: number) => ["00000000", "0000", "4000", "8000", String(n).padStart(12, "0")].join("-");
const ME = id(111);

const viewer = (over: Partial<StartHereViewer> = {}): StartHereViewer => ({
  accountType: CLINICIAN,
  specialties: ["Spine"],
  isAdmin: false,
  userId: ME,
  email: VISITOR,
  ...over,
});
const TRIAGE_VIEWER = viewer({ accountType: TRIAGE, specialties: [] });
/** Made-up accounts of the two fields nobody can hold yet. */
const ANESTHESIA_VIEWER = viewer({ specialties: ["Anesthesia"], email: "made-up@example.test" });
const MENTAL_VIEWER = viewer({ specialties: ["Mental health"], email: "made-up@example.test" });

/** Made-up patients, in the list's order. */
const PATIENTS: StartHerePatient[] = [
  { id: id(1), specialties: [] },
  { id: id(2), specialties: ["Foot & Ankle"], careTeam: [{ userId: ME, role: "member" }] },
  { id: id(3), specialties: ["Foot & Ankle"], careTeam: [{ userId: "someone-else" }] },
  { id: id(4), specialties: ["spine "] },
  { id: id(5), specialties: ["Spine", "Mental health"] },
  { id: id(6), specialties: ["Anesthesia"] },
];

const links = (shown: ShownStartHere | null) =>
  [...(shown?.steps ?? []), ...(shown?.admin ? [shown.admin.step] : [])].map((step) => step.link?.href ?? null);

// ─── The plan's words ───────────────────────────────────────────────────────────────────────

describe("the steps are the plan's words", () => {
  const plan = readFileSync(join(REPO, "docs", "features", "specialties-and-demo-entry", "README.md"), "utf8");
  const section = plan.slice(plan.indexOf("### Start here"), plan.indexOf('## "Anesthesia wanted" on a patient'));
  /** The table's rows by their first cell, marks for code out. */
  const rows = new Map(
    section
      .split("\n")
      .filter((line) => line.startsWith("| ") && !line.startsWith("| ---") && !line.startsWith("| Kind"))
      .map((line) => line.split("|").map((cell) => cell.replace(/`/g, "").trim()))
      .map((cells) => [cells[1], cells[2]] as const),
  );
  /** A row's cell as its numbered steps, its quoted sentence and its guide. */
  const parts = (cell: string) => {
    const pieces = cell.split(" · ");
    const guide = pieces.find((piece) => piece.startsWith("Guide: ")) ?? null;
    const quoted = pieces.find((piece) => piece.startsWith('"')) ?? null;
    const steps = pieces[0].includes("1. ") ? pieces[0].split(/\s*\d\.\s+/).filter(Boolean) : [pieces[0]];
    return { steps, guide, note: quoted ? quoted.slice(1, -1) : null };
  };

  const ROW_OF: Record<StartHereKind, string> = {
    triage: "Triage",
    clinician: "Clinician, orthopedics",
    anesthesia: "Clinician, anesthesia Beta, on an organization's server",
    anesthesia_demo: "Clinician, anesthesia Beta, in the demo",
    mental: "Clinician, mental health Beta",
  };

  test("the table has the rows this file was written against", () => {
    expect([...rows.keys()]).toEqual([...Object.values(ROW_OF), "With admin rights, added to any"]);
    expect([...START_HERE_KINDS].sort()).toEqual(Object.keys(ROW_OF).sort() as StartHereKind[]);
  });

  for (const kind of Object.keys(ROW_OF) as StartHereKind[]) {
    test(`${ROW_OF[kind]}: every step, the sentence under them and the guide's name, word for word`, () => {
      const row = parts(rows.get(ROW_OF[kind])!);
      const content = startHereContent(kind);
      expect(content.steps.map((step) => step.text)).toEqual(row.steps);
      expect(content.guide.label).toBe(row.guide!);
      expect(content.note ?? null).toBe(row.note);
    });
  }

  test("with admin rights, added to any: the one step and its guide", () => {
    const row = parts(rows.get("With admin rights, added to any")!);
    expect([ADMIN_STEP.text]).toEqual(row.steps);
    expect(ADMIN_GUIDE.label).toBe(row.guide!);
  });

  test("the emergency manual: the plan's sentence about where it is, and nothing of the manual", () => {
    const flat = section.replace(/\s+/g, " ");
    expect(flat).toContain(`On the web it reads "${EMERGENCY_MANUAL_ON_THE_WEB}"`);
    for (const kind of ["anesthesia", "anesthesia_demo"] as const) {
      const step = startHereContent(kind).steps[4];
      expect(step.text).toBe("Emergency manual.");
      expect(step.where).toBe(EMERGENCY_MANUAL_ON_THE_WEB);
      // Nothing to open on the web: no link, no list, no index.
      expect(step.link).toBeUndefined();
    }
    // The word appears in this module in those two steps and nowhere else.
    const source = readFileSync(join(import.meta.dir, "startHere.ts"), "utf8");
    const code = source.split("\n").filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("*") && !line.trim().startsWith("/*"));
    expect(code.filter((line) => /manual/i.test(line)).map((line) => line.trim())).toEqual([
      "export const EMERGENCY_MANUAL_ON_THE_WEB =",
      `"${EMERGENCY_MANUAL_ON_THE_WEB}";`,
      '{ key: "emergency-manual", text: "Emergency manual.", where: EMERGENCY_MANUAL_ON_THE_WEB },',
      '{ key: "emergency-manual", text: "Emergency manual.", where: EMERGENCY_MANUAL_ON_THE_WEB },',
    ]);
  });

  test("the Beta sentences are the ones the app already says, unchanged", () => {
    expect(startHereContent("anesthesia").beta).toBe(ANESTHESIA_BETA_NOTE);
    expect(startHereContent("anesthesia_demo").beta).toBe(ANESTHESIA_BETA_NOTE);
    expect(ANESTHESIA_BETA_NOTE).toBe("Built from research. Not yet reviewed by an anesthesiologist.");
    expect(startHereContent("mental").beta).toBe(WIZARD_TEXT.betaNote);
    expect(startHereContent("triage").beta).toBeNull();
    expect(startHereContent("clinician").beta).toBeNull();
  });

  test("the phone says the same: its title, its first line and its steps for the anesthesia record", () => {
    const phone = readFileSync(join(REPO, "apps", "mobile", "src", "components", "start-here", "startHereContent.ts"), "utf8");
    expect(phone).toContain(`START_HERE_LABEL = '${START_HERE_LABEL}'`);
    expect(phone).toContain(`START_HERE_INTRO = '${START_HERE_INTRO}'`);
    const content = startHereContent("anesthesia");
    for (const step of content.steps) {
      expect(`${step.key}: ${phone.includes(`key: '${step.key}'`)}`).toBe(`${step.key}: true`);
      const said = phone.includes(`text: '${step.text}'`) || phone.includes(`text: "${step.text}"`);
      expect(`${step.text}: ${said}`).toBe(`${step.text}: true`);
    }
    expect(phone).toContain(`label: '${content.guide.label}'`);
    expect(phone).toContain("/clinicians/anesthesia/");
    expect(content.guide.url).toBe("https://docs.firstline.care/clinicians/anesthesia/");
  });

  test("no step says what to do for a patient: no dose, no number to act on", () => {
    for (const kind of START_HERE_KINDS) {
      const content = startHereContent(kind);
      for (const step of content.steps) {
        const where = typeof step.where === "object" ? `${step.where.plain} ${step.where.admin}` : (step.where ?? "");
        // The one number allowed is the 24 hours of a look at a chart.
        expect(`${step.key}: ${where.replace(/24 hours|24-hour/g, "").match(/\d|mg|ml\b/i)?.[0] ?? "none"}`).toBe(`${step.key}: none`);
      }
    }
  });
});

// ─── Which steps an account gets ────────────────────────────────────────────────────────────

describe("which steps an account gets", () => {
  test("the fields and their names are the built-in ones", () => {
    const builtin = BUILTIN_SPECIALTY_FIELDS.filter((field) => field.specialties.length > 0);
    expect(Object.keys(FIELD_SPECIALTIES)).toEqual(builtin.map((field) => field.key));
    for (const field of builtin) {
      expect([...FIELD_SPECIALTIES[field.key as keyof typeof FIELD_SPECIALTIES]]).toEqual(field.specialties.map((specialty) => specialty.name));
    }
    expect([...FIELD_SPECIALTIES.orthopedics]).toEqual([...DoctorSpecialties]);
  });

  test("the field of an account: the first specialty that belongs to one decides", () => {
    expect(fieldOfSpecialties(["Spine"])).toBe("orthopedics");
    expect(fieldOfSpecialties([" anesthesia "])).toBe("anesthesia");
    expect(fieldOfSpecialties(["Mental health", "Spine"])).toBe("mental_health");
    expect(fieldOfSpecialties(["Spine", "Anesthesia"])).toBe("orthopedics");
    expect(fieldOfSpecialties(["A name of no field", "Anesthesia"])).toBe("anesthesia");
    for (const none of [[], null, undefined, ["A name of no field"], [5, null] as never]) expect(fieldOfSpecialties(none)).toBeNull();
  });

  test("triage, and a clinician of any orthopedic specialty or of none", () => {
    for (const server of [ORG, ORG_ANESTHESIA_ON, DEMO_TODAY, DEMO_LATER]) {
      expect(startHereKind(TRIAGE_VIEWER, server)).toBe("triage");
      // Triage with a specialty left over: the type decides.
      expect(startHereKind(viewer({ accountType: TRIAGE, specialties: ["Anesthesia"] }), server)).toBe("triage");
      for (const name of DoctorSpecialties) expect(startHereKind(viewer({ specialties: [name] }), server)).toBe("clinician");
      expect(startHereKind(viewer({ specialties: [] }), server)).toBe("clinician");
      expect(startHereKind(viewer({ specialties: null }), server)).toBe("clinician");
    }
  });

  test("an account type this app does not know, and nobody: no Start here", () => {
    for (const accountType of ["A type this version does not know", "", null, undefined]) {
      expect(startHereKind(viewer({ accountType }), ORG)).toBeNull();
      expect(shownStartHere(viewer({ accountType, isAdmin: true }), DEMO_TODAY, PATIENTS)).toBeNull();
      expect(hasStartHere(accountType)).toBe(false);
    }
    expect(startHereKind(null, ORG)).toBeNull();
    expect(shownStartHere(null, ORG, null)).toBeNull();
    expect(hasStartHere(CLINICIAN)).toBe(true);
    expect(hasStartHere(TRIAGE)).toBe(true);
  });

  test("a made-up account of the anesthesia field: its own steps on an organization's server, only while the record is on", () => {
    expect(startHereKind(ANESTHESIA_VIEWER, ORG_ANESTHESIA_ON)).toBe("anesthesia");
    expect(startHereKind(ANESTHESIA_VIEWER, ORG)).toBe("clinician");
    const shown = shownStartHere(ANESTHESIA_VIEWER, ORG_ANESTHESIA_ON, null)!;
    expect(shown.title).toBe("Anesthesia record");
    expect(shown.beta).toBe(ANESTHESIA_BETA_NOTE);
    expect(shown.steps).toHaveLength(5);
    expect(shown.guide).toEqual({ label: "Guide: Anesthesia record", url: "https://docs.firstline.care/clinicians/anesthesia/" });
  });

  test("the demo's anesthesia steps name seeded cases: not shown until the demo lists that kind", () => {
    // What decides: the demo's own list of kinds (`demo.entry.kinds`), which a kind joins
    // together with its seeded account and patients. The anesthesia clinician has joined.
    expect(DEMO_BEFORE.demoRoles).not.toContain("anesthesia");
    expect(DEMO_TODAY.demoRoles).toContain("anesthesia");
    expect(startHereKind(ANESTHESIA_VIEWER, DEMO_BEFORE)).toBe("clinician");
    expect(startHereKind(ANESTHESIA_VIEWER, DEMO_TODAY)).toBe("anesthesia_demo");
    expect(startHereKind(ANESTHESIA_VIEWER, DEMO_LATER)).toBe("anesthesia_demo");
    // The organization's steps are never shown on a demo, and the demo's never on an organization's server.
    for (const server of [DEMO_BEFORE, DEMO_TODAY, DEMO_LATER]) expect(startHereKind(ANESTHESIA_VIEWER, server)).not.toBe("anesthesia");
    for (const server of [ORG, ORG_ANESTHESIA_ON]) expect(startHereKind(ANESTHESIA_VIEWER, server)).not.toBe("anesthesia_demo");
    const shown = shownStartHere(ANESTHESIA_VIEWER, DEMO_LATER, PATIENTS)!;
    expect(shown.steps.map((step) => step.text)[0]).toBe("Open the signed sample case and read the page.");
  });

  test("a made-up account of the mental-health field: its steps on a demo that lists that kind, a clinician's anywhere else", () => {
    expect(DEMO_TODAY.demoRoles).not.toContain("mental");
    expect(startHereKind(MENTAL_VIEWER, DEMO_LATER)).toBe("mental");
    for (const server of [DEMO_TODAY, ORG, ORG_ANESTHESIA_ON]) expect(startHereKind(MENTAL_VIEWER, server)).toBe("clinician");
    const shown = shownStartHere(MENTAL_VIEWER, DEMO_LATER, PATIENTS)!;
    expect(shown.title).toBe("Mental health");
    expect(shown.beta).toBe("Beta: no practitioner of this field has reviewed it yet.");
    expect(shown.note).toBe("Firstline has no mental-health forms yet. This shows what exists today. Statuses are still the surgical ones.");
    // Its made-up patient is the one of its specialty.
    expect(shown.steps[0].link).toEqual({ href: `/patient/${id(5)}`, label: "Open the chart" });
    // No page for this guide on docs.firstline.care yet: no link is drawn.
    expect(shown.guide).toBeNull();
  });

  test("a demo visitor's account made as a kind without names reads by that kind, as Welcome back does", () => {
    const madeAs = (role: string, specialties: string[] = []) => viewer({ specialties, email: `${role}-0123456789ab@visitor.demo.firstline.local` });
    expect(startHereKind(madeAs("anesthesia"), DEMO_LATER)).toBe("anesthesia_demo");
    expect(startHereKind(madeAs("mental"), DEMO_LATER)).toBe("mental");
    // A specialty it holds decides first.
    expect(startHereKind(madeAs("anesthesia", ["Spine"]), DEMO_LATER)).toBe("clinician");
    // Not on a demo that does not list the kind, and never by an address on an organization's server.
    expect(startHereKind(madeAs("anesthesia"), DEMO_BEFORE)).toBe("clinician");
    expect(startHereKind(madeAs("anesthesia"), DEMO_TODAY)).toBe("anesthesia_demo");
    expect(startHereKind(madeAs("anesthesia"), ORG_ANESTHESIA_ON)).toBe("clinician");
    expect(startHereKind(madeAs("doctor"), DEMO_LATER)).toBe("clinician");
  });

  test("on a server as it is today only the demo's anesthesia clinician gets anesthesia steps, and nobody mental-health ones", () => {
    // The demo: every account its entry can make. The anesthesia kind's copy holds Anesthesia,
    // its seeded account's specialty (lib/demo/seed.ts), and reads by that kind without it too.
    for (const kind of demoEntryInfo().kinds) {
      for (const specialty of kind.specialties ?? [null]) {
        for (const isAdmin of [true, false]) {
          for (const held of kind.role === "anesthesia" ? [["Anesthesia"], []] : [specialty ? [specialty] : []]) {
            const account = viewer({
              accountType: kind.label === "Triage" ? TRIAGE : CLINICIAN,
              specialties: held,
              isAdmin,
              email: `${kind.role}-0123456789ab@visitor.demo.firstline.local`,
            });
            const expected = kind.role === "anesthesia" ? ["anesthesia_demo"] : ["triage", "clinician"];
            expect(expected).toContain(startHereKind(account, DEMO_TODAY)!);
          }
        }
      }
    }
    // An organization's server: a person can hold only a specialty of a field in use
    // (lib/specialties/assign.ts), and the two fields are not in use. Only a demo visitor's own
    // answer narrows the fields (setupOfPerson, null off a demo); with no narrowing a person's
    // offer is the field's own switch.
    expect(BUILTIN_SPECIALTY_FIELDS.filter((field) => field.inUse).map((field) => field.key)).toEqual(["orthopedics"]);
    const assign = readFileSync(join(WEB, "lib", "specialties", "assign.ts"), "utf8");
    expect(assign).toContain('? sql`(s.retired_at IS NULL AND ${inUse})`');
    expect(assign).toContain(": sql`f.in_use`;");
    expect(assign).toContain("options.ownSetup && userId ? narrowedFieldKeys(await setupOfPerson(userId)) : null");
    const visitorSetup = readFileSync(join(WEB, "lib", "demo", "visitorSetup.ts"), "utf8");
    expect(visitorSetup).toContain("if (!userId || !(await isDemo())) return null;");
  });

  test("admin rights add one step and one guide to any kind, and change no kind", () => {
    for (const [account, server] of [
      [TRIAGE_VIEWER, DEMO_TODAY],
      [viewer(), DEMO_TODAY],
      [viewer(), ORG],
      [ANESTHESIA_VIEWER, ORG_ANESTHESIA_ON],
      [ANESTHESIA_VIEWER, DEMO_LATER],
      [MENTAL_VIEWER, DEMO_LATER],
    ] as const) {
      const plain = shownStartHere(account, server, PATIENTS)!;
      const admin = shownStartHere({ ...account, isAdmin: true }, server, PATIENTS)!;
      expect(plain.admin).toBeNull();
      expect(admin.kind).toBe(plain.kind);
      expect(admin.steps.map((step) => step.text)).toEqual(plain.steps.map((step) => step.text));
      expect(admin.admin!.step.text).toBe("Open the Admin dashboard and look at the list of users.");
      expect(admin.admin!.step.link).toEqual({ href: "/admin", label: "Open the Admin Dashboard" });
      expect(admin.admin!.guide).toEqual({ label: "Guide: Admin", url: "https://docs.firstline.care/admin/" });
    }
  });
});

// ─── Where the steps lead ───────────────────────────────────────────────────────────────────

describe("every link leads somewhere that exists and that this account may open", () => {
  test("the pages are pages of the app", () => {
    const page = (...parts: string[]) => ["page.tsx", "page.jsx"].some((file) => existsSync(join(WEB, "app", ...parts, file)));
    expect(page(DASHBOARD_PATH.slice(1))).toBe(true);
    expect(page(CREATE_PATIENT_PATH.slice(1))).toBe(true);
    expect(page(ADMIN_PATH.slice(1))).toBe(true);
    expect(page("patient", "[id]")).toBe(true);
    expect(page("my-profile")).toBe(true);
    expect(START_HERE_PROFILE_PATH).toBe(`/my-profile#${START_HERE_ANCHOR}`);
    // Every page a step can link is one of these.
    const hrefs = new Set<string>();
    for (const kind of START_HERE_KINDS) {
      for (const step of [...startHereContent(kind).steps, ADMIN_STEP]) {
        if (step.link?.type === "page") hrefs.add(step.link.href);
        if (step.link?.type === "chart" && step.link.elsewhere) hrefs.add(step.link.elsewhere.href);
      }
    }
    expect([...hrefs].sort()).toEqual([ADMIN_PATH, CREATE_PATIENT_PATH, DASHBOARD_PATH].sort());
  });

  test("the Admin Dashboard is linked only for an account with admin rights", () => {
    for (const kind of START_HERE_KINDS) {
      for (const step of [...startHereContent(kind).steps, ADMIN_STEP]) {
        if (step.link?.type === "page" && step.link.href === ADMIN_PATH) expect(step.link.adminOnly).toBe(true);
      }
    }
    for (const [account, server] of [
      [TRIAGE_VIEWER, DEMO_TODAY],
      [viewer(), DEMO_TODAY],
      [viewer(), ORG],
      [ANESTHESIA_VIEWER, ORG_ANESTHESIA_ON],
      [ANESTHESIA_VIEWER, DEMO_LATER],
    ] as const) {
      expect(links(shownStartHere(account, server, PATIENTS))).not.toContain(ADMIN_PATH);
      expect(links(shownStartHere({ ...account, isAdmin: true }, server, PATIENTS))).toContain(ADMIN_PATH);
    }
  });

  test("triage on a demo: the Patient Dashboard, and Create Patient for a made-up patient", () => {
    for (const isAdmin of [false, true]) {
      const shown = shownStartHere({ ...TRIAGE_VIEWER, isAdmin }, DEMO_TODAY, PATIENTS)!;
      expect(shown.steps.map((step) => [step.text, step.link?.href ?? null])).toEqual([
        ["Open the Patient Dashboard and find a patient who is Not Cleared.", "/patient-dashboard"],
        ["Give a patient a specialty and a priority.", null],
        ["Register a new made-up patient.", "/create-patient"],
      ]);
      expect(shown.waiting).toBe(false);
      expect(shown.guide).toEqual({ label: "Guide: Triage", url: "https://docs.firstline.care/clinicians/triage/" });
    }
    // Triage needs no patient picked: the list is not read for it.
    expect(needsPatients(TRIAGE_VIEWER, DEMO_TODAY)).toBe(false);
  });

  test("triage on an organization's server: nothing about a made-up patient", () => {
    const shown = shownStartHere(TRIAGE_VIEWER, ORG, null)!;
    expect(shown.steps.map((step) => step.text)).toEqual([
      "Open the Patient Dashboard and find a patient who is Not Cleared.",
      "Give a patient a specialty and a priority.",
    ]);
    expect(JSON.stringify(shown)).not.toMatch(/made-up/);
  });

  test("triage where patients follow the telehealth set: New, and the priority before the specialty", () => {
    const shown = shownStartHere(TRIAGE_VIEWER, { ...ORG, statusSet: statusSetFor(false) }, null)!;
    expect(shown.steps.map((step) => step.text)).toEqual([
      "Open the Patient Dashboard and find a patient who is New.",
      "Give a patient a specialty and a priority.",
    ]);
    expect(shown.steps.map((step) => step.where)).toEqual([
      'A new patient has the status "New".',
      "On the patient's row of the Patient Dashboard: Priority first, then Specialty. The status then moves to In care.",
    ]);
    expect(JSON.stringify(shown)).not.toMatch(/Pre-Op|Cleared|Status and Priority/);
    expect(shown.steps[0].link).toEqual({ href: "/patient-dashboard", label: "Open the Patient Dashboard" });
    // The surgical set says what it always said.
    const surgical = shownStartHere(TRIAGE_VIEWER, { ...ORG, statusSet: statusSetFor(true) }, null)!;
    expect(surgical).toEqual(shownStartHere(TRIAGE_VIEWER, ORG, null)!);
    expect(surgical.steps[0].where).toBe('A new patient has the status "Pre-Op / Not Cleared".');
  });

  test("a clinician of Medicine or Psychotherapy gets the clinician row", () => {
    expect(fieldOfSpecialties(["Family medicine"])).toBe("medicine");
    expect(fieldOfSpecialties(["Psychotherapy"])).toBe("mental_health");
    expect(shownStartHere(viewer({ specialties: ["Family medicine"] }), ORG, null)!.kind).toBe("clinician");
    expect(shownStartHere(viewer({ specialties: ["Psychotherapy"] }), ORG, null)!.kind).toBe("clinician");
  });

  test("a clinician on a demo, without admin rights: a chart of their specialty, and one outside it that asks first", () => {
    const me = viewer();
    const shown = shownStartHere(me, DEMO_TODAY, PATIENTS)!;
    expect(shown.steps.map((step) => step.link)).toEqual([
      { href: `/patient/${id(4)}`, label: "Open a chart in your specialty" },
      { href: `/patient/${id(4)}`, label: "Open the same chart" },
      { href: `/patient/${id(1)}`, label: "Open a chart outside your specialty" },
    ]);
    expect(shown.steps[2].where).toBe("The chart asks before it opens. Joining and looking are both recorded.");
    // By the app's own chart rule: the first opens, the other asks (join, or a 24-hour look).
    const rule = (patient: StartHerePatient) =>
      evaluateChartAccess({ accountType: me.accountType, isAdmin: false, userId: me.userId, userEmail: me.email, doctorSpecialties: [...me.specialties!], patient: patient as never });
    expect(rule(pickPatient("in_specialty", me, PATIENTS)!)).toMatchObject({ allowed: true, reason: "allowed-specialty-match" });
    expect(rule(pickPatient("outside_specialty", me, PATIENTS)!)).toMatchObject({ allowed: false, reason: "specialty-mismatch" });
    // A patient whose care team they are on is not "outside": that chart would open at once.
    const foot = viewer({ specialties: ["Spine"] });
    expect(pickPatient("outside_specialty", foot, PATIENTS.slice(1))?.id).toBe(id(3));
    expect(pickPatient("outside_specialty", { ...foot, userId: null, email: "x@example.test" }, [{ id: id(9), specialties: [], careTeam: [{ email: "X@example.test" }] }])).toBeNull();
  });

  test("a clinician on a demo, with admin rights: the same charts, and the step says they open at once", () => {
    const me = viewer({ isAdmin: true });
    const shown = shownStartHere(me, DEMO_TODAY, PATIENTS)!;
    expect(links(shown)).toEqual([`/patient/${id(4)}`, `/patient/${id(4)}`, `/patient/${id(1)}`, "/admin"]);
    expect(shown.steps[2].where).toBe("With admin rights every chart opens at once.");
    expect(evaluateChartAccess({ accountType: me.accountType, isAdmin: true, patient: PATIENTS[0] as never })).toMatchObject({ allowed: true });
  });

  test("no such patient: the step says so, and links nothing", () => {
    const shown = shownStartHere(viewer({ specialties: ["Orthopedic Oncology"] }), DEMO_TODAY, PATIENTS)!;
    expect(shown.steps[0]).toMatchObject({ link: null, missing: "No patient is in your specialty right now." });
    expect(shown.steps[1]).toMatchObject({ link: null, missing: "No patient is in your specialty right now." });
    expect(shown.steps[2].link?.href).toBe(`/patient/${id(1)}`);
    const all = shownStartHere(viewer(), DEMO_TODAY, [PATIENTS[3]])!;
    expect(all.steps[2]).toMatchObject({ link: null, missing: "Every patient here is in your specialty or on your care team." });
    // No specialty at all: nothing is "theirs".
    expect(shownStartHere(viewer({ specialties: [] }), DEMO_TODAY, PATIENTS)!.steps[0].link).toBeNull();
    // An empty list, or one that could not be read.
    expect(links(shownStartHere(viewer(), DEMO_TODAY, []))).toEqual([null, null, null]);
  });

  test("while the list is read: no patient link yet, and it says so", () => {
    const shown = shownStartHere(viewer(), DEMO_TODAY, null)!;
    expect(shown.waiting).toBe(true);
    expect(links(shown)).toEqual([null, null, null]);
    expect(shown.steps.every((step) => step.missing === null)).toBe(true);
    expect(needsPatients(viewer(), DEMO_TODAY)).toBe(true);
    expect(needsPatients(viewer(), ORG)).toBe(false);
    expect(needsPatients(null, DEMO_TODAY)).toBe(false);
  });

  test("an organization's server never points at a patient, whatever list it is given", () => {
    for (const [account, server] of [
      [viewer(), ORG],
      [viewer({ isAdmin: true }), ORG],
      [TRIAGE_VIEWER, ORG],
      [ANESTHESIA_VIEWER, ORG_ANESTHESIA_ON],
      [MENTAL_VIEWER, ORG],
    ] as const) {
      const shown = shownStartHere(account, server, PATIENTS)!;
      expect(shown.waiting).toBe(false);
      for (const href of links(shown)) expect(href ?? "").not.toContain("/patient/");
      expect(shown.steps.every((step) => step.missing === null)).toBe(true);
    }
    // A clinician there is sent to the list, once.
    expect(links(shownStartHere(viewer(), ORG, PATIENTS))).toEqual(["/patient-dashboard", null, null]);
  });

  test("only a patient's id makes a chart's address", () => {
    expect(chartPath(id(7))).toBe(`/patient/${id(7)}`);
    for (const not of ["", "7", "../admin", `${id(7)}/../../admin`, `${id(7)}?x=1`, "javascript:alert(1)", null, undefined, 7, {}]) {
      expect(chartPath(not)).toBeNull();
    }
    const odd = [{ id: "../admin", specialties: ["Spine"] }, { id: `${id(8)}#x`, specialties: ["Spine"] }, null as never, { id: id(9), specialties: "Spine" as never }];
    expect(pickPatient("in_specialty", viewer(), odd)).toBeNull();
    expect(pickPatient("outside_specialty", viewer(), odd)?.id).toBe(id(9));
  });
});

// ─── The guides ─────────────────────────────────────────────────────────────────────────────

describe("the guides are pages the docs have today", () => {
  const DOCS = join(REPO, "apps", "docs", "content", "docs");
  const hasPage = (url: string) => {
    const path = url.replace("https://docs.firstline.care/", "").replace(/\/$/, "");
    return existsSync(join(DOCS, `${path}.mdx`)) || existsSync(join(DOCS, path, "index.mdx"));
  };

  test("every guide's address is a page under the docs' content, or there is no link", () => {
    const guides = [...START_HERE_KINDS.map((kind) => startHereContent(kind).guide), ADMIN_GUIDE];
    expect(guides.map((guide) => guide.url)).toEqual([
      "https://docs.firstline.care/clinicians/triage/",
      "https://docs.firstline.care/clinicians/doctor/",
      "https://docs.firstline.care/clinicians/anesthesia/",
      "https://docs.firstline.care/clinicians/anesthesia/",
      null,
      "https://docs.firstline.care/admin/",
    ]);
    for (const guide of guides) {
      if (guide.url) expect(`${guide.url}: ${hasPage(guide.url)}`).toBe(`${guide.url}: true`);
    }
    // The check itself can fail.
    expect(hasPage("https://docs.firstline.care/clinicians/mental-health/")).toBe(false);
  });

  test("the demo's own addresses are the same pages", () => {
    for (const url of Object.values(DEMO_GUIDES)) expect(`${url}: ${hasPage(url as string)}`).toBe(`${url}: true`);
    expect(guideFor(startHereContent("triage").guide, DEMO_GUIDES)?.url).toBe(DEMO_GUIDES.triage);
    expect(guideFor(startHereContent("clinician").guide, DEMO_GUIDES)?.url).toBe(DEMO_GUIDES.doctor);
    expect(guideFor(ADMIN_GUIDE, DEMO_GUIDES)?.url).toBe(DEMO_GUIDES.admin);
  });

  test("an address from the server that is not on docs.firstline.care is not used", () => {
    const guide = startHereContent("triage").guide;
    for (const from of ["https://example.test/x", "javascript:alert(1)", "//docs.firstline.care/x", "https://docs.firstline.care.example.test/", 5, null, ""]) {
      expect(guideFor(guide, { triage: from })?.url).toBe(guide.url!);
    }
    expect(guideFor(guide, { triage: "https://docs.firstline.care/clinicians/getting-started/" })?.url).toBe(
      "https://docs.firstline.care/clinicians/getting-started/",
    );
    expect(guideFor(guide, null)?.url).toBe(guide.url!);
    expect(guideFor(startHereContent("mental").guide, DEMO_GUIDES)).toBeNull();
  });
});

// ─── The card ───────────────────────────────────────────────────────────────────────────────

describe("the card after entering the demo", () => {
  const fakeStorage = (start: Record<string, string> = {}) => {
    const kept = { ...start };
    return {
      kept,
      getItem: (key: string) => (key in kept ? kept[key] : null),
      setItem: (key: string, value: string) => {
        kept[key] = value;
      },
      removeItem: (key: string) => {
        delete kept[key];
      },
    };
  };
  const refuses = {
    getItem: () => {
      throw new Error("refused");
    },
    setItem: () => {
      throw new Error("refused");
    },
    removeItem: () => {
      throw new Error("refused");
    },
  };

  test("only when the visitor asked for it at the entry", () => {
    const storage = fakeStorage();
    expect(showsCard(true, VISITOR, storage)).toBe(false);
    rememberCardAnswer(storage, true);
    expect(storage.kept).toEqual({ [START_HERE_CARD_KEY]: "show" });
    expect(showsCard(true, VISITOR, storage)).toBe(true);
    // The next entry said no: no card, and nothing is kept.
    rememberCardAnswer(storage, false);
    expect(storage.kept).toEqual({});
    expect(showsCard(true, VISITOR, storage)).toBe(false);
  });

  test("a closed card stays closed, until an entry asks for it again", () => {
    const storage = fakeStorage();
    rememberCardAnswer(storage, true);
    rememberCardClosed(storage);
    expect(storage.kept).toEqual({ [START_HERE_CARD_KEY]: "closed" });
    expect(showsCard(true, VISITOR, storage)).toBe(false);
    rememberCardAnswer(storage, true);
    expect(showsCard(true, VISITOR, storage)).toBe(true);
  });

  test("never on an organization's server, and never for a seeded account or a real one", () => {
    const asked = fakeStorage({ [START_HERE_CARD_KEY]: "show" });
    expect(showsCard(false, VISITOR, asked)).toBe(false);
    for (const email of ["sara@demo.firstline.local", "amira@demo.firstline.local", "reviewer@example.test", "", null, undefined]) {
      expect(showsCard(true, email, asked)).toBe(false);
    }
  });

  test("what the browser keeps is one word: no id, no account; and a browser that refuses is no error", () => {
    expect(START_HERE_CARD_KEY).toBe("fl_demo_start_here");
    for (const junk of ["", "true", "1", "SHOW", '{"show":true}']) expect(showsCard(true, VISITOR, fakeStorage({ [START_HERE_CARD_KEY]: junk }))).toBe(false);
    expect(showsCard(true, VISITOR, refuses)).toBe(false);
    expect(showsCard(true, VISITOR, null)).toBe(false);
    rememberCardAnswer(refuses, true);
    rememberCardAnswer(refuses, false);
    rememberCardClosed(refuses);
    rememberCardAnswer(null, true);
    rememberCardClosed(undefined);
  });

  test("the words around the steps", () => {
    expect(START_HERE_LABEL).toBe("Start here");
    expect(START_HERE_TEXT.alsoInProfile).toBe("This list is also in Profile, under Start here.");
    expect(START_HERE_TEXT.close).toBe("Close Start here");
  });
});
