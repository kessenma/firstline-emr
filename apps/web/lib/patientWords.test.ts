// The texts a patient reads say "your clinician" in English, and every other language keeps
// the text it had (plan docs/features/specialties-and-demo-entry, "The remaining words", phase
// W4, and D34: a text in another language changes only when a named person has confirmed the
// new wording and the proposals file records who. A reader of that language is preferred; the
// owner may confirm).
//
// Three things are held here:
//   1. the English sentences, word for word;
//   2. the proposals file (translations-to-confirm.md): a line marked "not confirmed" must
//      still be today's text in the app, and a line "confirmed by <name>" must be in the app;
//   3. against the main branch: no text in another language that was in these files is gone
//      or changed, unless the proposals file names who confirmed the change.
import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { buildCancellationMessage, patientRxTranslations } from "@firstline/shared/medications";
import { buildInviteMessage } from "@firstline/shared/video-call";
import { PATIENT_TEMPLATES } from "@firstline/shared/legal-content/templates";
import { getLinkCodeMessages } from "@/utils/telegram/linkCodeMessages";
import { videoCallPatientTranslations } from "@/components/patient-chart/videocall/video-call-patient-translations";
import { translations as intakeFormTranslations } from "@/components/telegram-patient/container/intake-form/patient-form-translations";

const ROOT = join(import.meta.dir, "..", "..", "..");
const PROPOSALS = "docs/features/specialties-and-demo-entry/translations-to-confirm.md";

const ENGLISH = "English";
const OTHER_LANGUAGES = ["Arabic", "Farsi", "Pashto", "Turkish", "Urdu", "Spanish", "French"] as const;
type Language = typeof ENGLISH | (typeof OTHER_LANGUAGES)[number];

/** The files whose texts a patient reads in their own language. */
const TRANSLATED_FILES = [
  "packages/shared/src/video-call/invite-message.ts",
  "packages/shared/src/medications/prescription-message.ts",
  "packages/shared/src/medications/patient-rx-translations.ts",
  "packages/shared/src/legal-content/templates/patient.ts",
  "apps/web/utils/telegram/linkCodeMessages.ts",
  "apps/web/utils/telegram/postRegistrationConfirmation.ts",
  "apps/web/components/patient-chart/videocall/video-call-patient-translations.ts",
  "apps/web/components/telegram-patient/container/intake-form/patient-form-translations.ts",
  "apps/web/components/telegram-patient/aboutPage/NewPatientTranslations.ts",
];

const videoCall = (key: keyof typeof videoCallPatientTranslations) => (language: Language) =>
  videoCallPatientTranslations[key][language];

/** Each sentence of the proposals file, as the app builds it today. */
const SENTENCES: Record<string, (language: Language) => string> = {
  "invite.body": (language) => buildInviteMessage("LINK", language).split("\n")[0],
  "cancellation.doctor": (language) => buildCancellationMessage({ language, role: "doctor" }).split("\n")[0],
  "cancellation.closing": (language) => buildCancellationMessage({ language, role: "doctor" }).split("\n")[1],
  "linkCode.linkInvalid": (language) => getLinkCodeMessages(language).linkInvalid,
  "videoCall.callEndedByDoctor": videoCall("callEndedByDoctor"),
  "videoCall.doctorLeftWaiting": videoCall("doctorLeftWaiting"),
  "videoCall.transcriptionBody": videoCall("transcriptionBody"),
  "videoCall.transcriptionActiveBanner": videoCall("transcriptionActiveBanner"),
  "videoCall.consentTitle": videoCall("consentTitle"),
  "videoCall.photoSavedBanner": videoCall("photoSavedBanner"),
  "videoCall.waitingForDoctor": videoCall("waitingForDoctor"),
  "intakeForm.genderPreference.label": (language) => intakeFormTranslations.genderPreference.label[language],
  "consent.contact_consent": (language) =>
    PATIENT_TEMPLATES[language].checkboxes.find((box) => box.key === "contact_consent")!.text,
  "patientRx.expiredTitle": (language) =>
    patientRxTranslations[language as keyof typeof patientRxTranslations].expiredTitle,
};

