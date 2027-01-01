// apps/web/components/start-here/StartHereView.test.ts
//
// "Start here" as it is drawn, without a browser (what it says and where it leads is held in
// startHere.test.ts):
// - the card draws nothing on an organization's server, for a seeded account, or before the
//   browser said the visitor asked for it;
// - Profile has it for every account that has steps, closed until it is opened;
// - the steps are a numbered list, every link has words of its own, and the close button and
//   the Show button have names a screen reader says.

import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SessionProvider } from "next-auth/react";
import { DEMO_NOTICE } from "@firstline/shared/demo";
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import type { PublicOrgProfile } from "@firstline/shared/org";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";
import { DEFAULT_ORG_PROFILE, OrgProvider } from "@/components/org/OrgProvider";
import { DEMO_GUIDES, DEMO_ROLES, demoEntryInfo } from "@/lib/demo/info";
import { StartHereCard } from "./StartHereCard";
import { StartHereProfile } from "./StartHereProfile";
import { StartHereView } from "./StartHereView";
import { shownStartHere, type StartHereViewer } from "./startHere";

const ORG: PublicOrgProfile = { ...DEFAULT_ORG_PROFILE, demo: null };
const DEMO: PublicOrgProfile = {
  ...DEFAULT_ORG_PROFILE,
  demo: { roles: [...DEMO_ROLES], notice: DEMO_NOTICE, entry: demoEntryInfo() },
};
const VISITOR = "doctor-0123456789ab@visitor.demo.firstline.local";

/** A made-up id in the shape of a patient's or a person's (built from parts: no long literal). */
const id = (n: number) => ["00000000", "0000", "4000", "8000", String(n).padStart(12, "0")].join("-");
const ME = id(111);

const account = (over: Record<string, unknown> = {}) => ({
  id: ME,
  email: VISITOR,
  accountType: CLINICIAN,
  isAdmin: false,
  doctorSpecialty: ["Spine"],
  ...over,
});

function page(profile: PublicOrgProfile, user: Record<string, unknown> | null, what: React.ReactElement): string {
  return renderToStaticMarkup(
    React.createElement(
      OrgProvider,
      { profile },
      React.createElement(SessionProvider, { session: user ? ({ user, expires: "2099-01-01T00:00:00.000Z" } as never) : null }, what),
    ),
  );
}

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const anchors = (html: string) => [...html.matchAll(/<a\b([^>]*)>(.*?)<\/a>/g)].map((m) => `${/href="([^"]+)"/.exec(m[1])?.[1]} | ${text(m[2])}`);

const PATIENT_MINE = id(4);
const PATIENT_OTHER = id(1);
const PATIENTS = [
  { id: PATIENT_OTHER, specialties: [] },
  { id: PATIENT_MINE, specialties: ["Spine"] },
];
const DEMO_SERVER = { demoRoles: demoEntryInfo().kinds.map((kind) => kind.role as string), anesthesiaOn: true, demoGuides: DEMO_GUIDES };
const viewer = (over: Partial<StartHereViewer> = {}): StartHereViewer => ({
  accountType: CLINICIAN,
  specialties: ["Spine"],
  isAdmin: false,
  userId: ME,
  email: VISITOR,
  ...over,
});
const view = (shown: ReturnType<typeof shownStartHere>, currentPath: string | null = null) =>
  renderToStaticMarkup(React.createElement(StartHereView, { shown: shown!, currentPath }));

