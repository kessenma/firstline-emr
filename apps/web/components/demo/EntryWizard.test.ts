// apps/web/components/demo/EntryWizard.test.ts
//
// The demo's entry as it is drawn, one screen at a time, without a browser
// (docs/features/specialties-and-demo-entry, "The demo entry"):
// - an organization's server draws nothing, and a demo from before `entry` its two buttons;
// - nothing is selected on any screen, and Next and Enter work only when the step is answered;
// - only what the server lists is drawn: Anesthesia and Mental health appear with a profile
//   that lists them and never before;
// - every choice is a radio button a screen reader names, with its explanation, and "Beta" is
//   a word; the fast path's "Show me where to start" is a tick box named by its own words;
// - the third question ("Start here" first?) carries the line that says who comes in, and Enter;
// - the box in Profile is drawn for a visitor's own account on a demo and for nobody else.
//
// What a click does (the sign-in, Back, the switch) is looked at in a browser; the rules a
// click follows are held in demoEntry.test.ts.

import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SessionProvider } from "next-auth/react";
import { DEMO_NOTICE, type DemoEntryInfo, type DemoVisitorAnswer } from "@firstline/shared/demo";
import type { PublicOrgProfile } from "@firstline/shared/org";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";
import { DEFAULT_ORG_PROFILE, OrgProvider } from "@/components/org/OrgProvider";
import { DEMO_ROLES, demoEntryInfo } from "@/lib/demo/info";
import { DemoAccountBox } from "./DemoAccountBox";
import { EnterDemoCard } from "./EnterDemoCard";
import { EntryWizard, type WizardInitial } from "./EntryWizard";
import { ACCOUNT_BOX_TEXT, NO_ANSWERS, SERVER_PROBLEM_SENTENCES, WIZARD_TEXT as T, type WizardAnswers } from "./demoEntry";

/** What this server offers today: Triage, and Clinician in orthopedics or anesthesia (Beta). */
const TODAY = demoEntryInfo();
/** A server with one clinician field (as this one was before the anesthesia clinician). */
const ORTHO_ONLY: DemoEntryInfo = { kinds: TODAY.kinds.filter((kind) => kind.role !== "anesthesia"), guides: TODAY.guides };
/** A server that has the two beta fields (the plan's example): today's, and mental health. */
const WITH_BETA: DemoEntryInfo = {
  kinds: [...TODAY.kinds, { role: "mental", label: "Clinician", field: "Mental health", beta: true }],
  guides: TODAY.guides,
};

const demoProfile = (entry?: DemoEntryInfo): PublicOrgProfile => ({
  ...DEFAULT_ORG_PROFILE,
  demo: { roles: [...DEMO_ROLES], notice: DEMO_NOTICE, ...(entry ? { entry } : {}) },
});