/** Texts new in English (the proposals file's last part): not about the word clinician. */
const NEW_TEXTS = new Set(["patientRx.expiredTitle"]);

/**
 * Corrections in another language where the English was already right (the intake form's
 * labels, Q13): the languages that have a line in the proposals file, and the text in the app.
 */
const CORRECTIONS: Record<string, { languages: Language[]; read: (language: Language) => string }> = {
  "intakeForm.dob": {
    languages: ["Arabic", "Farsi", "Pashto"],
    read: (language) => intakeFormTranslations.dob[language],
  },
  "intakeForm.lastName": {
    languages: ["Arabic"],
    read: (language) => intakeFormTranslations.lastName[language],
  },
  "intakeForm.genderPreference.noPreference": {
    languages: ["Arabic", "Farsi", "Pashto"],
    read: (language) => intakeFormTranslations.genderPreference.options[language][2],
  },
};

/** The text the app has for a line of the proposals file. */
const inAppText = (key: string, language: Language): string | undefined =>
  (SENTENCES[key] ?? CORRECTIONS[key]?.read)?.(language);

/**
 * Two sentences a patient agrees to, each recorded with a version of its wording (the patient
 * agreement's template version; the prompt version of the question about notes from a call).
 * Their English waits for Kyle to read it, so they are not changed yet.
 */
const WAITS_IN_ENGLISH = new Set(["consent.contact_consent", "videoCall.transcriptionBody"]);

// ── 1. The English ─────────────────────────────────────────────────────────────────────────

describe("the English a patient reads says clinician", () => {
  test("the changed sentences, word for word", () => {
    const english = Object.fromEntries(
      Object.entries(SENTENCES)
        .filter(([key]) => !WAITS_IN_ENGLISH.has(key) && !NEW_TEXTS.has(key))
        .map(([key, read]) => [key, read(ENGLISH)]),
    );
    expect(english).toEqual({
      "invite.body": "Your clinician is ready for a video call. Tap the link below to join:",
      "cancellation.doctor": "Your clinician has cancelled your prescription. Please do not take it to a pharmacy.",
      "cancellation.closing": "If you still need this medication, please contact your clinician.",
      "linkCode.linkInvalid": "Invalid or expired code. Please ask your clinician for a new one.",
      "videoCall.callEndedByDoctor": "Your clinician has ended the call",
      "videoCall.doctorLeftWaiting": "Your clinician has left the call. Waiting for them to return…",
      "videoCall.transcriptionActiveBanner": "Notes are being written on the clinician's phone",
      "videoCall.consentTitle": "May your clinician save photos?",
      "videoCall.photoSavedBanner": "Your clinician saved a photo from this call.",
      "videoCall.waitingForDoctor": "Waiting for your clinician to join…",
      "intakeForm.genderPreference.label": "Clinician Gender Preference",
    });
  });

  test("the video call page, the intake form and the chat messages say doctor in one English sentence, which waits", () => {
    const texts: string[] = [];
    const collect = (value: unknown) => {
      if (typeof value === "string") texts.push(value);
      else if (Array.isArray(value)) value.forEach(collect);
      else if (value && typeof value === "object") {
        const row = value as Record<string, unknown>;
        if (ENGLISH in row) collect(row[ENGLISH]);
        else Object.values(row).forEach(collect);
      }
    };
    collect(videoCallPatientTranslations);
    collect(intakeFormTranslations);
    const link = getLinkCodeMessages(ENGLISH);
    texts.push(
      buildInviteMessage("LINK", ENGLISH),
      buildCancellationMessage({ language: ENGLISH, role: "doctor", reason: "x" }),
      buildCancellationMessage({ language: ENGLISH, role: "pharmacist" }),
      link.linkSuccess("Rania"),
      link.linkPending,
      link.linkInvalid,
      link.linkRateLimited,
      link.patientInstructions("123456", "bot"),
    );
    expect(texts.length).toBeGreaterThan(80);
    expect(texts.filter((text) => /doctor|physician/i.test(text))).toEqual([
      SENTENCES["videoCall.transcriptionBody"](ENGLISH),
    ]);
  });

  test("nobody is called a physician or a provider, and no title is added", () => {
    for (const [key, read] of Object.entries(SENTENCES)) {
      if (WAITS_IN_ENGLISH.has(key)) continue;
      expect(read(ENGLISH)).not.toMatch(/physician|provider|\bDr\b/i);
    }
  });
});