describe("the steps as they are drawn", () => {
  test("a clinician without admin rights on a demo: three numbered steps, each link with its own words, the guide last", () => {
    const html = view(shownStartHere(viewer(), DEMO_SERVER, PATIENTS));
    expect(text(html)).toBe(
      "Where things are in this app. Reading this page charts nothing. Clinician " +
        "Open a patient in your specialty. The Patient Dashboard lists every patient. Specialty is under Clinical Filters. Open a chart in your specialty " +
        "Write a note. In the chart: Notes. Open the same chart " +
        "Open a chart outside your specialty: join the care team, or look for 24 hours with a reason (without admin rights). " +
        "The chart asks before it opens. Joining and looking are both recorded. Open a chart outside your specialty " +
        "Guide: Clinicians Opens docs.firstline.care in a new tab.",
    );
    expect(html).toMatch(/<ol class="[^"]*list-decimal/);
    expect(html.match(/<li /g)).toHaveLength(3);
    expect(anchors(html)).toEqual([
      `/patient/${PATIENT_MINE} | Open a chart in your specialty`,
      `/patient/${PATIENT_MINE} | Open the same chart`,
      `/patient/${PATIENT_OTHER} | Open a chart outside your specialty`,
      "https://docs.firstline.care/clinicians/doctor/ | Guide: Clinicians",
    ]);
    // The guide leaves the app: a new tab, and the page it leaves is not handed over.
    expect(html).toMatch(/<a href="https:\/\/docs\.firstline\.care\/clinicians\/doctor\/" target="_blank" rel="noopener noreferrer"/);
    expect(html).not.toContain("data-start-here-admin");
  });

  test("with admin rights: the same steps, then the one that admin rights add, under its own heading", () => {
    const html = view(shownStartHere(viewer({ isAdmin: true }), DEMO_SERVER, PATIENTS));
    expect(text(html)).toContain(
      "With admin rights every chart opens at once. Open a chart outside your specialty Guide: Clinicians Opens docs.firstline.care in a new tab. " +
        "With admin rights Open the Admin dashboard and look at the list of users. The list is under Existing Clinicians & Triage. " +
        "Open the Admin Dashboard Guide: Admin Opens docs.firstline.care in a new tab.",
    );
    expect(anchors(html).slice(-2)).toEqual(["/admin | Open the Admin Dashboard", "https://docs.firstline.care/admin/ | Guide: Admin"]);
  });

  test("triage: the page it is already on is not linked again", () => {
    const shown = shownStartHere(viewer({ accountType: TRIAGE, specialties: [] }), DEMO_SERVER, null);
    expect(anchors(view(shown, "/my-profile"))).toEqual([
      "/patient-dashboard | Open the Patient Dashboard",
      "/create-patient | Open Create Patient",
      "https://docs.firstline.care/clinicians/triage/ | Guide: Triage",
    ]);
    expect(anchors(view(shown, "/patient-dashboard"))).toEqual([
      "/create-patient | Open Create Patient",
      "https://docs.firstline.care/clinicians/triage/ | Guide: Triage",
    ]);
    expect(text(view(shown))).toContain('A new patient has the status "Pre-Op / Not Cleared".');
  });

  test("while the list is read, and when there is no such patient: said in words, where a link would be", () => {
    const waiting = view(shownStartHere(viewer(), DEMO_SERVER, null));
    expect(waiting).toMatch(/<p class="[^"]*" role="status" data-start-here-waiting="true">Finding a made-up patient for the steps…<\/p>/);
    expect(anchors(waiting)).toEqual(["https://docs.firstline.care/clinicians/doctor/ | Guide: Clinicians"]);
    const none = view(shownStartHere(viewer(), DEMO_SERVER, []));
    expect(text(none)).toContain("Open a patient in your specialty. The Patient Dashboard lists every patient. Specialty is under Clinical Filters. No patient is in your specialty right now.");
    expect(none).not.toContain("data-start-here-waiting");
  });

  test("a made-up account of the anesthesia field: the In review word and its sentence, five steps, the plan's line about the manual", () => {
    const anesthesia = viewer({ specialties: ["Anesthesia"], email: "made-up@example.test" });
    const html = view(shownStartHere(anesthesia, { demoRoles: null, anesthesiaOn: true }, null));
    expect(text(html)).toContain("Anesthesia record In review Built from research. Not yet reviewed by an anesthesiologist. Open a patient's chart and find the Anesthesia record bar.");
    expect(html.match(/<li /g)).toHaveLength(5);
    expect(text(html)).toContain("Emergency manual. The emergency manual is in the phone app: a patient's chart, the Info tab, Emergency manual. Guide: Anesthesia record");
    // No admin rights: the Admin Dashboard is named, not linked.
    expect(anchors(html)).toEqual([
      "/patient-dashboard | Open the Patient Dashboard",
      "https://docs.firstline.care/clinicians/anesthesia/ | Guide: Anesthesia record",
    ]);
  });

  test("a made-up account of the mental-health field on a demo that lists it: its sentence under the steps, and no guide yet", () => {
    const later = { ...DEMO_SERVER, demoRoles: [...DEMO_SERVER.demoRoles, "mental"] };
    const html = view(shownStartHere(viewer({ specialties: ["Mental health"] }), later, [{ id: PATIENT_MINE, specialties: ["Mental health"] }]));
    expect(text(html)).toBe(
      "Where things are in this app. Reading this page charts nothing. Mental health Beta Beta: no practitioner of this field has reviewed it yet. " +
        "Open the made-up patient. Open the chart Read the notes and the visit. Write a note. In the chart: Notes. Send the patient a message. " +
        "Firstline has no mental-health forms yet. This shows what exists today. Statuses are still the surgical ones.",
    );
    expect(anchors(html)).toEqual([`/patient/${PATIENT_MINE} | Open the chart`]);
  });
});

