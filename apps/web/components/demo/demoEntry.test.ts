// apps/web/components/demo/demoEntry.test.ts
//
// The demo entry's words and choices (./demoEntry.ts), without a browser:
// - the words are the plan's, read out of the plan itself, and every difference is on a list;
// - nothing is preselected and nothing works until it is answered;
// - only what the server offers can be picked, and only the server's own fields are sent;
// - the third answer ("Start here" first?) is asked like the others and never sent.

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { DemoEntryInfo } from "@firstline/shared/demo";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";
import { DEMO_CHOICE_FIELDS, choiceFieldsFromForm, readDemoChoice } from "@/lib/demo/entryChoice";
import { demoEntryInfo } from "@/lib/demo/info";
import { VISITOR_BUSY_MESSAGE, VISITOR_TOO_MANY_NEW_MESSAGE } from "@/lib/demo/visitorRules";
import {
  ACCOUNT_BOX_TEXT,
  NO_ANSWERS,
  REMEMBERED_CHOICE_KEY,
  RESUME_FIELDS,
  SERVER_PROBLEM_SENTENCES,
  WIZARD_QUESTIONS,
  WIZARD_TEXT as T,
  WORDS_CHANGED,
  accountWords,
  agoWords,
  allAnswered,
  answersWords,
  canEnter,
  choiceFields,
  chosenKind,
  entryGroups,
  entryProblem,
  fieldChoiceIndex,
  fieldChoices,
  firstScreen,
  groupNote,
  hasEntryChoices,
  kindAnswered,
  offeredKinds,
  ownAccountWords,
  pickFieldChoice,
  pickGroup,
  pickKind,
  pickRights,
  pickSetup,
  pickSpecialty,
  pickStartHere,
  readVisitorAnswer,
  rememberChoice,
  rememberedAnswers,
  rightsAnswered,
  showsAccountBox,
  startHereAnswered,
  type WizardAnswers,
} from "./demoEntry";

const REPO = join(import.meta.dir, "..", "..", "..", "..");

/** What this server offers today: Triage, and Clinician in orthopedics or anesthesia. */
const TODAY = demoEntryInfo();
/** A server with one clinician field (as this one was before the anesthesia clinician). */
const ORTHO_ONLY: DemoEntryInfo = { kinds: TODAY.kinds.filter((kind) => kind.role !== "anesthesia"), guides: TODAY.guides };
/** A server that has the two beta fields (the plan's example): today's, and mental health. */
const WITH_BETA: DemoEntryInfo = {
  kinds: [...TODAY.kinds, { role: "mental", label: "Clinician", field: "Mental health", beta: true }],
  guides: TODAY.guides,
};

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