// ── 2. The proposals file ──────────────────────────────────────────────────────────────────

interface Proposal {
  key: string;
  language: string;
  today: string;
  proposed: string;
  status: string;
}

function readProposals(markdown: string): { english: Record<string, Record<string, string>>; rows: Proposal[] } {
  const english: Record<string, Record<string, string>> = {};
  const rows: Proposal[] = [];
  let key: string | null = null;
  for (const line of markdown.split("\n")) {
    const heading = /^### `([^`]+)`$/.exec(line);
    if (heading) {
      key = heading[1];
      continue;
    }
    if (line.startsWith("## ")) key = null;
    if (!key) continue;
    const said = /^- English (before|now|today|proposed|unchanged): (.+)$/.exec(line);
    if (said) (english[key] ??= {})[said[1]] = said[2];
    if (!line.startsWith("| ")) continue;
    const cells = line.split("|").slice(1, -1).map((cell) => cell.trim());
    if (cells.length !== 5 || cells[0] === "Language" || cells[0].startsWith("---")) continue;
    rows.push({ key, language: cells[0], today: cells[1], proposed: cells[2], status: cells[3] });
  }
  return { english, rows };
}

describe("the other languages wait for someone to confirm them (the proposals file)", () => {
  const proposals = readProposals(readFileSync(join(ROOT, PROPOSALS), "utf8"));

  test("every sentence has a line for each of the seven languages, and every correction for each language it corrects", () => {
    const listed = proposals.rows.map((row) => `${row.key} ${row.language}`).sort();
    const wanted = [
      ...Object.keys(SENTENCES).flatMap((key) => OTHER_LANGUAGES.map((language) => `${key} ${language}`)),
      ...Object.entries(CORRECTIONS).flatMap(([key, { languages }]) => languages.map((language) => `${key} ${language}`)),
    ].sort();
    expect(listed).toEqual(wanted);
  });

  test("the file says the English the app has", () => {
    for (const [key, read] of Object.entries(SENTENCES)) {
      const said = proposals.english[key] ?? {};
      if (WAITS_IN_ENGLISH.has(key)) {
        expect(said.today).toBe(read(ENGLISH));
        expect(said.proposed).not.toBe(said.today);
      } else {
        expect(said.now).toBe(read(ENGLISH));
        expect(said.before).not.toBe(said.now);
      }
    }
    for (const [key, { read }] of Object.entries(CORRECTIONS)) {
      expect(proposals.english[key]?.unchanged).toBe(read(ENGLISH));
    }
  });

  test("a line not confirmed is today's text in the app; a confirmed line is in the app", () => {
    const wrong: string[] = [];
    for (const row of proposals.rows) {
      const inApp = inAppText(row.key, row.language as Language);
      const where = `${row.key} ${row.language}`;
      if (row.status === "not confirmed") {
        if (inApp !== row.today) wrong.push(`${where}: the app no longer has today's text`);
        if (!row.proposed || row.proposed === row.today) wrong.push(`${where}: no proposal`);
      } else if (/^confirmed by \S/.test(row.status)) {
        if (inApp !== row.proposed) wrong.push(`${where}: confirmed, but the app has another text`);
      } else if (/^stays, confirmed by \S/.test(row.status)) {
        if (inApp !== row.today) wrong.push(`${where}: said to stay, but the app has another text`);
      } else {
        wrong.push(`${where}: unknown status "${row.status}"`);
      }
    }
    expect(wrong).toEqual([]);
  });
});