describe("the card on the first page", () => {
  const card = (profile: PublicOrgProfile, user: Record<string, unknown> | null, initialOpen = false) =>
    page(profile, user, React.createElement(StartHereCard, { initialOpen }));

  test("the page as the server sends it has no card: on a demo it appears only once the browser said it was asked for", () => {
    expect(card(DEMO, account())).toBe("");
    expect(card(DEMO, account({ isAdmin: true, accountType: TRIAGE }))).toBe("");
    expect(card(ORG, account())).toBe("");
    expect(card(DEFAULT_ORG_PROFILE, account())).toBe("");
  });

  test("an organization's server, a seeded account and nobody: no card, even asked to be open", () => {
    expect(card(ORG, account(), true)).toBe("");
    expect(card(ORG, account({ email: "reviewer@example.test", isAdmin: true }), true)).toBe("");
    expect(card({ ...ORG, betaFeatures: [ANESTHESIA_RECORD_FEATURE] }, account({ doctorSpecialty: ["Anesthesia"] }), true)).toBe("");
    for (const email of ["sara@demo.firstline.local", "amira@demo.firstline.local", "reviewer@example.test"]) {
      expect(card(DEMO, account({ email }), true)).toBe("");
    }
    expect(card(DEMO, null, true)).toBe("");
    expect(card(DEMO, account({ accountType: "A type this version does not know" }), true)).toBe("");
  });

  test("a visitor who asked: a titled region, a close button with a name, the steps, and where the list stays", () => {
    const html = card(DEMO, account({ accountType: TRIAGE, doctorSpecialty: [] }), true);
    const title = /<h2 id="([^"]+)"[^>]*>Start here<\/h2>/.exec(html)?.[1];
    expect(title).toBeTruthy();
    expect(html).toContain(`<section class="relative rounded-lg border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-5 " aria-labelledby="${title}" data-start-here-card="true">`);
    const close = /<button\b[^>]*data-start-here-close="true"[^>]*>/.exec(html)?.[0] ?? "";
    expect(close).toContain('type="button"');
    expect(close).toContain('aria-label="Close Start here"');
    expect(text(html)).toBe(
      "Start here Where things are in this app. Reading this page charts nothing. Triage " +
        'Open the Patient Dashboard and find a patient who is Not Cleared. A new patient has the status "Pre-Op / Not Cleared". ' +
        "Give a patient a specialty and a priority. On the patient's row of the Patient Dashboard: Status and Priority first, then Specialty. " +
        "Register a new made-up patient. Open Create Patient " +
        "Guide: Triage Opens docs.firstline.care in a new tab. " +
        "This list is also in Profile, under Start here.",
    );
    // The card is on the Patient Dashboard: the first step names it and does not link to it.
    expect(anchors(html)).toEqual([
      "/create-patient | Open Create Patient",
      "https://docs.firstline.care/clinicians/triage/ | Guide: Triage",
      "/my-profile#start-here | This list is also in Profile, under Start here.",
    ]);
    // The steps' headings sit under the card's own.
    expect(html).toMatch(/<h3 class="[^"]*">Triage<\/h3>/);
  });

  test("a clinician's card says it is still finding a patient until the list is there, and links none before", () => {
    const html = card(DEMO, account({ isAdmin: true }), true);
    expect(html).toContain("data-start-here-waiting");
    expect(anchors(html).filter((a) => a.startsWith("/patient/"))).toEqual([]);
    expect(anchors(html)).toContain("/admin | Open the Admin Dashboard");
  });
});

