// packages/shared/i18n-tools/classify.cjs
//
// Who reads a text, and how much a wrong translation of it matters
// (docs/features/languages/contract.md → Audience of a string). The first file a native
// speaker gets holds the patient texts and the safety texts, so these rules decide what is
// read first.
"use strict";
const { isTableFile } = require("./tables.cjs");

/** Most exposed first. A text used in several places takes the most exposed audience. */
const AUDIENCES = ["patient", "clinical", "admin", "it"];

const PATIENT = [
  "apps/web/components/telegram-patient/",
  "apps/web/components/rxQrCode/",
  "apps/web/components/patient-chart/videocall/PatientVideoCall.tsx",
  "apps/web/components/org/PatientFooter.tsx",
  "apps/web/components/legal/",
  "apps/web/app/telegram-patient/",
  "apps/web/app/patient-privacy/",
  "apps/web/app/new-patient/telegram/",
  "apps/web/app/rx-order/patient/",
  "apps/web/app/call/",
  "packages/shared/src/patient-portal/",
];
const ADMIN = ["apps/web/components/adminDashboard/", "apps/web/app/admin/", "apps/mobile/src/components/admin/", "apps/mobile/src/screens/admin/", "packages/shared/src/admin/"];
const IT = ["packages/shared/src/server-config/", "apps/web/app/setup/"];
/** Admin sections only the person who runs the server reads (web folder names and the phone's). */
const IT_SECTIONS = /\/sections\/(powersync|powerSyncService|data-exchange|translation-service|translationService|database-backups|backup|image-storage|imageStorage|server-setup|verify-auth-migration|verifyAuthMigration)\//;

function audienceOfFile(file) {
  if (isTableFile(file) || PATIENT.some((p) => file.startsWith(p))) return "patient";
  if (IT.some((p) => file.startsWith(p)) || IT_SECTIONS.test(file)) return "it";
  if (ADMIN.some((p) => file.startsWith(p))) return "admin";
  return "clinical";
}

function audienceOf(files) {
  let best = AUDIENCES.length - 1;
  for (const f of files) best = Math.min(best, AUDIENCES.indexOf(audienceOfFile(f)));
  return AUDIENCES[files.length ? best : 1];
}

// Safety: where a wrong word can hurt someone or lock someone out. By the file a text is
// in, and by the words of the text itself.
const SAFETY_PATHS = [
  ["anesthesia", /anesthesia/i],
  ["medication", /medications?\/|\/rx|rxQrCode|RxOrder|prescri|med-orders|medicalOrders|MedOrder/i],
  ["clinical list", /clinical-lists|allerg/i],
  ["consent", /consent|legal-content\/|\/legal\//i],
  ["sign-in", /LoginScreen|LoginForm|\/login\/|forgot-?[Pp]assword|\/2fa\/|setup-2fa|passwordReset|verify-auth|SessionExpired/],
  ["deleting", /delete-patients|clearTestData|DeleteAccount|SignOutSheet/],
];
const SAFETY_WORDS = [
  ["dose", /\{(dose|unit|drug|strength|amount|rate)\d*\}|\b(dos(e|es|age|ing)|overdose|mg|mcg|mL|ml|strength|concentration|dilut\w+|infusion|bolus)\b/i],
  ["allergy", /\ballerg\w*/i],
  ["anesthesia", /\b(ana?esthe\w*|sedat\w+|airway|intubat\w+|extubat\w+|tourniquet|fasting)\b/i],
  ["consent", /\bconsent\w*/i],
  ["medication", /\b(prescri\w+|medications?|medicines?|drugs?|refills?|pharmac\w+|dispens\w+)\b/i],
  ["order", /\b(orders?|ordered|ordering)\b/i],
  ["sign-in", /\b(locked|lock(ed)? out|lockout|too many (failed )?(attempts|tries)|sign(ed|ing)? (in|out)|log(ged|ging)? ?(in|out)|login|logout|passwords?|passcode|verification code|two-factor|2FA|passkeys?|recovery codes?|backup codes?|session (has )?expired)\b/i],
  ["deleting", /\b(delet\w+|eras\w+|wip(e|es|ed|ing)|permanent(ly)?|cannot be undone|can't be undone|can not be undone|irreversibl\w+|discard\w*|revok\w+|deactivat\w+|overwrit\w+)\b/i],
];

/** The reasons a text is safety-critical, as words for the reviewer; empty when it is not. */
function safetyReasons(message, files, safetyTerms) {
  const out = new Set();
  for (const [word, re] of SAFETY_PATHS) if (files.some((f) => re.test(f))) out.add(word);
  for (const [word, re] of SAFETY_WORDS) if (re.test(message)) out.add(word);
  if (safetyTerms && safetyTerms(message)) out.add("key term"); // a glossary term whose note says Safety
  return [...out].sort();
}

// ── Where a text shows, in words ─────────────────────────────────────────────────────────

const APP_NAMES = [
  ["apps/web/", "Web"],
  ["apps/mobile/src/", "Phone"],
  ["packages/shared/src/", "Both apps"],
];
const DULL = /^(components|src|app|lib|sections|container|containers|views|view|screens|index|utils|shared|common|ui)$/i;
const words = (segment) =>
  segment
    .replace(/\.(tsx|ts)$/, "")
    .replace(/[[\]()]/g, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[-_.]+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());

/** "Web › Admin dashboard › Missions › Mission form" for a source path. */
function placeInWords(file) {
  if (isTableFile(file)) {
    const name = words(file.split("/").pop()).replace(/ ?translations?$/i, "");
    return "Patient texts › " + name;
  }
  const app = APP_NAMES.find(([prefix]) => file.startsWith(prefix));
  const rest = (app ? file.slice(app[0].length) : file).split("/").filter((s) => !DULL.test(s.replace(/\.(tsx|ts)$/, "")));
  const parts = rest.map(words).filter(Boolean);
  // A file named like its folder says nothing new ("Missions › Missions").
  const out = parts.filter((p, i) => i === 0 || p.toLowerCase() !== parts[i - 1].toLowerCase());
  return [app ? app[1] : "", ...out].filter(Boolean).join(" \u203a ");
}

module.exports = { AUDIENCES, audienceOfFile, audienceOf, safetyReasons, placeInWords, SAFETY_PATHS, SAFETY_WORDS };