function wizard(initial: WizardInitial, entry: DemoEntryInfo = TODAY): string {
  return renderToStaticMarkup(
    React.createElement(EntryWizard, { demo: { roles: [...DEMO_ROLES], notice: DEMO_NOTICE, entry }, initial }),
  );
}

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const tags = (html: string, tag: string) => [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>`, "g"))].map((m) => m[0]);
const radios = (html: string) => tags(html, "input").filter((t) => t.includes('type="radio"'));
const checked = (html: string) => radios(html).filter((t) => /\schecked(=""|\s|>)/.test(t)).length;
/** Each button: its words, and whether it works. */
const buttons = (html: string) =>
  [...html.matchAll(/<button\b([^>]*)>(.*?)<\/button>/g)]
    .filter((m) => !m[1].includes("data-demo-info"))
    .map((m) => `${m[2].replace(/<[^>]+>/g, "").trim()}${/\sdisabled(=""|\s|$)/.test(m[1]) ? " (off)" : ""}`);
/** What a screen reader calls each radio button: its name, then its description. */
function spoken(html: string): string[] {
  const byId = (id: string | undefined) => (id ? text(new RegExp(`id="${id}"[^>]*>(.*?)</span>`).exec(html)?.[1] ?? "?") : "");
  return radios(html).map((radio) => {
    const name = byId(/aria-labelledby="([^"]+)"/.exec(radio)?.[1]);
    const note = byId(/aria-describedby="([^"]+)"/.exec(radio)?.[1]);
    return note ? `${name} | ${note}` : name;
  });
}

const rights = (adminRights: boolean): WizardAnswers => ({ ...NO_ANSWERS, adminRights });
const SPINE: WizardAnswers = { adminRights: true, label: "Clinician", role: "doctor", specialty: "Spine", startHere: null };
const SPINE_YES: WizardAnswers = { ...SPINE, startHere: true };
const boxes = (html: string) => tags(html, "input").filter((t) => t.includes('type="checkbox"'));
const KNOWN: Extract<DemoVisitorAnswer, { known: true }> = {
  known: true,
  label: "Clinician",
  field: "Orthopedics",
  specialty: "Spine",
  adminRights: true,
  lastUsed: "2026-12-22T09:00:00.000Z",
};

describe("which entry a server gets", () => {
  const card = (profile: PublicOrgProfile) =>
    renderToStaticMarkup(React.createElement(OrgProvider, { profile }, React.createElement(EnterDemoCard)));

  test("an organization's server: nothing, as before", () => {
    expect(card(DEFAULT_ORG_PROFILE)).toBe("");
    expect(card({ ...DEFAULT_ORG_PROFILE, demo: null })).toBe("");
  });

  test("a demo that says what its entry may ask: the wizard, which first asks the server about this browser", () => {
    const html = card(demoProfile(TODAY));
    expect(html).toContain('data-demo-wizard="checking"');
    expect(text(html)).toBe(`${T.startTitle} ${DEMO_NOTICE}`);
    // Nothing to choose and nothing to press until the answer is there.
    expect(tags(html, "input")).toEqual([]);
    expect(buttons(html)).toEqual([]);
  });

  test("a demo from before that: the two buttons it had", () => {
    for (const profile of [demoProfile(), demoProfile({ kinds: [], guides: {} })]) {
      const html = card(profile);
      expect(html).not.toContain("data-demo-wizard");
      expect(buttons(html)).toEqual(["Enter the demo", "Enter as a doctor"]);
    }
  });
});

describe("the first visit (S0)", () => {
  test("the title, the server's line, the plan's sentence, and two ways on", () => {
    const html = wizard({ screen: "start" });
    expect(text(html)).toBe(
      "Look around the demo Made-up patients. Yours alone, cleared after a day without use. " +
        "No account needed. You get a demo account of your own. Three short questions decide what you see. " +
        "Every kind you try shows the same made-up patients, as you left them. Start I know what I want",
    );
    expect(buttons(html)).toEqual(["Start", "I know what I want"]);
    expect(tags(html, "input")).toEqual([]);
  });

  test("choices this browser remembers are offered first, as one button; never when the server knows the browser", () => {
    const html = wizard({ screen: "start", remembered: SPINE });
    expect(buttons(html)).toEqual([
      "Same as last time: Clinician · Orthopedics · Spine · with admin rights",
      "Start",
      "I know what I want",
    ]);
    expect(buttons(wizard({ screen: "welcome", known: KNOWN, remembered: SPINE, now: new Date("2026-12-22T12:00:00Z") }))).toEqual([
      "Pick up where I left off",
      "Start fresh",
    ]);
  });

  test("an account that is gone: the server's one sentence above the questions", () => {
    const html = wizard({ screen: "start", note: "That demo account is gone. Choose again." });
    expect(html).toMatch(/<p role="status"[^>]*>That demo account is gone\. Choose again\.<\/p>/);
    expect(buttons(html)).toEqual(["Start", "I know what I want"]);
  });
});

describe("question 1, admin rights (S1)", () => {
  test("nothing is selected and Next does not work", () => {
    const html = wizard({ screen: "rights" });
    expect(text(html)).toContain("Question 1 of 3 Do you want admin rights?");
    expect(radios(html)).toHaveLength(2);
    expect(checked(html)).toBe(0);
    expect(buttons(html)).toEqual(["Back", "Next (off)"]);
    expect(text(html)).toContain("You can switch this later in Profile.");
  });

  test("answered either way, Next works", () => {
    for (const answer of [true, false]) {
      const html = wizard({ screen: "rights", answers: rights(answer) });
      expect(checked(html)).toBe(1);
      expect(buttons(html)).toEqual(["Back", "Next"]);
    }
  });

  test("a screen reader hears the question, and each choice with its explanation", () => {
    const html = wizard({ screen: "rights" });
    // The group of choices is named by the question.
    const heading = /<h2 id="([^"]+)"[^>]*>Do you want admin rights\?<\/h2>/.exec(html)?.[1];
    expect(heading).toBeTruthy();
    expect(html).toContain(`<fieldset class="flex flex-col gap-2" aria-labelledby="${heading}"`);
    expect(spoken(html)).toEqual([
      "With admin rights | You also get the admin dashboard and can open every chart.",
      "Without admin rights | You see what a staff member sees.",
    ]);
    // The (i) is a button with a name, and says that it opens something.
    expect(html).toMatch(/<button type="button"[^>]*aria-label="What an admin can do that others can&#x27;t"[^>]*aria-haspopup="dialog"/);
    // One group: the arrow keys move within it.
    expect(new Set(radios(html).map((r) => /name="([^"]+)"/.exec(r)?.[1])).size).toBe(1);
  });
});

describe("question 2, triage or clinician (S2)", () => {
  test("nothing is selected, no field or specialty is shown, and Next does not work", () => {
    const html = wizard({ screen: "kind", answers: rights(true) });
    expect(text(html)).toBe(
      "Question 2 of 3 Triage or clinician? " +
        "Triage Registers new patients and sorts them: status, priority and specialty. " +
        "Clinician Treats patients: notes, prescriptions and the anesthesia record. Back Next",
    );
    expect(checked(html)).toBe(0);
    expect(buttons(html)).toEqual(["Back", "Next (off)"]);
  });

  test("a visitor who answered Telehealth reads a clinician line without the anesthesia record", () => {
    const html = renderToStaticMarkup(
      React.createElement(EntryWizard, {
        demo: { roles: [...DEMO_ROLES], notice: DEMO_NOTICE, entry: TODAY, setups: ["surgical", "telehealth"] },
        initial: { screen: "kind", answers: { ...rights(true), setup: "telehealth" } },
      }),
    );
    expect(text(html)).toContain(`Clinician ${T.kindNotes.clinicianTelehealth}`);
    expect(text(html)).not.toContain("anesthesia");
    const surgical = renderToStaticMarkup(
      React.createElement(EntryWizard, {
        demo: { roles: [...DEMO_ROLES], notice: DEMO_NOTICE, entry: TODAY, setups: ["surgical", "telehealth"] },
        initial: { screen: "kind", answers: { ...rights(true), setup: "surgical" } },
      }),
    );
    expect(text(surgical)).toContain(`Clinician ${T.kindNotes.clinician}`);
  });

  test("triage is the whole answer", () => {
    const html = wizard({ screen: "kind", answers: { ...NO_ANSWERS, adminRights: false, label: "Triage", role: "triage" } });
    expect(radios(html)).toHaveLength(2);
    // Who comes in is said on the third question, with Enter: this one only goes on.
    expect(text(html)).not.toContain("You come in as");
    expect(buttons(html)).toEqual(["Back", "Next"]);
  });

  test("a clinician with one field: the field is said, not asked; a specialty is asked and none is picked", () => {
    const html = wizard({ screen: "kind", answers: { ...NO_ANSWERS, adminRights: true, label: "Clinician", role: "doctor" } }, ORTHO_ONLY);
    expect(html).toContain("data-demo-one-field");
    expect(text(html)).toContain("Field · Orthopedics Specialty Hand & Upper Extremity");
    expect(radios(html)).toHaveLength(2 + 8);
    expect(checked(html)).toBe(1);
    expect(spoken(html).slice(2)).toEqual(TODAY.kinds[1].specialties!);
    expect(buttons(html)).toEqual(["Back", "Next (off)"]);
    // With one picked the button works.
    const picked = wizard({ screen: "kind", answers: SPINE }, ORTHO_ONLY);
    expect(checked(picked)).toBe(2);
    expect(buttons(picked)).toEqual(["Back", "Next"]);
    // The first question lost its answer (a reload, then Forward): this one still goes on, and
    // the third does not let anyone in.
    expect(buttons(wizard({ screen: "kind", answers: { ...SPINE, adminRights: null } }))).toEqual(["Back", "Next"]);
    expect(buttons(wizard({ screen: "startHere", answers: { ...SPINE_YES, adminRights: null } }))).toEqual(["Back", "Enter the demo (off)"]);
  });

  test("today a clinician is asked the field: Orthopedics, or Anesthesia with Beta (no specialty)", () => {
    const asked = wizard({ screen: "kind", answers: { ...NO_ANSWERS, adminRights: true, label: "Clinician" } });
    expect(asked).not.toContain("data-demo-one-field");
    expect(spoken(asked).slice(2)).toEqual(["Orthopedics", "Anesthesia Beta"]);
    expect(text(asked)).toContain("Beta: no practitioner of this field has reviewed it yet.");
    const anesthesia: WizardAnswers = { ...NO_ANSWERS, adminRights: false, label: "Clinician", role: "anesthesia" };
    expect(wizard({ screen: "kind", answers: anesthesia })).not.toContain("data-demo-specialties");
    expect(buttons(wizard({ screen: "kind", answers: anesthesia }))).toEqual(["Back", "Next"]);
    expect(text(wizard({ screen: "startHere", answers: anesthesia }))).toContain("You come in as: Clinician · Anesthesia · without admin rights .");
    // After Telehealth: no anesthesia (it needs surgery); the one field left is said, not asked.
    const tele = wizard({ screen: "kind", answers: { ...NO_ANSWERS, adminRights: false, label: "Clinician", role: "doctor", setup: "telehealth" } });
    expect(tele).toContain("data-demo-one-field");
    expect(text(tele)).toContain("Field · Medicine");
    expect(text(tele)).not.toContain("Anesthesia");
    const fastTele = wizard({ screen: "fast", answers: { ...NO_ANSWERS, label: "Clinician", setup: "telehealth" } });
    expect(text(fastTele)).not.toContain("Anesthesia");
  });

  test("no field the server does not list is drawn, on any screen", () => {
    const screens: WizardInitial[] = [
      { screen: "checking" },
      { screen: "start", remembered: SPINE },
      { screen: "rights" },
      { screen: "kind", answers: rights(true) },
      { screen: "kind", answers: SPINE },
      { screen: "startHere", answers: SPINE },
      { screen: "startHere", answers: SPINE_YES },
      { screen: "fast" },
      { screen: "fast", answers: SPINE },
      { screen: "welcome", known: KNOWN },
    ];
    for (const initial of screens) {
      expect(`${initial.screen}: ${/Anesthesia|Mental health|Beta/.test(text(wizard(initial, ORTHO_ONLY)))}`).toBe(`${initial.screen}: false`);
      expect(`${initial.screen}: ${/Mental health/.test(text(wizard(initial)))}`).toBe(`${initial.screen}: false`);
    }
  });

  test("the day the server lists them: the field is asked, with Beta as a word and its one sentence", () => {
    const asked = wizard({ screen: "kind", answers: { ...NO_ANSWERS, adminRights: true, label: "Clinician" } }, WITH_BETA);
    expect(asked).not.toContain("data-demo-one-field");
    expect(spoken(asked)).toEqual([
      "Triage | Registers new patients and sorts them: status, priority and specialty.",
      "Clinician | Treats patients: notes, prescriptions and the anesthesia record.",
      "Orthopedics",
      "Anesthesia Beta",
      "Mental health Beta",
    ]);
    expect(checked(asked)).toBe(1);
    // A word of its own in the markup too, not glued to the field's name.
    expect(asked).toMatch(/>Anesthesia <span[^>]*data-demo-beta="true">Beta<\/span>/);
    expect(text(asked)).toContain("Beta: no practitioner of this field has reviewed it yet.");
    expect(buttons(asked)).toEqual(["Back", "Next (off)"]);
    // The specialties are asked only under the field that has them.
    expect(asked).not.toContain("data-demo-specialties");
    const orthopedics = wizard({ screen: "kind", answers: { ...NO_ANSWERS, adminRights: true, label: "Clinician", role: "doctor" } }, WITH_BETA);
    expect(orthopedics).toContain("data-demo-specialties");
    expect(buttons(orthopedics)).toEqual(["Back", "Next (off)"]);
    const anesthesiaAnswers: WizardAnswers = { ...NO_ANSWERS, adminRights: true, label: "Clinician", role: "anesthesia" };
    const anesthesia = wizard({ screen: "kind", answers: anesthesiaAnswers }, WITH_BETA);
    expect(anesthesia).not.toContain("data-demo-specialties");
    expect(buttons(anesthesia)).toEqual(["Back", "Next"]);
    // The plan's own example, on the third question.
    expect(text(wizard({ screen: "startHere", answers: anesthesiaAnswers }, WITH_BETA))).toContain(
      "You come in as: Clinician · Anesthesia · with admin rights .",
    );
    // Triage picked: no field, and no word about Beta.
    const triage = wizard({ screen: "kind", answers: { ...NO_ANSWERS, adminRights: true, label: "Triage", role: "triage" } }, WITH_BETA);
    expect(text(triage)).not.toMatch(/Beta|Field/);
  });
});

describe("question 3, \"Start here\" first? (S3)", () => {
  test("nothing is selected, who comes in is said, and Enter does not work", () => {
    const html = wizard({ screen: "startHere", answers: SPINE });
    expect(text(html)).toBe(
      'Question 3 of 3 Do you want a short "Start here" first? ' +
        "Yes, show me where to start A few things to try, and a link to the guide. " +
        "No, take me straight in " +
        "You come in as: Clinician · Orthopedics · Spine · with admin rights . Back Enter the demo",
    );
    expect(radios(html)).toHaveLength(2);
    expect(checked(html)).toBe(0);
    expect(buttons(html)).toEqual(["Back", "Enter the demo (off)"]);
  });

  test("answered either way, Enter works, and the line about who comes in is the same", () => {
    for (const startHere of [true, false]) {
      const html = wizard({ screen: "startHere", answers: { ...SPINE, startHere } });
      expect(checked(html)).toBe(1);
      expect(buttons(html)).toEqual(["Back", "Enter the demo"]);
      expect(text(html)).toContain("You come in as: Clinician · Orthopedics · Spine · with admin rights .");
    }
    const triage = wizard({ screen: "startHere", answers: { ...NO_ANSWERS, adminRights: false, label: "Triage", role: "triage", startHere: false } });
    expect(text(triage)).toContain("You come in as: Triage · without admin rights .");
  });

  test("a screen reader hears the question, and each choice with its explanation", () => {
    const html = wizard({ screen: "startHere", answers: SPINE });
    const heading = /<h2 id="([^"]+)"[^>]*>Do you want a short &quot;Start here&quot; first\?<\/h2>/.exec(html)?.[1];
    expect(heading).toBeTruthy();
    expect(html).toContain(`<fieldset class="flex flex-col gap-2" aria-labelledby="${heading}"`);
    expect(spoken(html)).toEqual(["Yes, show me where to start | A few things to try, and a link to the guide.", "No, take me straight in"]);
    expect(new Set(radios(html).map((r) => /name="([^"]+)"/.exec(r)?.[1])).size).toBe(1);
  });
});

describe("the fast path", () => {
  test("the same choices on one screen, nothing selected, and Enter does not work", () => {
    const html = wizard({ screen: "fast" });
    expect(text(html)).toBe(
      "Enter the demo Admin rights Admin rights : With Without I am: I am: Triage Clinician Show me where to start Enter the demo Ask me step by step",
    );
    expect(radios(html)).toHaveLength(4);
    expect(checked(html)).toBe(0);
    expect(html).not.toContain("<select");
    expect(buttons(html)).toEqual(["Enter the demo (off)", "Ask me step by step"]);
    // One tick box, not ticked, inside the label that names it.
    expect(boxes(html)).toHaveLength(1);
    expect(boxes(html)[0]).not.toMatch(/\schecked(=""|\s|>)/);
    expect(html).toMatch(/<label[^>]*><input type="checkbox"[^>]*data-demo-start-here="true"\/>Show me where to start<\/label>/);
  });

  test("the tick box is ticked only by a yes; not ticked is a no, and Enter does not wait for it", () => {
    expect(boxes(wizard({ screen: "fast", answers: SPINE_YES }))[0]).toMatch(/\schecked=""/);
    for (const startHere of [false, null]) {
      const html = wizard({ screen: "fast", answers: { ...SPINE, startHere } });
      expect(boxes(html)[0]).not.toMatch(/\schecked(=""|\s|>)/);
      expect(buttons(html)).toEqual(["Enter the demo", "Ask me step by step"]);
    }
  });

  test("a clinician picks field and specialty from one list that starts at \"choose\"", () => {
    const html = wizard({ screen: "fast", answers: { ...NO_ANSWERS, label: "Clinician", role: "doctor" } }, ORTHO_ONLY);
    expect(html).toMatch(/<option value="" disabled="" selected="">choose<\/option>/);
    expect(html).toContain('<optgroup label="Orthopedics">');
    expect(tags(html, "option")).toHaveLength(1 + 8);
    // Today: the eight names under Orthopedics, then Anesthesia (Beta) as a choice of its own.
    const today = wizard({ screen: "fast", answers: { ...NO_ANSWERS, label: "Clinician" } });
    expect(tags(today, "option")).toHaveLength(1 + 8 + 1);
    expect(text(today)).toContain("Anesthesia (Beta)");
    expect(buttons(html)).toEqual(["Enter the demo (off)", "Ask me step by step"]);
    const beta = wizard({ screen: "fast", answers: { ...NO_ANSWERS, adminRights: true, label: "Clinician" } }, WITH_BETA);
    // In the server's order: Orthopedics with its names first, then the two fields without.
    expect([...beta.matchAll(/<optgroup label="([^"]+)">|<option value="\d+">([^<]+)<\/option>/g)].map((m) => m[1] ?? m[2]).filter((name) => !TODAY.kinds[1].specialties!.includes(name.replace(/&amp;/g, "&")))).toEqual([
      "Orthopedics",
      "Anesthesia (Beta)",
      "Mental health (Beta)",
    ]);
    expect(text(beta)).toContain("Beta: no practitioner of this field has reviewed it yet.");
    expect(buttons(beta)).toEqual(["Enter the demo (off)", "Ask me step by step"]);
  });

  test("with everything answered Enter works; remembered choices come first", () => {
    expect(buttons(wizard({ screen: "fast", answers: SPINE }))).toEqual(["Enter the demo", "Ask me step by step"]);
    expect(buttons(wizard({ screen: "fast", answers: { ...SPINE, adminRights: null } }))).toEqual(["Enter the demo (off)", "Ask me step by step"]);
    expect(buttons(wizard({ screen: "fast", remembered: SPINE }))[0]).toBe("Same as last time: Clinician · Orthopedics · Spine · with admin rights");
  });
});

describe("a visitor the server knows (R)", () => {
  const now = new Date("2026-12-22T12:00:00Z");

  test("Welcome back: the account as the server words it, when it was last used, two buttons", () => {
    const html = wizard({ screen: "welcome", known: KNOWN, now });
    expect(text(html)).toBe(
      "Welcome back This browser already has a demo account: Clinician · Orthopedics · Spine · with admin rights , last used 3 hours ago. " +
        "Pick up where I left off Start fresh Starting fresh lets that account and its made-up patients go and asks the questions again.",
    );
    expect(buttons(html)).toEqual(["Pick up where I left off", "Start fresh"]);
    const triage = wizard({ screen: "welcome", known: { ...KNOWN, label: "Triage", field: null, specialty: null, adminRights: false, lastUsed: "" }, now });
    expect(text(triage)).toContain("This browser already has a demo account: Triage · without admin rights . Pick up");
  });
});

describe("while entering, and when it did not work", () => {
  test("the button reads \"Opening the demo\" and nothing can be pressed or changed a second time", () => {
    const entering = wizard({ screen: "startHere", answers: SPINE_YES, busy: "enter" });
    expect(buttons(entering)).toEqual(["Back (off)", "Opening the demo (off)"]);
    expect(tags(entering, "fieldset").every((f) => f.includes("disabled"))).toBe(true);
    expect(boxes(wizard({ screen: "fast", answers: SPINE, busy: "enter" }))[0]).toMatch(/\sdisabled=""/);
    expect(buttons(wizard({ screen: "welcome", known: KNOWN, busy: "resume" }))).toEqual(["Opening the demo (off)", "Start fresh (off)"]);
    expect(buttons(wizard({ screen: "welcome", known: KNOWN, busy: "fresh" }))).toEqual(["Pick up where I left off (off)", "Start fresh (off)"]);
    expect(buttons(wizard({ screen: "fast", answers: SPINE, busy: "enter" }))).toEqual(["Opening the demo (off)", "Ask me step by step (off)"]);
    expect(buttons(wizard({ screen: "start", remembered: SPINE, busy: "same" }))).toEqual(["Opening the demo (off)", "Start (off)", "I know what I want (off)"]);
  });

  test("each of the server's sentences is shown as it came, where a screen reader is told", () => {
    for (const sentence of SERVER_PROBLEM_SENTENCES) {
      for (const initial of [
        { screen: "startHere", answers: SPINE_YES },
        { screen: "fast", answers: SPINE },
        { screen: "welcome", known: KNOWN },
        { screen: "start", remembered: SPINE },
      ] as WizardInitial[]) {
        const html = wizard({ ...initial, problem: sentence });
        expect(`${initial.screen}: ${html.includes(`<p role="alert" class="text-sm text-red-700 dark:text-red-400" data-demo-problem="true">${sentence}</p>`)}`).toBe(
          `${initial.screen}: true`,
        );
      }
    }
  });
});

describe("what the entry can send", () => {
  test("no screen has a field to type in, a hidden field or a form that goes anywhere by itself", () => {
    for (const initial of [
      { screen: "start" },
      { screen: "rights" },
      { screen: "kind", answers: SPINE },
      { screen: "startHere", answers: SPINE_YES },
      { screen: "fast", answers: SPINE_YES },
      { screen: "welcome", known: KNOWN },
    ] as WizardInitial[]) {
      const html = wizard(initial, WITH_BETA);
      // Radio buttons, and the fast path's one tick box. Neither has a name a form would send
      // the third answer under: it stays in the browser.
      for (const input of tags(html, "input")) expect(input).toMatch(/type="(radio|checkbox)"/);
      expect(boxes(html)).toHaveLength(initial.screen === "fast" ? 1 : 0);
      for (const box of boxes(html)) expect(box).not.toContain("name=");
      expect(html).not.toContain("<textarea");
      for (const form of tags(html, "form")) expect(form).not.toMatch(/action=|method=/);
      // The visitor's id is the browser's cookie: it is nowhere in what is drawn.
      expect(html).not.toMatch(/visitor|fl_demo/i);
    }
  });
});

describe("the box in Profile", () => {
  const visitor = "doctor-0123456789ab@visitor.demo.firstline.local";
  const box = (profile: PublicOrgProfile, user: Record<string, unknown> | null) =>
    renderToStaticMarkup(
      React.createElement(
        OrgProvider,
        { profile },
        React.createElement(
          SessionProvider,
          { session: user ? ({ user, expires: "2099-01-01T00:00:00.000Z" } as never) : null },
          React.createElement(DemoAccountBox),
        ),
      ),
    );
  const account = (over: Record<string, unknown> = {}) => ({
    id: "made-up-id",
    email: visitor,
    accountType: CLINICIAN,
    isAdmin: false,
    doctorSpecialty: ["Spine"],
    ...over,
  });

  test("a visitor's own account on a demo: what it is, the switch as it stands, the plan's sentences", () => {
    const off = box(demoProfile(TODAY), account());
    expect(text(off)).toBe(
      `${ACCOUNT_BOX_TEXT.title} Clinician · Orthopedics ${ACCOUNT_BOX_TEXT.rights} · ${ACCOUNT_BOX_TEXT.rightsNote} ${ACCOUNT_BOX_TEXT.changeNote} Start here`,
    );
    // The last line is a link to "Start here" further down the same page.
    expect(off).toMatch(/<a href="#start-here"[^>]*>Start here<\/a>/);
    expect(off).toMatch(/<button[^>]*role="switch"[^>]*aria-checked="false"/);
    const on = box(demoProfile(TODAY), account({ isAdmin: true, accountType: TRIAGE, doctorSpecialty: [] }));
    expect(on).toMatch(/<button[^>]*role="switch"[^>]*aria-checked="true"/);
    expect(text(on)).toContain("Your demo account Triage Admin rights");
    // The switch is named and explained for a screen reader.
    const switchTag = tags(off, "button").find((t) => t.includes('role="switch"'))!;
    const named = /aria-labelledby="([^"]+)"/.exec(switchTag)?.[1];
    const described = /aria-describedby="([^"]+)"/.exec(switchTag)?.[1];
    expect(off).toContain(`id="${named}"`);
    expect(off).toContain(`id="${described}"`);
  });

  test("an account type that has no Start here gets the box without the link", () => {
    const html = box(demoProfile(TODAY), account({ isAdmin: true, accountType: "A type this version does not know" }));
    expect(text(html)).toContain(ACCOUNT_BOX_TEXT.changeNote);
    expect(html).not.toContain("<a ");
  });

  test("a seeded account, an organization's server, and nobody signed in: no box", () => {
    for (const email of ["sara@demo.firstline.local", "amira@demo.firstline.local", "reviewer@example.test"]) {
      expect(box(demoProfile(TODAY), account({ email, isAdmin: true }))).toBe("");
    }
    expect(box(DEFAULT_ORG_PROFILE, account())).toBe("");
    expect(box({ ...DEFAULT_ORG_PROFILE, demo: null }, account({ isAdmin: true }))).toBe("");
    expect(box(demoProfile(TODAY), null)).toBe("");
  });
});