describe("Start here in Profile", () => {
  const section = (profile: PublicOrgProfile, user: Record<string, unknown> | null, initialOpen = false) =>
    page(profile, user, React.createElement(StartHereProfile, { initialOpen }));

  test("for everyone who has steps, on a demo and on an organization's server: closed, with a button that says what it opens", () => {
    for (const [profile, user] of [
      [DEMO, account()],
      [DEMO, account({ email: "sara@demo.firstline.local" })],
      [ORG, account({ email: "reviewer@example.test" })],
      [ORG, account({ email: "reviewer@example.test", accountType: TRIAGE, doctorSpecialty: [], isAdmin: true })],
      [DEFAULT_ORG_PROFILE, account({ email: "reviewer@example.test" })],
    ] as const) {
      const html = section(profile, user);
      expect(text(html)).toBe("Start here Where things are in this app, and a link to the guide. Show");
      expect(html).toMatch(/<section id="start-here"[^>]*data-start-here-profile="true">/);
      const title = /<h3 id="([^"]+)"[^>]*>Start here<\/h3>/.exec(html)?.[1];
      const button = /<button\b[^>]*data-start-here-toggle="true"[^>]*>/.exec(html)?.[0] ?? "";
      const own = /\sid="([^"]+)"/.exec(button)?.[1];
      expect(button).toContain('aria-expanded="false"');
      // "Show Start here": the button's own word, then the title.
      expect(button).toContain(`aria-labelledby="${own} ${title}"`);
      expect(button).toContain('type="button"');
      // Closed: no step is drawn, so nothing is shown uninvited.
      expect(html).not.toContain("data-start-here-step");
      expect(anchors(html)).toEqual([]);
    }
  });

  test("opened on an organization's server: the steps, and no patient pointed at", () => {
    const html = section(ORG, account({ email: "reviewer@example.test", isAdmin: true }), true);
    expect(/<button\b[^>]*data-start-here-toggle="true"[^>]*>/.exec(html)?.[0]).toContain('aria-expanded="true"');
    expect(text(html)).toContain("Hide");
    expect(html).not.toContain("data-start-here-waiting");
    expect(anchors(html)).toEqual([
      "/patient-dashboard | Open the Patient Dashboard",
      "https://docs.firstline.care/clinicians/doctor/ | Guide: Clinicians",
      "/admin | Open the Admin Dashboard",
      "https://docs.firstline.care/admin/ | Guide: Admin",
    ]);
    // The steps' headings sit under the section's own.
    expect(html).toMatch(/<h4 class="[^"]*">Clinician<\/h4>/);
    // Triage there: two steps, nothing about a made-up patient.
    const triage = section(ORG, account({ email: "reviewer@example.test", accountType: TRIAGE, doctorSpecialty: [] }), true);
    expect(triage.match(/<li /g)).toHaveLength(2);
    expect(text(triage)).not.toContain("made-up");
  });

  test("an organization with the anesthesia record on changes nothing for an account that is not of that field", () => {
    const on = { ...ORG, betaFeatures: [ANESTHESIA_RECORD_FEATURE] };
    expect(section(on, account({ email: "reviewer@example.test" }), true)).toBe(section(ORG, account({ email: "reviewer@example.test" }), true));
    // A made-up account of the field gets its steps there.
    expect(text(section(on, account({ email: "made-up@example.test", doctorSpecialty: ["Anesthesia"] }), true))).toContain("Anesthesia record In review");
    expect(text(section(ORG, account({ email: "made-up@example.test", doctorSpecialty: ["Anesthesia"] }), true))).not.toContain("Anesthesia record");
  });

  test("nobody signed in, and an account type without steps: nothing", () => {
    expect(section(DEMO, null)).toBe("");
    expect(section(ORG, account({ accountType: "A type this version does not know" }), true)).toBe("");
  });
});
