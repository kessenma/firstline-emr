// packages/shared/i18n-tools/tables.cjs
//
// Reads the patient tables (docs/features/languages/recon.md R2): the hand-kept lists that
// hold the patient-facing texts in eight languages today. Read-only. The tool never writes
// them (plan D19): it shows their texts in the review files and reports where a table and
// a reviewed translation differ.
//
// One reader for the shapes found: the language is a key somewhere above the text
// (`{ Arabic: { title: "…" } }`, `{ title: { [Languages.ARABIC]: "…" } }`), and the text is
// a string, a template, a function that returns one, or an entry of a list. Texts under the
// same path once the language is taken out belong together.
"use strict";
const ts = require("typescript");

/** The files of recon R2 that hold texts (the two language lists and the chat translation route are left out). */
const TABLE_FILES = [
  "apps/mobile/src/components/patient-chart/messaging/TelegramLinkCode.tsx",
  "apps/web/components/adminDashboard/sections/patient-intake/default-telegram-prompts.ts",
  "apps/web/components/org/legalTranslations.ts",
  "apps/web/components/org/patientFooterTranslations.ts",
  "apps/web/components/patient-chart/telegram-messages/TelegramLinkCodeCard.tsx",
  "apps/web/components/patient-chart/videocall/video-call-patient-translations.ts",
  "apps/web/components/rxQrCode/PatientRxView.tsx",
  "apps/web/components/telegram-patient/aboutPage/LanguagePopover.tsx",
  "apps/web/components/telegram-patient/aboutPage/NewPatientTranslations.ts",
  "apps/web/components/telegram-patient/container/access-denied-translations.ts",
  "apps/web/components/telegram-patient/container/intake-form/confirmation/confirmation-drawer-translations.ts",
  "apps/web/components/telegram-patient/container/intake-form/patient-form-translations.ts",
  "apps/web/utils/telegram/linkCodeMessages.ts",
  "apps/web/utils/telegram/postRegistrationConfirmation.ts",
  "apps/web/utils/telegram/registrationLinkMessage.ts",
  "apps/web/utils/telegram/sendPatientDeletionMessage.ts",
  "packages/shared/src/legal-content/templates/patient.ts",
  "packages/shared/src/medications/cancellation.ts",
  "packages/shared/src/medications/patient-rx-translations.ts",
  "packages/shared/src/medications/prescription-message.ts",
  "packages/shared/src/video-call/invite-message.ts",
];
/** Every text file under this folder is a table too (the patient portal adds files here). */
const TABLE_DIRS = ["packages/shared/src/patient-portal/texts/"];

const LANGS = { english: "en", en: "en", arabic: "ar", ar: "ar", german: "de", de: "de", deutsch: "de" };
const OTHER = /^(farsi|persian|dari|pashto|turkish|urdu|spanish|french|fa|ps|tr|ur|es|fr)$/;

/** "en", "ar", "de", "other" for a key that names a language, else null. */
function languageOfKey(key) {
  const k = key.replace(/^\[|\]$/g, "").replace(/^Languages?\./, "").replace(/^['"]|['"]$/g, "").toLowerCase();
  if (Object.prototype.hasOwnProperty.call(LANGS, k)) return LANGS[k];
  return OTHER.test(k) ? "other" : null;
}

const isTableFile = (rel) => TABLE_FILES.includes(rel) || (TABLE_DIRS.some((d) => rel.startsWith(d)) && !/\.test\.tsx?$/.test(rel) && !/\/index\.ts$/.test(rel));

/**
 * The texts of one table file: `[{ path, en, ar?, de?, line }]`, one per English text that
 * has a language key above it. `unread` counts English values the reader could not turn
 * into a text (a call, a condition).
 */
function readTableFile(source, file) {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, /\.tsx$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const byPath = new Map();
  let unread = 0;
  const lineOf = (node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;

  /** The text a value stands for, with `{name}` for each value put into it; null when it is not a text. */
  const textOf = (node) => {
    while (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || (ts.isSatisfiesExpression && ts.isSatisfiesExpression(node))) node = node.expression;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
    if (ts.isTemplateExpression(node)) {
      let out = node.head.text;
      const used = new Map();
      for (const span of node.templateSpans) {
        const e = span.expression;
        let base = ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) ? e.name.text : "value";
        const src = e.getText(sf);
        let name = base;
        for (let i = 2; used.has(name) && used.get(name) !== src; i++) name = base + i;
        used.set(name, src);
        out += "{" + name + "}" + span.literal.text;
      }
      return out;
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const a = textOf(node.left);
      const b = textOf(node.right);
      return a === null || b === null ? null : a + b;
    }
    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
      if (!ts.isBlock(node.body)) return textOf(node.body);
      const only = node.body.statements.length === 1 ? node.body.statements[0] : null;
      return only && ts.isReturnStatement(only) && only.expression ? textOf(only.expression) : null;
    }
    return null;
  };
  const keyOf = (name) => (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name) ? name.text : ts.isComputedPropertyName(name) ? "[" + name.expression.getText(sf) + "]" : "?");

  const visit = (node, trail) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) return visit(node.initializer, [node.name.text]);
    if (ts.isObjectLiteralExpression(node)) {
      for (const p of node.properties) if (ts.isPropertyAssignment(p)) value(p.initializer, [...trail, keyOf(p.name)]);
      return;
    }
    ts.forEachChild(node, (child) => visit(child, trail));
  };
  const value = (node, trail) => {
    let inner = node;
    while (ts.isParenthesizedExpression(inner) || ts.isAsExpression(inner) || (ts.isSatisfiesExpression && ts.isSatisfiesExpression(inner))) inner = inner.expression;
    if (ts.isObjectLiteralExpression(inner)) return visit(inner, trail);
    if (ts.isArrayLiteralExpression(inner)) return inner.elements.forEach((el, i) => value(el, [...trail, String(i)]));
    const at = trail.findIndex((k) => languageOfKey(k) !== null);
    if (at < 1) return; // no language above, or no table name in front of it
    const lang = languageOfKey(trail[at]);
    const text = textOf(inner);
    if (text === null) {
      if (lang === "en") unread++;
      return;
    }
    if (lang === "other") return;
    const key = [...trail.slice(0, at), ...trail.slice(at + 1)].join(".");
    if (!byPath.has(key)) byPath.set(key, { path: key });
    const entry = byPath.get(key);
    entry[lang] = text;
    if (lang === "en") entry.line = lineOf(node);
  };
  visit(sf, []);

  const out = [];
  for (const e of byPath.values()) {
    if (typeof e.en !== "string" || !/\p{L}/u.test(e.en)) continue;
    if (/^(English|Arabic|German|Deutsch)$/.test(e.en.trim())) continue; // a language's own name is never translated
    if (/^[a-z][\w-]*$/.test(e.en) && (e.ar === undefined || /^[\x20-\x7e]*$/.test(e.ar))) continue; // a list of codes, not of texts
    out.push(e);
  }
  return { texts: out, unread };
}

module.exports = { TABLE_FILES, TABLE_DIRS, isTableFile, languageOfKey, readTableFile };