// ── 3. Against the main branch ─────────────────────────────────────────────────────────────

const LANGUAGE_NAMES = new Set<string>([ENGLISH, ...OTHER_LANGUAGES].map((name) => name.toLowerCase()));

/** The language a property is named for: `Arabic:`, `arabic:`, `"Arabic":`, `[Languages.ARABIC]:`. */
function languageOfProperty(name: ts.PropertyName): string | null {
  let word: string | null = null;
  if (ts.isIdentifier(name) || ts.isStringLiteral(name)) word = name.text;
  else if (ts.isComputedPropertyName(name) && ts.isPropertyAccessExpression(name.expression)) {
    word = name.expression.name.text;
  }
  word = word?.toLowerCase() ?? null;
  return word && LANGUAGE_NAMES.has(word) ? word : null;
}

/** Every text of a source file that stands under a language's name, as `language: text`. */
function textsByLanguage(file: string, source: string): string[] {
  const out: string[] = [];
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const languageAbove = (node: ts.Node): string | null => {
    for (let n: ts.Node | undefined = node.parent; n; n = n.parent) {
      if (ts.isPropertyAssignment(n)) {
        const language = languageOfProperty(n.name);
        if (language) return language;
      }
    }
    return null;
  };
  const visit = (node: ts.Node) => {
    let text: string | null = null;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const isName = ts.isPropertyAssignment(node.parent) && node.parent.name === node;
      if (!isName) text = node.text;
    } else if (ts.isTemplateExpression(node)) {
      text = node.head.text + node.templateSpans.map((span) => "${}" + span.literal.text).join("");
    }
    if (text !== null) {
      const language = languageAbove(node);
      if (language) out.push(`${language}: ${text}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

const git = (...args: string[]): string | null => {
  try {
    return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 26 });
  } catch {
    return null;
  }
};

describe("no text in another language changed (against the main branch)", () => {
  test("the reader of the files tells the languages apart, and sees a changed word", () => {
    const source = `
      const a = { English: "Your doctor", Arabic: "طبيبك", options: { Turkish: ["Kadın", "Erkek"] } };
      const b = { [Languages.FARSI]: { hello: (n) => \`سلام \${n}\`, "French": "x" }, english: 'e', other: "no language" };
    `;
    expect(textsByLanguage("x.ts", source)).toEqual([
      "english: Your doctor",
      "arabic: طبيبك",
      "turkish: Kadın",
      "turkish: Erkek",
      "farsi: سلام ${}",
      "french: x",
      "english: e",
    ]);
    expect(textsByLanguage("x.ts", source.replace("طبيبك", "طبيبكم"))).not.toEqual(textsByLanguage("x.ts", source));
  });

  test("every text of the seven languages that main has is still there, word for word", () => {
    // Where this branch left main. On main itself that is the commit under test: nothing to compare.
    const base = git("merge-base", "HEAD", "origin/main")?.trim();
    if (!base) return; // No main branch to compare with here (a copy without history).
    const confirmed = new Set(
      readProposals(readFileSync(join(ROOT, PROPOSALS), "utf8"))
        .rows.filter((row) => /^confirmed by \S/.test(row.status))
        .map((row) => `${row.language.toLowerCase()}: ${row.today}`),
    );
    const gone: string[] = [];
    let compared = 0;
    for (const file of TRANSLATED_FILES) {
      const before = git("show", `${base}:${file}`);
      if (before === null) continue; // The file is new on this branch.
      const left = textsByLanguage(file, readFileSync(join(ROOT, file), "utf8"));
      for (const text of textsByLanguage(file, before)) {
        if (text.startsWith("english: ")) continue;
        compared++;
        const at = left.indexOf(text);
        if (at >= 0) left.splice(at, 1);
        else if (!confirmed.has(text)) gone.push(`${file}  ${text.slice(0, 100)}`);
      }
    }
    expect(gone).toEqual([]);
    expect(compared).toBeGreaterThan(1000);
  });
});