describe("the words are the plan's", () => {
  // The plan's section, as plain text: quote marks, bold and code marks and line breaks out.
  const plan = (() => {
    const text = readFileSync(join(REPO, "docs", "features", "specialties-and-demo-entry", "README.md"), "utf8");
    const from = text.indexOf("### Screens: web");
    const to = text.indexOf("### Screens: phone");
    expect(from).toBeGreaterThan(0);
    expect(to).toBeGreaterThan(from);
    return text
      .slice(from, to)
      .split("\n")
      .map((line) => line.replace(/^>\s?/, "").replace(/^\s*-\s+/, ""))
      .join(" ")
      .replace(/\*\*|`/g, "")
      .replace(/\s+/g, " ");
  })();
  const inPlan = (words: string) => expect(`${words}: ${plan.includes(words)}`).toBe(`${words}: true`);

  test("every sentence of the entry stands in the plan as it is written here", () => {
    const account = "Clinician · Anesthesia · with admin rights";
    for (const words of [
      T.startTitle,
      T.startBody(WIZARD_QUESTIONS),
      T.start,
      T.fast,
      T.sameAsLastTime(account),
      T.question(1, WIZARD_QUESTIONS),
      T.question(2, WIZARD_QUESTIONS),
      T.question(3, WIZARD_QUESTIONS),
      `[ ${T.back} ] [ ${T.next} ]`,
      T.rightsTitle,
      `${T.rightsWith} · ${T.rightsWithNote}`,
      `${T.rightsWithout} · ${T.rightsWithoutNote}`,
      T.rightsLater,
      T.infoTitle,
      ...T.infoPoints,
      T.infoDemo,
      T.kindTitle,
      `Triage · ${T.kindNotes.triage}`,
      `Clinician · ${T.kindNotes.clinician}`,
      T.field,
      T.specialty,
      `Anesthesia ${T.beta}`,
      T.betaNote,
      T.startHereTitle,
      `( ) ${T.startHereYes} · ${T.startHereYesNote}`,
      `( ) ${T.startHereNo}`,
      `${T.comeInAs} ${account}.`,
      T.fastTitle,
      `${T.fastRights} (i): [ ${T.fastWith} ] [ ${T.fastWithout} ]`,
      `${T.fastIAm} [ Triage ] [ Clinician ]`,
      `${T.fastField} [ ${T.fastChoose} ]`,
      `[ ] ${T.fastStartHere}`,
      T.stepByStep,
      `[ ${T.back} ] [ ${T.enter} ]`,
      T.entering,
      T.welcomeTitle,
      `${T.welcomeBody} ${account}, ${T.lastUsed("3 hours ago")}.`,
      `[ ${T.resume} ]`,
      `[ ${T.startFresh} ]`,
      T.startFreshNote,
      ...SERVER_PROBLEM_SENTENCES,
      ACCOUNT_BOX_TEXT.title,
      `${ACCOUNT_BOX_TEXT.rights} · ${ACCOUNT_BOX_TEXT.rightsNote}`,
      `${ACCOUNT_BOX_TEXT.changeNote} ${ACCOUNT_BOX_TEXT.startHere}`,
    ]) {
      inPlan(words);
    }
  });

  test("no difference is left: three questions, as the plan counts them", () => {
    // Until "Start here" existed on the web the wizard asked two and said so; both differences
    // were on this list. It is empty now, and stays the place where a changed word is written.
    expect(WIZARD_QUESTIONS).toBe(3);
    expect(WORDS_CHANGED).toEqual([]);
    expect(T.startBody(WIZARD_QUESTIONS)).toContain("Three short questions decide what you see.");
    expect(T.question(3, WIZARD_QUESTIONS)).toBe("Question 3 of 3");
  });

  test("the five problem sentences are the server's own", () => {
    const session = readFileSync(join(REPO, "apps", "web", "lib", "demo", "session.ts"), "utf8");
    expect(session).toContain(`DEMO_ENTRY_LIMIT_MESSAGE = "${SERVER_PROBLEM_SENTENCES[0]}"`);
    expect(VISITOR_TOO_MANY_NEW_MESSAGE).toBe(SERVER_PROBLEM_SENTENCES[1]);
    expect(VISITOR_BUSY_MESSAGE).toBe(SERVER_PROBLEM_SENTENCES[2]);
    expect(session).toContain(`NOT_READY = "${SERVER_PROBLEM_SENTENCES[3]}"`);
    expect(T.problem).toBe(SERVER_PROBLEM_SENTENCES[4]);
  });

  test("what is shown for a failed entry is the server's sentence, or the last of the five", () => {
    for (const sentence of SERVER_PROBLEM_SENTENCES) expect(entryProblem(sentence)).toBe(sentence);
    expect(entryProblem("That demo account is gone. Choose again.")).toBe("That demo account is gone. Choose again.");
    for (const nothing of [undefined, null, "", "  ", "CredentialsSignin", 5, {}, "x".repeat(201)]) {
      expect(entryProblem(nothing)).toBe("The demo could not be opened. Try again in a minute.");
    }
  });
});

describe("only what the server offers", () => {
  test("today: Triage, and Clinician in orthopedics (its eight names) or anesthesia (Beta, no names)", () => {
    const groups = entryGroups(TODAY);
    expect(groups.map((g) => `${g.label}: ${g.kinds.map((k) => k.role).join(",")}`)).toEqual(["Triage: triage", "Clinician: doctor,anesthesia"]);
    expect(groups[1].kinds[0].field).toBe("Orthopedics");
    expect(groups[1].kinds[0].specialties).toHaveLength(8);
    expect(groups[1].kinds[1]).toEqual({ role: "anesthesia", label: "Clinician", field: "Anesthesia", beta: true, notFor: ["telehealth"] });
    expect(groupNote(groups[0])).toBe(T.kindNotes.triage);
    expect(groupNote(groups[1])).toBe(T.kindNotes.clinician);
    // A telehealth visitor's clinician line leaves out the anesthesia record (no surgery).
    expect(groupNote(groups[1], "surgical")).toBe(T.kindNotes.clinician);
    expect(groupNote(groups[1], "telehealth")).toBe(T.kindNotes.clinicianTelehealth);
    expect(T.kindNotes.clinicianTelehealth).not.toContain("anesthesia");
    expect(groupNote(groups[0], "telehealth")).toBe(T.kindNotes.triage);
    // Nothing of a field the server does not list.
    expect(JSON.stringify(groups)).not.toMatch(/Mental health/);
    expect(fieldChoices(TODAY, "Triage")).toBeNull();
    expect(fieldChoices(TODAY, "Clinician")!.map((c) => `${c.under} > ${c.text}`)).toEqual([
      ...TODAY.kinds[1].specialties!.map((name) => `Orthopedics > ${name}`),
      "null > Anesthesia (Beta)",
    ]);
  });

  test("after Telehealth no anesthesia is offered (it needs surgery), and the server refuses it", () => {
    const tele = entryGroups(TODAY, "telehealth");
    expect(tele.map((g) => `${g.label}: ${g.kinds.map((k) => k.role).join(",")}`)).toEqual(["Triage: triage", "Clinician: doctor"]);
    expect(fieldChoices(TODAY, "Clinician", "telehealth")!.some((c) => c.role === "anesthesia")).toBe(false);
    expect(entryGroups(TODAY, "surgical")[1].kinds.map((k) => k.role)).toEqual(["doctor", "anesthesia"]);
    // Picked on the fast path before Telehealth: the account type stays, its one field is left.
    const anesthesia = pickKind(TODAY, pickGroup(TODAY, pickRights(NO_ANSWERS, true), "Clinician"), "anesthesia");
    expect(canEnter(TODAY, anesthesia)).toBe(true);
    const switched = pickSetup(anesthesia, "telehealth", TODAY);
    expect(switched).toMatchObject({ label: "Clinician", role: "doctor", specialty: null, setup: "telehealth" });
    expect(canEnter(TODAY, switched)).toBe(false);
    expect(chosenKind(TODAY, { ...anesthesia, setup: "telehealth" })).toBeNull();
    // Back to surgical, or surgical first: the pick is kept.
    expect(pickSetup(anesthesia, "surgical", TODAY)).toEqual({ ...anesthesia, setup: "surgical" });
    // Asked in order (setup first), the group after Telehealth has one kind and it is the answer.
    expect(pickGroup(TODAY, pickSetup(NO_ANSWERS, "telehealth", TODAY), "Clinician").role).toBe("doctor");
    expect(pickKind(TODAY, { ...switched }, "anesthesia")).toEqual(switched);
    expect(choiceFields(TODAY, { ...anesthesia, setup: "telehealth" })).toBeNull();
    // A request that sends it all the same is refused; without an answer, or after surgical, it is taken.
    const asked = { role: "anesthesia", adminRights: "true" };
    expect(readDemoChoice(choiceFieldsFromForm({ ...asked, setup: "telehealth" }))).toEqual({ ok: false, error: "That choice is not offered in the demo" });
    for (const setup of [undefined, "surgical"]) {
      expect(readDemoChoice(choiceFieldsFromForm({ ...asked, ...(setup ? { setup } : {}) }))).toMatchObject({
        ok: true,
        choice: { role: "anesthesia", adminRights: true, accountType: CLINICIAN, specialty: null },
      });
    }
  });

  test("the two beta fields appear the day the server lists them", () => {
    const groups = entryGroups(WITH_BETA);
    expect(groups.map((g) => `${g.label}: ${g.kinds.map((k) => k.role).join(",")}`)).toEqual([
      "Triage: triage",
      "Clinician: doctor,anesthesia,mental",
    ]);
    const choices = fieldChoices(WITH_BETA, "Clinician")!;
    expect(choices.slice(-2).map((c) => `${c.under} > ${c.text} > ${c.specialty}`)).toEqual([
      "null > Anesthesia (Beta) > null",
      "null > Mental health (Beta) > null",
    ]);
    expect(choices).toHaveLength(10);
    expect(WITH_BETA.kinds.filter((k) => k.role === "anesthesia")).toHaveLength(1);
  });

  test("a profile without entry, or with nothing in it, keeps the two buttons", () => {
    for (const none of [undefined, null, { kinds: [], guides: {} }, { guides: {} }, { kinds: "x" }, { kinds: [null, 5, { role: "doctor" }] }]) {
      expect(hasEntryChoices(none as never)).toBe(false);
      expect(entryGroups(none as never)).toEqual([]);
    }
    expect(hasEntryChoices(TODAY)).toBe(true);
    expect(offeredKinds({ kinds: [null, { role: "triage", label: "Triage" }] as never, guides: {} })).toHaveLength(1);
  });
});

describe("nothing is preselected, and nothing works until it is answered", () => {
  test("no answer at the start: no question is answered", () => {
    expect(NO_ANSWERS).toEqual({ adminRights: null, label: null, role: null, specialty: null, startHere: null });
    expect(rightsAnswered(NO_ANSWERS)).toBe(false);
    expect(kindAnswered(TODAY, NO_ANSWERS)).toBe(false);
    expect(startHereAnswered(NO_ANSWERS)).toBe(false);
    expect(canEnter(TODAY, NO_ANSWERS)).toBe(false);
    expect(allAnswered(TODAY, NO_ANSWERS)).toBe(false);
    expect(choiceFields(TODAY, NO_ANSWERS)).toBeNull();
    expect(answersWords(TODAY, NO_ANSWERS)).toBeNull();
    expect(fieldChoiceIndex(fieldChoices(TODAY, "Clinician"), NO_ANSWERS)).toBe(-1);
  });

  test("triage: admin rights and the account type are the whole answer", () => {
    let answers = pickGroup(TODAY, NO_ANSWERS, "Triage");
    expect(answers).toEqual({ adminRights: null, label: "Triage", role: "triage", specialty: null, startHere: null });
    expect(kindAnswered(TODAY, answers)).toBe(true);
    expect(canEnter(TODAY, answers)).toBe(false);
    answers = pickRights(answers, false);
    expect(canEnter(TODAY, answers)).toBe(true);
    expect(choiceFields(TODAY, answers)).toEqual({ role: "triage", adminRights: "false" });
    expect(answersWords(TODAY, answers)).toBe("Triage · without admin rights");
  });

  test("a clinician with one field: the field is the kind, a specialty is still asked, none is picked for them", () => {
    let answers = pickGroup(ORTHO_ONLY, pickRights(NO_ANSWERS, true), "Clinician");
    expect(answers).toEqual({ adminRights: true, label: "Clinician", role: "doctor", specialty: null, startHere: null });
    expect(kindAnswered(ORTHO_ONLY, answers)).toBe(false);
    expect(canEnter(ORTHO_ONLY, answers)).toBe(false);
    expect(choiceFields(ORTHO_ONLY, answers)).toBeNull();
    // A name the kind does not have changes nothing.
    expect(pickSpecialty(ORTHO_ONLY, answers, "Cardiology")).toEqual(answers);
    answers = pickSpecialty(ORTHO_ONLY, answers, "Spine");
    expect(canEnter(ORTHO_ONLY, answers)).toBe(true);
    expect(choiceFields(ORTHO_ONLY, answers)).toEqual({ role: "doctor", adminRights: "true", specialty: "Spine" });
    expect(answersWords(ORTHO_ONLY, answers)).toBe("Clinician · Orthopedics · Spine · with admin rights");
    // Today the field is asked first (two fields): Orthopedics, then the same specialty.
    const today = pickSpecialty(TODAY, pickKind(TODAY, pickGroup(TODAY, pickRights(NO_ANSWERS, true), "Clinician"), "doctor"), "Spine");
    expect(choiceFields(TODAY, today)).toEqual({ role: "doctor", adminRights: "true", specialty: "Spine" });
  });

  test("a clinician with several fields: the field is asked; a field without names takes no specialty", () => {
    let answers = pickGroup(WITH_BETA, pickRights(NO_ANSWERS, true), "Clinician");
    expect(answers.role).toBeNull();
    expect(kindAnswered(WITH_BETA, answers)).toBe(false);
    answers = pickKind(WITH_BETA, answers, "anesthesia");
    expect(chosenKind(WITH_BETA, answers)?.field).toBe("Anesthesia");
    expect(canEnter(WITH_BETA, answers)).toBe(true);
    expect(choiceFields(WITH_BETA, answers)).toEqual({ role: "anesthesia", adminRights: "true" });
    expect(answersWords(WITH_BETA, answers)).toBe("Clinician · Anesthesia · with admin rights");
    // Orthopedics instead: its specialty is asked again, the answer before is not carried over.
    answers = pickSpecialty(WITH_BETA, pickKind(WITH_BETA, answers, "doctor"), "Foot & Ankle");
    expect(choiceFields(WITH_BETA, answers)).toEqual({ role: "doctor", adminRights: "true", specialty: "Foot & Ankle" });
    answers = pickKind(WITH_BETA, answers, "mental");
    expect(answers.specialty).toBeNull();
    expect(choiceFields(WITH_BETA, answers)).toEqual({ role: "mental", adminRights: "true" });
  });

  test("another account type drops the field and the specialty; a word the server does not list changes nothing", () => {
    const clinician = pickSpecialty(ORTHO_ONLY, pickGroup(ORTHO_ONLY, pickRights(NO_ANSWERS, true), "Clinician"), "Spine");
    expect(pickGroup(ORTHO_ONLY, clinician, "Triage")).toEqual({ adminRights: true, label: "Triage", role: "triage", specialty: null, startHere: null });
    expect(pickGroup(ORTHO_ONLY, clinician, "Evac")).toEqual(clinician);
    expect(pickKind(ORTHO_ONLY, clinician, "anesthesia")).toEqual(clinician);
    expect(pickKind(TODAY, clinician, "mental")).toEqual(clinician);
    expect(pickKind(TODAY, pickGroup(TODAY, NO_ANSWERS, "Triage"), "doctor").role).toBe("triage");
    // Picking the same again keeps what was answered under it.
    expect(pickGroup(ORTHO_ONLY, clinician, "Clinician")).toEqual(clinician);
  });

  test("the fast path's one chooser gives the same answers", () => {
    const choices = fieldChoices(WITH_BETA, "Clinician")!;
    const base = pickGroup(WITH_BETA, pickRights(NO_ANSWERS, false), "Clinician");
    const spine = pickFieldChoice(base, choices.find((c) => c.specialty === "Spine"));
    expect(choiceFields(WITH_BETA, spine)).toEqual({ role: "doctor", adminRights: "false", specialty: "Spine" });
    expect(fieldChoiceIndex(choices, spine)).toBe(choices.findIndex((c) => c.specialty === "Spine"));
    const mental = pickFieldChoice(spine, choices[choices.length - 1]);
    expect(choiceFields(WITH_BETA, mental)).toEqual({ role: "mental", adminRights: "false" });
    expect(pickFieldChoice(mental, undefined)).toEqual({ ...base });
  });
});

describe("the third question", () => {
  const triage = pickRights(pickGroup(TODAY, NO_ANSWERS, "Triage"), false);

  test("yes or no, asked like the others: the last Enter works only when it is answered", () => {
    expect(canEnter(TODAY, triage)).toBe(true);
    expect(allAnswered(TODAY, triage)).toBe(false);
    for (const answer of [true, false]) {
      const answered = pickStartHere(triage, answer);
      expect(answered.startHere).toBe(answer);
      expect(startHereAnswered(answered)).toBe(true);
      expect(allAnswered(TODAY, answered)).toBe(true);
      // The other answers are as they were, and the line that says who comes in does not change.
      expect({ ...answered, startHere: null }).toEqual(triage);
      expect(answersWords(TODAY, answered)).toBe("Triage · without admin rights");
    }
    // Answered alone it opens nothing.
    expect(allAnswered(TODAY, pickStartHere(NO_ANSWERS, true))).toBe(false);
    expect(allAnswered(TODAY, pickStartHere(pickRights(NO_ANSWERS, true), false))).toBe(false);
  });

  test("it survives the other answers being changed, and is never sent", () => {
    const yes = pickStartHere(triage, true);
    expect(pickRights(yes, true).startHere).toBe(true);
    expect(pickGroup(TODAY, yes, "Clinician").startHere).toBe(true);
    expect(pickSpecialty(TODAY, pickGroup(TODAY, yes, "Clinician"), "Spine").startHere).toBe(true);
    for (const answer of [true, false, null]) {
      expect(choiceFields(TODAY, { ...triage, startHere: answer })).toEqual({ role: "triage", adminRights: "false" });
    }
    // `setup` is the answer to "Surgical missions or telehealth?" (org-modules D14), not this one.
    expect(DEMO_CHOICE_FIELDS as readonly string[]).toEqual(["role", "adminRights", "specialty", "resume", "setup"]);
  });
});

describe("only the server's own fields are sent", () => {
  /** Every complete set of answers over what a server offers. */
  const everyAnswer = (entry: DemoEntryInfo): WizardAnswers[] => {
    const all: WizardAnswers[] = [];
    for (const adminRights of [true, false]) {
      for (const kind of entry.kinds) {
        // Every answer to the third question too: it must make no difference to what is sent.
        for (const specialty of kind.specialties ?? [null]) {
          for (const startHere of [true, false, null]) all.push({ adminRights, label: kind.label, role: kind.role, specialty, startHere });
        }
      }
    }
    return all;
  };

  test("every choice the wizard can make is one the server's own reader takes", () => {
    const answers = everyAnswer(TODAY);
    // Triage, the eight orthopedic names, and Anesthesia (no name).
    expect(answers).toHaveLength(2 * (1 + 8 + 1) * 3);
    for (const answer of answers) {
      const fields = choiceFields(TODAY, answer)!;
      // The third answer stays in the browser.
      expect(JSON.stringify(fields)).not.toMatch(/start/i);
      for (const key of Object.keys(fields)) expect(DEMO_CHOICE_FIELDS as readonly string[]).toContain(key);
      expect(fields).not.toHaveProperty("resume");
      // As the sign-in form sends them: every value text.
      for (const value of Object.values(fields)) expect(typeof value).toBe("string");
      const read = readDemoChoice(choiceFieldsFromForm(fields));
      expect(read).toEqual({
        ok: true,
        choice: {
          resume: false,
          role: answer.role!,
          adminRights: answer.adminRights!,
          accountType: answer.role === "triage" ? TRIAGE : CLINICIAN,
          specialty: answer.specialty,
        },
      });
    }
  });

  test("with the beta fields: a kind without names never sends a specialty", () => {
    for (const answer of everyAnswer(WITH_BETA)) {
      const fields = choiceFields(WITH_BETA, answer)!;
      expect(Object.keys(fields).sort()).toEqual(answer.specialty ? ["adminRights", "role", "specialty"] : ["adminRights", "role"]);
    }
  });

  test("after Telehealth a clinician picks a Medicine name, and the server's reader takes every one", () => {
    const tele = (specialty: string | null): WizardAnswers => ({
      adminRights: false,
      label: "Clinician",
      role: "doctor",
      specialty,
      startHere: null,
      setup: "telehealth",
    });
    const kind = chosenKind(TODAY, tele(null))!;
    expect(kind.field).toBe("Medicine");
    expect(kind.specialties).toContain("Family medicine");
    expect(kind.specialties).not.toContain("Spine");
    // What the screens draw from: the group's kind and the fast path's chooser.
    expect(entryGroups(TODAY, "telehealth").find((g) => g.label === "Clinician")!.kinds[0].specialties).toEqual(kind.specialties!);
    expect(fieldChoices(TODAY, "Clinician", "telehealth")!.map((c) => c.under)).toEqual(kind.specialties!.map(() => "Medicine"));
    expect(pickSpecialty(TODAY, tele(null), "Spine").specialty).toBeNull();
    for (const specialty of kind.specialties!) {
      expect(answersWords(TODAY, tele(specialty))).toBe(`Clinician · Medicine · ${specialty} · without admin rights`);
      const fields = choiceFields(TODAY, tele(specialty))!;
      expect(fields).toEqual({ role: "doctor", adminRights: "false", specialty, setup: "telehealth" });
      expect(readDemoChoice(choiceFieldsFromForm(fields))).toMatchObject({ ok: true, choice: { specialty, setup: "telehealth" } });
    }
    // The surgical answer and no answer offer the eight orthopedic names, as before.
    expect(fieldChoices(TODAY, "Clinician", "surgical")).toEqual(fieldChoices(TODAY, "Clinician"));
    expect(entryGroups(TODAY, "surgical")).toEqual(entryGroups(TODAY));
    expect(chosenKind(TODAY, { ...tele(null), setup: "surgical" })!.field).toBe("Orthopedics");
    // Profile's box: a Medicine clinician reads "Clinician · Medicine".
    const visitor = "doctor-0123456789abcdef@visitor.demo.firstline.local";
    expect(ownAccountWords(TODAY, { accountType: CLINICIAN, specialties: ["Cardiology"], email: visitor })).toBe("Clinician · Medicine");
    expect(ownAccountWords(TODAY, { accountType: CLINICIAN, specialties: ["Spine"], email: visitor })).toBe("Clinician · Orthopedics");
  });

  test("picking up where one left off sends that and nothing else; no field is an id", () => {
    expect(RESUME_FIELDS).toEqual({ resume: "true" });
    expect(readDemoChoice(choiceFieldsFromForm(RESUME_FIELDS))).toEqual({ ok: true, choice: { resume: true } });
    expect(DEMO_CHOICE_FIELDS as readonly string[]).not.toContain("visitor");
  });
});

describe("how an account reads", () => {
  test("the parts there are, in the plan's order", () => {
    expect(accountWords({ label: "Clinician", field: "Anesthesia", specialty: null, adminRights: true })).toBe(
      "Clinician · Anesthesia · with admin rights",
    );
    expect(accountWords({ label: "Clinician", field: "Orthopedics", specialty: "Spine", adminRights: false })).toBe(
      "Clinician · Orthopedics · Spine · without admin rights",
    );
    expect(accountWords({ label: "Triage", field: null, specialty: null, adminRights: true })).toBe("Triage · with admin rights");
    expect(accountWords({ label: "Clinician", field: "Anesthesia" })).toBe("Clinician · Anesthesia");
    // A field whose one specialty has its own name ("Welcome back" for an anesthesia account) says it once.
    expect(accountWords({ label: "Clinician", field: "Anesthesia", specialty: "Anesthesia", adminRights: false })).toBe(
      "Clinician · Anesthesia · without admin rights",
    );
  });

  test("when it was last used", () => {
    const now = new Date("2026-12-22T12:00:00Z");
    const ago = (minutes: number) => agoWords(new Date(now.getTime() - minutes * 60_000).toISOString(), now);
    expect(ago(0)).toBe("just now");
    expect(ago(1)).toBe("1 minute ago");
    expect(ago(59)).toBe("59 minutes ago");
    expect(ago(60)).toBe("1 hour ago");
    expect(ago(3 * 60 + 20)).toBe("3 hours ago");
    expect(ago(24 * 60)).toBe("1 day ago");
    expect(ago(5 * 24 * 60)).toBe("5 days ago");
    // A clock that runs behind the server's never says "in the future".
    expect(ago(-10)).toBe("just now");
    for (const junk of ["", "soon", null, undefined, 5]) expect(agoWords(junk, now)).toBeNull();
  });

  test("the server's answer about this browser is read with care", () => {
    const known = { known: true, label: "Clinician", field: "Orthopedics", specialty: "Spine", adminRights: true, lastUsed: "2026-12-22T09:00:00.000Z" };
    expect(readVisitorAnswer(known)).toEqual(known as never);
    expect(readVisitorAnswer({ known: true, label: "Triage", field: null, specialty: null, adminRights: false, lastUsed: "x" })).toEqual({
      known: true,
      label: "Triage",
      field: null,
      specialty: null,
      adminRights: false,
      lastUsed: "x",
    });
    for (const not of [null, "known", { known: false }, { known: "true", label: "Triage" }, { known: true }, { known: true, label: "" }, { error: "x" }]) {
      expect(readVisitorAnswer(not)).toBeNull();
    }
    expect(firstScreen(true)).toBe("welcome");
    expect(firstScreen(false)).toBe("start");
  });
});

describe("same as last time", () => {
  const spine: WizardAnswers = { adminRights: true, label: "Clinician", role: "doctor", specialty: "Spine", startHere: null };

  test("the browser keeps three plain choices: no id, no token, no account", () => {
    const storage = fakeStorage();
    // The answer about "Start here" is not one of them, whatever it was.
    rememberChoice(storage, TODAY, { ...spine, startHere: true });
    expect(Object.keys(storage.kept)).toEqual([REMEMBERED_CHOICE_KEY]);
    expect(JSON.parse(storage.kept[REMEMBERED_CHOICE_KEY])).toEqual({ adminRights: true, role: "doctor", specialty: "Spine" });
    expect(rememberedAnswers(storage, TODAY)).toEqual(spine);
    // Unanswered choices are not kept.
    const empty = fakeStorage();
    rememberChoice(empty, TODAY, { ...spine, specialty: null });
    expect(empty.kept).toEqual({});
    // A browser that refuses storage is no error.
    rememberChoice({ getItem: () => null, setItem: () => { throw new Error("refused"); } }, TODAY, spine);
    rememberChoice(null, TODAY, spine);
  });

  test("offered again only when the server still offers exactly them", () => {
    const kept = (value: unknown) => fakeStorage({ [REMEMBERED_CHOICE_KEY]: typeof value === "string" ? value : JSON.stringify(value) });
    expect(rememberedAnswers(kept({ adminRights: false, role: "triage", specialty: null }), TODAY)).toEqual({
      adminRights: false,
      label: "Triage",
      role: "triage",
      specialty: null,
      startHere: null,
    });
    // A field this server does not (or no longer) list: not offered.
    expect(rememberedAnswers(kept({ adminRights: true, role: "anesthesia", specialty: null }), ORTHO_ONLY)).toBeNull();
    expect(rememberedAnswers(kept({ adminRights: true, role: "anesthesia", specialty: null }), TODAY)?.role).toBe("anesthesia");
    expect(rememberedAnswers(kept({ adminRights: true, role: "mental", specialty: null }), TODAY)).toBeNull();
    expect(rememberedAnswers(kept({ adminRights: true, role: "mental", specialty: null }), WITH_BETA)?.role).toBe("mental");
    // Nor one that is not offered after the answer kept with it (anesthesia after Telehealth).
    expect(rememberedAnswers(kept({ adminRights: true, role: "anesthesia", specialty: null, setup: "telehealth" }), TODAY)).toBeNull();
    expect(rememberedAnswers(kept({ adminRights: true, role: "anesthesia", specialty: null, setup: "surgical" }), TODAY)?.role).toBe("anesthesia");
    for (const junk of [
      "{",
      "null",
      "[]",
      { adminRights: "true", role: "doctor", specialty: "Spine" },
      { adminRights: true, role: "doctor", specialty: "Cardiology" },
      { adminRights: true, role: "doctor" },
      { adminRights: true, role: "triage", specialty: "Spine" },
      { adminRights: true, role: "admin" },
      { adminRights: true, role: 5 },
      { role: "triage" },
      JSON.stringify({ adminRights: true, role: "doctor", specialty: "Spine", pad: "x".repeat(300) }),
    ]) {
      expect(rememberedAnswers(kept(junk), TODAY)).toBeNull();
    }
    expect(rememberedAnswers(fakeStorage(), TODAY)).toBeNull();
    expect(rememberedAnswers(null, TODAY)).toBeNull();
    expect(rememberedAnswers(kept({ adminRights: true, role: "triage", specialty: null }), null)).toBeNull();
    expect(rememberedAnswers({ getItem: () => { throw new Error("refused"); }, setItem: () => {} }, TODAY)).toBeNull();
  });
});

describe("the box in Profile", () => {
  const visitor = "doctor-0123456789ab@visitor.demo.firstline.local";

  test("only on a demo, and only for a visitor's own account", () => {
    expect(showsAccountBox(true, visitor)).toBe(true);
    expect(showsAccountBox(false, visitor)).toBe(false);
    for (const email of ["sara@demo.firstline.local", "amira@demo.firstline.local", "reviewer@example.test", "", null, undefined]) {
      expect(showsAccountBox(true, email)).toBe(false);
    }
  });

  test("the account as it is now: its type, and the field its specialty belongs to", () => {
    expect(ownAccountWords(TODAY, { accountType: CLINICIAN, specialties: ["Spine"], email: visitor })).toBe("Clinician · Orthopedics");
    expect(ownAccountWords(TODAY, { accountType: TRIAGE, specialties: [], email: visitor })).toBe("Triage");
    // Changed to triage with a specialty left over: the type decides.
    expect(ownAccountWords(TODAY, { accountType: TRIAGE, specialties: ["Spine"], email: visitor })).toBe("Triage");
    // A clinician whose specialties were all removed has no field to name.
    expect(ownAccountWords(TODAY, { accountType: CLINICIAN, specialties: [], email: visitor })).toBe("Clinician");
    // An account made for a field without names reads by that field.
    const anesthesia = "anesthesia-0123456789ab@visitor.demo.firstline.local";
    expect(ownAccountWords(TODAY, { accountType: CLINICIAN, specialties: [], email: anesthesia })).toBe("Clinician · Anesthesia");
    expect(ownAccountWords(ORTHO_ONLY, { accountType: CLINICIAN, specialties: [], email: anesthesia })).toBe("Clinician");
    // As entered: the copy holds Anesthesia, the specialty of its seeded account.
    expect(ownAccountWords(TODAY, { accountType: CLINICIAN, specialties: ["Anesthesia"], email: anesthesia })).toBe("Clinician · Anesthesia");
    expect(ownAccountWords(null, { accountType: CLINICIAN, specialties: ["Spine"], email: visitor })).toBe("Clinician");
  });
});
